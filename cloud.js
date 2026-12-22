/* =====================================================================
   Synchronisierung über das eigene Supabase-Projekt (Storage).
   Ablage im privaten Bucket „sanierung“, Ordner = Benutzer-ID:
     <uid>/stand.json   kleiner Zeiger: Stand, Gerät, Zeit
     <uid>/daten.json   alle Einträge und die Liste der Belege
     <uid>/dateien/<id> jeder Beleg einzeln, wird nur einmal hochgeladen
   Regeln in Supabase (RLS) erlauben nur den eigenen Ordner, siehe README.
   Abgleich: syncMeta().cloudStand = Stand, den dieses Gerät zuletzt in der Cloud gesehen
   oder dort abgelegt hat. Weicht der Cloud-Stand ab, hat ein anderes Gerät gesichert.
   Gespeichert werden hier nur Adresse, öffentlicher Schlüssel und die Anmeldung, nie das Passwort.
   ===================================================================== */
const CL_FEST = { url:'', key:'' };          // optional fest eingebaut: Projekt-URL und Publishable Key (beides öffentlich)
const CL_KEY = 'sk_supabase', CL_BUCKET = 'sanierung';
const CL = { zustand:'', fehler:'', laeuft:false, nochmal:false, timer:0 };
const clCfg = () => { try { return { url:CL_FEST.url, key:CL_FEST.key, ...JSON.parse(localStorage.getItem(CL_KEY) || '{}') }; } catch(_){ return {}; } };
const setClCfg = c => { try { localStorage.setItem(CL_KEY, JSON.stringify(c)); } catch(_){} };
const cloudAktiv = () => !!(clCfg().url && clCfg().rt);
const geraet = () => /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer';
const clFehler = (status, j) => Object.assign(new Error(status === 400 && /invalid login|credentials/i.test(j?.msg || j?.error_description || j?.message || '') ? 'E-Mail oder Passwort stimmt nicht.' : status === 402 ? 'Das Supabase-Kontingent ist aufgebraucht.' : status === 413 ? 'Ein Beleg ist größer als 50 MB und kann nicht gesichert werden.' : status >= 500 ? 'Supabase antwortet nicht. Ist das Projekt pausiert? Dann im Supabase-Dashboard auf „Restore“ tippen.' : 'Supabase: ' + (j?.msg || j?.error_description || j?.message || j?.error || status)), { status });
async function clFetch(url, opt){ try { return await fetch(url, opt); } catch(_){ throw new Error(navigator.onLine ? 'Supabase ist nicht erreichbar. Ist das Projekt pausiert? Dann im Supabase-Dashboard auf „Restore“ tippen.' : 'Keine Internetverbindung.'); } }

/* ---------- Anmeldung (E-Mail und Passwort, Sitzung wird automatisch verlängert) ---------- */
async function clAuth(grant, body){
  const c = clCfg(), res = await clFetch(`${c.url}/auth/v1/token?grant_type=${grant}`, { method:'POST', headers:{ apikey:c.key, 'content-type':'application/json' }, body:JSON.stringify(body) });
  const j = await res.json().catch(() => ({})); if(!res.ok) throw clFehler(res.status, j);
  setClCfg({ ...clCfg(), at:j.access_token, atBis:Date.now() + (j.expires_in - 120) * 1000, rt:j.refresh_token, uid:j.user?.id || c.uid, konto:j.user?.email || c.konto });
}
let clVerlaengern = null;
async function clToken(){
  const c = clCfg(); if(c.at && c.atBis > Date.now()) return c.at; if(!c.rt) throw Object.assign(new Error('Bitte bei Supabase anmelden.'), { anmelden:true });
  /* nur eine Verlängerung gleichzeitig, weil Supabase den alten Schlüssel dabei entwertet */
  clVerlaengern ??= clAuth('refresh_token', { refresh_token:c.rt }).catch(e => { if(e.status === 400 || e.status === 401){ setClCfg({ ...clCfg(), at:'', atBis:0 }); throw Object.assign(new Error('Die Anmeldung ist abgelaufen. Bitte neu anmelden.'), { anmelden:true }); } throw e; }).finally(() => { clVerlaengern = null; });
  await clVerlaengern; return clCfg().at;
}
async function sb(pfad, opt = {}, nochmal = true){
  const c = clCfg(), t = await clToken(), res = await clFetch(`${c.url}/storage/v1/${pfad}`, { cache:'no-store', ...opt, headers:{ apikey:c.key, authorization:'Bearer ' + t, ...(opt.headers || {}) } });
  if(res.status === 401 && nochmal){ setClCfg({ ...clCfg(), atBis:0 }); return sb(pfad, opt, false); } return res;
}
const clPfad = p => `${clCfg().uid}/${p}`;
async function clHole(p){ const r = await sb(`object/authenticated/${CL_BUCKET}/${clPfad(p)}`); if(r.status === 404 || r.status === 400){ const j = await r.json().catch(() => ({})); if(r.status === 404 || /not.?found/i.test(JSON.stringify(j))) return null; throw clFehler(r.status, j); } if(!r.ok) throw clFehler(r.status, await r.json().catch(() => ({}))); return r.blob(); }
async function clLege(p, body, type){ const r = await sb(`object/${CL_BUCKET}/${clPfad(p)}`, { method:'POST', headers:{ 'content-type':type || 'application/octet-stream', 'x-upsert':'true' }, body }); if(!r.ok) throw clFehler(r.status, await r.json().catch(() => ({}))); }
async function clListe(){ const ids = new Set(); for(let off = 0; ; off += 1000){ const r = await sb(`object/list/${CL_BUCKET}`, { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ prefix:clPfad('dateien'), limit:1000, offset:off, sortBy:{ column:'name', order:'asc' } }) }); if(!r.ok) throw clFehler(r.status, await r.json().catch(() => ({}))); const L = await r.json(); L.forEach(x => x.id !== null && ids.add(x.name)); if(L.length < 1000) return ids; } }
async function clStand(){ const b = await clHole('stand.json'); return b ? JSON.parse(await b.text()) : null; }

/* ---------- Hochladen: nur neue Belege, dann Daten, zuletzt der Zeiger ---------- */
async function cloudHochladen(erzwingen){
  if(!cloudAktiv()) return; if(!navigator.onLine){ CL.zustand = 'offline'; cloudZeige(); return; } if(CL.laeuft){ CL.nochmal = true; return; }
  CL.laeuft = true; CL.zustand = 'sichert'; CL.fehler = ''; cloudZeige();
  try {
    const remote = await clStand(), m = syncMeta();
    if(!erzwingen && remote && remote.stand !== m.cloudStand){ CL.zustand = 'konflikt'; CL.remote = remote; cloudZeige(); cloudKonflikt(); return; }
    const stand = datenStand(), da = await clListe(), meta = {}, dateien = await store.allFiles();
    for(const f of dateien){ meta[f.id] = { name:f.name, type:f.type, size:f.size, createdAt:f.createdAt }; if(!da.has(f.id)) await clLege('dateien/' + f.id, new Blob([f.data], { type:f.type }), f.type); }
    const daten = {}; for(const c of COLLS) daten[c] = D[c];
    const info = { app:'sanierungskosten', stand, geraet:geraet(), zeit:nowIso(), belege:dateien.length };
    await clLege('daten.json', JSON.stringify({ ...info, daten, dateien:meta }), 'application/json');
    await clLege('stand.json', JSON.stringify(info), 'application/json');
    setSyncMeta({ ...syncMeta(), stand, gesichert:info.zeit, cloudStand:stand }); CL.zustand = '';
    const weg = [...da].filter(id => !meta[id]).map(id => clPfad('dateien/' + id));   // gelöschte Belege auch in der Cloud entfernen
    if(weg.length) await sb(`object/${CL_BUCKET}`, { method:'DELETE', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ prefixes:weg }) }).catch(() => {});
  } catch(e){ console.warn(e); CL.zustand = e.anmelden ? 'anmelden' : 'fehler'; CL.fehler = e.message; }
  finally { CL.laeuft = false; cloudZeige(); if(CL.nochmal || (CL.zustand === '' && ungesichert())){ CL.nochmal = false; if(CL.zustand === '') aenderung(1500); } }
}
/* wird von save() und remove() aufgerufen */
function aenderung(ms = 5000){ if(!cloudAktiv() || CL.zustand === 'konflikt' || CL.zustand === 'anmelden') return; clearTimeout(CL.timer); CL.timer = setTimeout(() => cloudHochladen(), ms); cloudZeige(); }

/* ---------- Laden und Abgleich beim Öffnen ---------- */
async function cloudLaden(remote){
  CL.zustand = 'laedt'; cloudZeige(); toast('Stand aus der Cloud wird geladen …', 60000);
  const b = await clHole('daten.json'); if(!b) throw new Error('In der Cloud fehlt die Datei daten.json.'); const data = JSON.parse(await b.text());
  if(data.app !== 'sanierungskosten' || !data.daten?.settings?.length) throw new Error('Die Daten in der Cloud sind nicht lesbar.');
  /* erst alle Belege beschaffen, dann erst die Gerätedaten ersetzen */
  const dateien = []; let n = 0; for(const [id, m] of Object.entries(data.dateien || {})){ const lokal = await store.getFile(id); let d = lokal?.data;
    if(!d){ const x = await clHole('dateien/' + id); if(!x) throw new Error(`Ein Beleg fehlt in der Cloud (${m.name}). Es wurde nichts geändert.`); d = await x.arrayBuffer(); toast(`Belege werden geladen … ${++n}`, 60000); }
    dateien.push({ id, ...m, data:d }); }
  await importData({ data, dateien });
  setSyncMeta({ ...syncMeta(), stand:datenStand(), geladen:nowIso(), gesichert:remote.zeit, cloudStand:remote.stand }); CL.zustand = ''; await alleZu(); render();
  toast(`Stand vom ${remote.geraet || 'anderen Gerät'} geladen (${zeit(remote.zeit)})`, 4000);
}
async function cloudBeimStart(){
  if(!cloudAktiv() || !SET?.eingerichtet) return false;
  if(!navigator.onLine){ CL.zustand = 'offline'; cloudZeige(); return true; }
  try {
    const remote = await clStand(), m = syncMeta(), lokal = datenStand(), u = ungesichert();
    if(!remote){ if(lokal) await cloudHochladen(true); return true; }
    if(remote.stand === lokal){ if(m.cloudStand !== remote.stand) setSyncMeta({ ...m, stand:lokal, cloudStand:remote.stand }); CL.zustand = ''; cloudZeige(); return true; }
    if(remote.stand === m.cloudStand){ if(u) aenderung(500); return true; }   // nur hier geändert
    const leer = !COLLS.some(c => !['settings','log'].includes(c) && D[c].length);   // neues Gerät ohne eigene Daten
    if((!u && m.cloudStand) || leer){ await cloudLaden(remote); return true; }   // nur dort geändert: einfach laden
    CL.zustand = 'konflikt'; CL.remote = remote; cloudZeige(); cloudKonflikt(); return true;
  } catch(e){ console.warn(e); CL.zustand = e.anmelden ? 'anmelden' : 'fehler'; CL.fehler = e.message; cloudZeige(); return true; }
}
function cloudKonflikt(){ const r = CL.remote; if(!r) return; alleZu().then(() => openModal({ render: () => ({ title:'Zwei verschiedene Stände', body:`<div class="stack"><p style="margin:0">In der Cloud liegt ein anderer Stand als auf diesem Gerät. Wahrscheinlich wurde auf zwei Geräten gearbeitet.</p><div class="card">${kv([['Cloud', `${esc(r.geraet || '')}, ${zeit(r.zeit)}`], ['Dieses Gerät', `${geraet()}, zuletzt geändert ${zeit(datenStand())}`]])}</div><div class="note warn small">Die beiden Stände lassen sich nicht zusammenführen. Der andere Stand wird überschrieben. Wenn du unsicher bist, sichere diesen Stand vorher zusätzlich als Datei.</div></div>`,
  foot: knopf('syncSave','Als Datei sichern') + knopf('clNimmCloud','Cloud-Stand laden','',{ einmal:'' }) + knopf('clNimmHier','Diesen Stand behalten','pri',{ einmal:'' }) }) })); }
A.clNimmCloud = async () => { if(!confirm('Die Änderungen auf diesem Gerät gehen dabei verloren. Fortfahren?')) return; try { await cloudLaden(CL.remote); } catch(e){ CL.zustand = 'fehler'; CL.fehler = e.message; cloudZeige(); throw e; } };
A.clNimmHier = async () => { if(!confirm('Der Stand in der Cloud wird mit diesem Gerät überschrieben. Fortfahren?')) return; await closeModal(true); CL.zustand = ''; await cloudHochladen(true); if(!CL.zustand) toast('In der Cloud gesichert'); };

/* ---------- Anzeige ---------- */
const cloudBanner = () => `<div id="clstatus">${cloudStatusHtml()}</div>`;
function cloudStatusHtml(){
  if(!cloudAktiv()) return '';
  const z = CL.zustand, warte = !!CL.timer && ungesichert(), box = (t, k) => `<div class="note warn row jb wrap" style="margin-bottom:12px"><span>${t}</span>${k}</div>`;
  if(z === 'anmelden') return box(`<b>Cloud:</b> Bitte neu anmelden, damit weiter automatisch gesichert wird.`, knopf('clLogin','Anmelden','sm pri'));
  if(z === 'fehler') return box(`<b>Cloud-Sicherung fehlgeschlagen.</b> <span class="small">${esc(CL.fehler)}</span>`, knopf('clJetzt','Erneut versuchen','sm pri'));
  if(z === 'konflikt') return box('<b>Cloud:</b> zwei verschiedene Stände. Automatisches Sichern ist angehalten.', knopf('clKonfliktZeigen','Lösen','sm pri'));
  if(z === 'offline') return `<div class="note info small" style="margin-bottom:12px">Offline: Deine Änderungen werden gesichert, sobald du wieder Internet hast.</div>`;
  if(z === 'sichert' || z === 'laedt' || warte) return `<div class="small mut row" style="margin-bottom:10px;gap:8px">${z ? '<span class="spin" style="width:14px;height:14px;border-width:2px"></span>' : ''}${z === 'laedt' ? 'Wird aus der Cloud geladen …' : 'Wird in der Cloud gesichert …'}</div>`;
  return '';
}
function cloudZeige(){ const el = document.getElementById('clstatus'); if(el) el.innerHTML = cloudStatusHtml(); }
A.clJetzt = () => cloudHochladen();
A.clKonfliktZeigen = () => cloudKonflikt();
A.clLogin = () => openModal({ render: () => ({ title:'Bei Supabase anmelden', body:`<div class="card"><div class="fields">${clFelder(true)}</div></div>`, foot: knopf('clVerbinden','Anmelden','pri',{ einmal:'' }) }) }, { ...clCfg(), email:clCfg().konto || '' });
const clFelder = nurLogin => (nurLogin || CL_FEST.url ? '' : feld('Project URL','url',{ ph:'https://abcdefgh.supabase.co' }) + feld('Publishable key','key',{ ph:'sb_publishable_…' })) + feld('E-Mail','email',{ type:'email' }) + `<label class="field"><span>Passwort</span><input type="password" id="clpw" autocomplete="current-password"></label>`;
A.clVerbinden = async () => {
  const url = (F.url || '').trim().replace(/\/+$/, ''), key = (F.key || '').trim(), email = (F.email || '').trim(), pw = document.getElementById('clpw')?.value || '';
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw new Error('Die Project URL sieht so aus: https://abcdefgh.supabase.co');
  if(key.length < 20) throw new Error('Bitte den Publishable key einfügen.'); if(!email || !pw) throw new Error('Bitte E-Mail und Passwort eingeben.');
  const alt = clCfg(); setClCfg({ ...alt, url, key });
  try { await clAuth('password', { email, password:pw }); } catch(e){ if(!alt.rt) setClCfg({ url, key }); throw e; }
  if(alt.uid && alt.uid !== clCfg().uid){ const m = syncMeta(); delete m.cloudStand; setSyncMeta(m); }
  await closeModal(true); CL.zustand = ''; CL.fehler = ''; toast('Verbunden', 3000); await cloudBeimStart(); rerender();
};
A.clTrennen = () => { if(!confirm('Cloud trennen? Die Daten in Supabase bleiben dort erhalten, werden aber nicht mehr aktualisiert.')) return; const c = clCfg(); setClCfg({ url:c.url, key:c.key }); CL.zustand = ''; const m = syncMeta(); delete m.cloudStand; setSyncMeta(m); rerender(); };
A.clAbgleich = async () => { await cloudBeimStart(); if(!CL.zustand) toast('Alles ist aktuell'); rerender(); };
A.clNeu = () => openModal({ render: () => ({ title:'Mit Supabase verbinden', body:`<div class="stack"><div class="card"><div class="fields">${clFelder(false)}</div></div><p class="small mut" style="margin:0">Die Werte findest du in deinem Supabase-Projekt, die Anleitung steht im GitHub-Repository in der README. Das Passwort wird nicht gespeichert.</p></div>`, foot: knopf('clVerbinden','Verbinden','pri',{ einmal:'' }) }) }, { url:clCfg().url || '', key:clCfg().key || '' });
const cloudKarte = () => { const c = clCfg(), m = syncMeta();
  if(cloudAktiv()) return `<div class="card stack"><h2>Cloud (Supabase)</h2>${kv([['Konto', esc(c.konto || '')], ['Zuletzt gesichert', zeit(m.gesichert)], ['Projekt', esc(c.url.replace('https://', ''))]])}<p class="small mut" style="margin:0">Änderungen werden nach wenigen Sekunden automatisch gesichert. Beim Öffnen holt sich die App den neuesten Stand, auch vom anderen Gerät. Bitte nicht auf zwei Geräten gleichzeitig arbeiten.</p><div class="row wrap">${knopf('clAbgleich','Jetzt abgleichen','pri',{ einmal:'' })}${knopf('clTrennen','Trennen')}</div></div>`;
  return `<div class="card stack"><h2>Automatisch in der Cloud sichern</h2><p class="small" style="margin:0">Mit deinem eigenen Supabase-Projekt sichert die App jede Änderung automatisch, und iPad und iPhone haben denselben Stand.</p><div>${knopf('clNeu','Mit Supabase verbinden','pri')}</div></div>`; };
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden' && cloudAktiv() && CL.timer && ungesichert()){ clearTimeout(CL.timer); cloudHochladen(); } });
window.addEventListener('online', () => { if(cloudAktiv() && CL.zustand === 'offline'){ CL.zustand = ''; cloudBeimStart(); } });
