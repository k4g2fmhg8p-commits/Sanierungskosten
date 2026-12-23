/* =====================================================================
   Synchronisierung über das eigene Supabase-Projekt, auch bei gleichzeitiger
   Arbeit auf mehreren Geräten.
   - Jeder Eintrag (Firma, Rechnung, Zahlung …) ist eine eigene Zeile in der
     Tabelle „eintraege“. Gelöschte Einträge bleiben als Markierung stehen.
   - Jede Zeile trägt die Änderungszeit des Eintrags (updatedAt). Ändern zwei Geräte
     denselben Eintrag, gilt die spätere Änderung. Die Datenbank lehnt ältere Stände ab.
   - Die Datenbank vergibt bei jeder Änderung eine laufende Nummer (nr). Ein Gerät holt
     immer nur, was seit seiner letzten Nummer dazugekommen ist.
   - Supabase Realtime meldet Änderungen sofort. Ohne Verbindung fragt die App regelmäßig nach.
   - Belege liegen im privaten Bucket „sanierung“ unter <uid>/dateien/<id>.
   Regeln in Supabase (RLS) erlauben nur die eigenen Daten, siehe README.
   Gespeichert werden hier nur Adresse, öffentlicher Schlüssel und die Anmeldung, nie das Passwort.
   ===================================================================== */
const CL_FEST = { url:'', key:'' };          // optional fest eingebaut: Projekt-URL und Publishable Key (beides öffentlich)
const CL_KEY = 'sk_supabase', CL_BUCKET = 'sanierung', CL_Q = 'sk_cloud_q', CL_TAB = 'eintraege';
const CL = { zustand:'', fehler:'', laeuft:false, nochmal:false, timer:0, live:false, ws:null, wsVersuch:0, dateien:null, zuletzt:0 };
const clCfg = () => { try { return { url:CL_FEST.url, key:CL_FEST.key, ...JSON.parse(localStorage.getItem(CL_KEY) || '{}') }; } catch(_){ return {}; } };
const setClCfg = c => { try { localStorage.setItem(CL_KEY, JSON.stringify(c)); } catch(_){} };
const cloudAktiv = () => !!(clCfg().url && clCfg().rt);
const clColls = () => COLLS.filter(c => c !== 'log');
const geraet = () => /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer';
const geraetId = () => { let g = localStorage.getItem('sk_geraet'); if(!g){ g = geraet() + '-' + uid().slice(0, 8); try { localStorage.setItem('sk_geraet', g); } catch(_){} } return g; };
const clFehler = (status, j) => Object.assign(new Error(status === 400 && /invalid login|credentials/i.test(j?.msg || j?.error_description || j?.message || '') ? 'E-Mail oder Passwort stimmt nicht.' : status === 402 ? 'Das Supabase-Kontingent ist aufgebraucht.' : status === 413 ? 'Ein Beleg ist größer als 50 MB und kann nicht gesichert werden.' : /mfa_verification|invalid totp|totp code/i.test(JSON.stringify(j || {})) ? 'Der Code stimmt nicht. Bitte den aktuellen Code aus der Authenticator-App eingeben.' : /mfa_challenge_expired|challenge.*expired/i.test(JSON.stringify(j || {})) ? 'Der Code kam zu spät. Bitte den aktuellen Code eingeben.' : status === 404 && /eintraege|schema cache|relation/i.test(JSON.stringify(j || {})) ? 'In Supabase fehlt die Tabelle „eintraege“. Bitte den SQL-Text aus der Anleitung (README) noch einmal ausführen.' : status >= 500 ? 'Supabase antwortet nicht. Ist das Projekt pausiert? Dann im Supabase-Dashboard auf „Restore“ tippen.' : 'Supabase: ' + (j?.msg || j?.error_description || j?.message || j?.error || status)), { status });
/* jede Anfrage mit Zeitlimit, damit eine hängende Verbindung den Abgleich nicht dauerhaft blockiert (Belege bekommen mehr Zeit) */
async function clFetch(url, opt = {}){
  const ab = new AbortController(), ms = opt.body instanceof Blob || /\/dateien\//.test(url) ? 180e3 : 30e3, t = setTimeout(() => ab.abort(), ms);
  try { const r = await fetch(url, { ...opt, signal:ab.signal }); if(!/\/dateien\//.test(url)) return r;
    const b = await r.blob(); return new Response(b, { status:r.status, headers:r.headers }); }   // Belege vollständig im Zeitlimit laden
  catch(e){ throw new Error(e.name === 'AbortError' ? 'Supabase antwortet zu langsam. Es wird gleich erneut versucht.' : navigator.onLine ? 'Supabase ist nicht erreichbar. Ist das Projekt pausiert? Dann im Supabase-Dashboard auf „Restore“ tippen.' : 'Keine Internetverbindung.'); }
  finally { clearTimeout(t); } }
const clJson = r => r.json().catch(() => ({}));

/* ---------- Warteschlange: was dieses Gerät noch an die Cloud schicken muss ---------- */
/* r: { "<coll>/<id>": { t:<updatedAt>, del:true|undefined } }, fdel: in der Cloud zu löschende Belege */
const clQ = () => { try { const q = JSON.parse(localStorage.getItem(CL_Q)) || {}; return { r:q.r || {}, fdel:q.fdel || [] }; } catch(_){ return { r:{}, fdel:[] }; } };
const setClQ = q => { try { localStorage.setItem(CL_Q, JSON.stringify(q)); } catch(_){} };
const cloudOffen = () => { const q = clQ(); return Object.keys(q.r).length + q.fdel.length; };
const clStand = () => { const m = syncMeta(); return m.clUid && m.clUid === clCfg().uid ? m.clNr || 0 : null; };   // null: noch nie mit diesem Konto abgeglichen

/* ---------- Anmeldung (E-Mail und Passwort, Sitzung wird automatisch verlängert) ---------- */
async function clAuth(grant, body){
  const c = clCfg(), res = await clFetch(`${c.url}/auth/v1/token?grant_type=${grant}`, { method:'POST', headers:{ apikey:c.key, 'content-type':'application/json' }, body:JSON.stringify(body) });
  const j = await clJson(res); if(!res.ok) throw clFehler(res.status, j); sitzung(j);
}
/* Zwei-Faktor-Anmeldung (TOTP): aal2 heißt, der Code aus der Authenticator-App wurde eingegeben */
const jwtInhalt = t => { try { return JSON.parse(decodeURIComponent(escape(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch(_){ return {}; } };
const totpFaktor = user => (user?.factors || []).find(f => f.factor_type === 'totp' && f.status === 'verified');
function sitzung(j){ const c = clCfg(), f = j.user ? totpFaktor(j.user) : undefined;
  setClCfg({ ...c, at:j.access_token, atBis:Date.now() + (j.expires_in - 120) * 1000, rt:j.refresh_token, uid:j.user?.id || c.uid, konto:j.user?.email || c.konto, ...(j.user ? { mfa:!!f, faktor:f?.id || '' } : {}) }); }
const brauchtCode = () => { const c = clCfg(); return !!c.mfa && jwtInhalt(c.at || '').aal !== 'aal2'; };
async function authReq(pfad, opt = {}){ const c = clCfg(), t = await clToken(), r = await clFetch(`${c.url}/auth/v1/${pfad}`, { ...opt, headers:{ apikey:c.key, authorization:'Bearer ' + t, 'content-type':'application/json' } }); const j = await clJson(r); if(!r.ok) throw clFehler(r.status, j); return j; }
/* beim Start und nach Zugriffsfehlern nachsehen, ob inzwischen ein zweiter Faktor eingerichtet ist (z. B. auf dem anderen Gerät) */
async function mfaPruefen(){ const u = await authReq('user'), f = totpFaktor(u); setClCfg({ ...clCfg(), mfa:!!f, faktor:f?.id || '' }); CL.mfaGeprueft = true; }
async function codePruefen(code){
  code = String(code || '').replace(/\s/g, ''); if(!/^\d{6}$/.test(code)) throw new Error('Bitte den 6-stelligen Code eingeben.');
  const id = clCfg().faktor; if(!id) throw new Error('Kein zweiter Faktor eingerichtet.');
  const ch = await authReq(`factors/${id}/challenge`, { method:'POST', body:'{}' });
  sitzung(await authReq(`factors/${id}/verify`, { method:'POST', body:JSON.stringify({ challenge_id:ch.id, code }) }));
}
let clVerlaengern = null;
async function clToken(){
  const c = clCfg(); if(c.at && c.atBis > Date.now()) return c.at; if(!c.rt) throw Object.assign(new Error('Bitte bei Supabase anmelden.'), { anmelden:true });
  /* nur eine Verlängerung gleichzeitig, weil Supabase den alten Schlüssel dabei entwertet */
  clVerlaengern ??= clAuth('refresh_token', { refresh_token:c.rt }).catch(e => { if(e.status === 400 || e.status === 401){ setClCfg({ ...clCfg(), at:'', atBis:0 }); throw Object.assign(new Error('Die Anmeldung ist abgelaufen. Bitte neu anmelden.'), { anmelden:true }); } throw e; }).finally(() => { clVerlaengern = null; });
  await clVerlaengern; return clCfg().at;
}
async function clReq(pfad, opt = {}, nochmal = true){
  const c = clCfg(), t = await clToken(), res = await clFetch(`${c.url}/${pfad}`, { cache:'no-store', ...opt, headers:{ apikey:c.key, authorization:'Bearer ' + t, ...(opt.headers || {}) } });
  if(res.status === 401 && nochmal){ setClCfg({ ...clCfg(), atBis:0 }); return clReq(pfad, opt, false); } return res;
}
const sb = (pfad, opt) => clReq('storage/v1/' + pfad, opt);
const clPfad = p => `${clCfg().uid}/${p}`;
async function clHole(p){ const r = await sb(`object/authenticated/${CL_BUCKET}/${clPfad(p)}`); if(r.status === 404 || r.status === 400){ const j = await clJson(r); if(r.status === 404 || /not.?found/i.test(JSON.stringify(j))) return null; throw clFehler(r.status, j); } if(!r.ok) throw clFehler(r.status, await clJson(r)); return r.blob(); }
async function clLege(p, body, type){ const r = await sb(`object/${CL_BUCKET}/${clPfad(p)}`, { method:'POST', headers:{ 'content-type':type || 'application/octet-stream', 'x-upsert':'true' }, body }); if(!r.ok) throw clFehler(r.status, await clJson(r)); }
async function clListe(){ const ids = new Set(); for(let off = 0; ; off += 1000){ const r = await sb(`object/list/${CL_BUCKET}`, { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ prefix:clPfad('dateien'), limit:1000, offset:off, sortBy:{ column:'name', order:'asc' } }) }); if(!r.ok) throw clFehler(r.status, await clJson(r)); const L = await r.json(); L.forEach(x => x.id !== null && ids.add(x.name)); if(L.length < 1000) return ids; } }

/* ---------- Änderungen merken (von save() und remove() aufgerufen) ---------- */
function aenderung(c, id){
  if(!cloudAktiv() || !c || c === 'log') return;
  const q = clQ(), o = byId(c, id); q.r[c + '/' + id] = o ? { t:o.updatedAt || nowIso() } : { t:nowIso(), del:true }; setClQ(q);
  planeAbgleich(1500);
}
const _delFile = store.delFile.bind(store);
store.delFile = async id => { await _delFile(id); if(cloudAktiv()){ const q = clQ(); if(!q.fdel.includes(id)) q.fdel.push(id); setClQ(q); planeAbgleich(1500); } };
function planeAbgleich(ms = 1500){ if(!cloudAktiv() || ['anmelden','mfa'].includes(CL.zustand)) return; clearTimeout(CL.timer); CL.timer = setTimeout(() => { CL.timer = 0; abgleich(); }, ms); cloudZeige(); }

/* ---------- Abgleich: holen, Belege, senden ---------- */
async function abgleich(){
  if(!cloudAktiv() || !SET?.eingerichtet) return;
  if(!navigator.onLine){ CL.zustand = 'offline'; cloudZeige(); return; }
  if(CL.laeuft){ CL.nochmal = true; return; }
  clearTimeout(CL.timer); CL.timer = 0; CL.laeuft = true; cloudZeige();
  let neu = 0;
  try {
    if(!CL.mfaGeprueft) await mfaPruefen();
    if(brauchtCode()) throw Object.assign(new Error('Bitte den Code aus der Authenticator-App eingeben.'), { mfa:true });
    neu += clStand() === null ? await ersterAbgleich() : await holen();
    neu += await belegeAbgleichen();
    if(await senden()) setSyncMeta({ ...syncMeta(), gesichert:nowIso() });
    CL.zustand = ''; CL.fehler = ''; CL.zuletzt = Date.now(); liveStart();
  } catch(e){ console.warn(e);
    if((e.status === 403 || e.status === 401) && !e.mfa){ CL.mfaGeprueft = false; try { await mfaPruefen(); if(brauchtCode()) e = Object.assign(new Error('Bitte den Code aus der Authenticator-App eingeben.'), { mfa:true }); } catch(_){} }
    CL.zustand = e.anmelden ? 'anmelden' : e.mfa ? 'mfa' : !navigator.onLine ? 'offline' : 'fehler'; CL.fehler = e.message; CL.zuletzt = Date.now(); }
  finally {
    CL.laeuft = false; cloudZeige(); if(neu) neuZeigen(neu);
    if(CL.nochmal){ CL.nochmal = false; if(!CL.zustand) planeAbgleich(300); }
  }
}
/* einen Eintrag aus der Cloud übernehmen, wenn er neuer ist als der auf diesem Gerät */
async function anwenden(z, erzwingen){
  const c = z.coll; if(!clColls().includes(c) || !z.id) return false;
  const key = c + '/' + z.id, q = clQ(), offen = q.r[key], lokal = byId(c, z.id), t = z.data?.updatedAt || '', hier = offen ? offen.t : lokal?.updatedAt || '';
  if(!erzwingen && hier && t <= hier) return false;
  if(z.geloescht){ if(lokal){ D[c] = D[c].filter(o => o.id !== z.id); await store.del(c, z.id); } }
  else { const o = z.data, i = D[c].findIndex(x => x.id === o.id); if(i < 0) D[c].push(o); else D[c][i] = o; await store.put(c, o); if(c === 'settings' && o.id === 'main') SET = o; }
  if(offen){ const q2 = clQ(); delete q2.r[key]; setClQ(q2); }
  return !!lokal || !z.geloescht;
}
async function zeilen(ab){
  const L = []; let von = ab;
  for(;;){ const r = await clReq(`rest/v1/${CL_TAB}?select=coll,id,data,geloescht,nr&nr=gt.${von}&order=nr.asc&limit=1000`); if(!r.ok) throw clFehler(r.status, await clJson(r)); const T = await r.json(); L.push(...T); if(T.length < 1000) return L; von = T[T.length - 1].nr; }
}
async function holen(){
  const nr = clStand() || 0, L = await zeilen(Math.max(0, nr - 50));   // kleine Überlappung, falls zwei Geräte gleichzeitig gespeichert haben
  let neu = 0, max = nr; for(const z of L){ if(await anwenden(z)) neu++; max = Math.max(max, z.nr); }
  setSyncMeta({ ...syncMeta(), clNr:max, clUid:clCfg().uid }); return neu;
}
/* erstes Mal mit diesem Konto: alles holen und mit dem Gerät zusammenführen */
async function ersterAbgleich(){
  const L = await zeilen(0), alle = new Map(L.map(z => [z.coll + '/' + z.id, z])), leer = !clColls().some(c => c !== 'settings' && D[c].length);
  let neu = 0;
  if(!L.length && leer) neu += await alterStand();
  for(const z of L) if(await anwenden(z, leer)) neu++;   // neues, leeres Gerät: die Cloud gilt, auch für die Einstellungen
  const q = clQ(); q.r = {};
  for(const c of clColls()) for(const o of D[c]){ const z = alle.get(c + '/' + o.id); if(!z || (o.updatedAt || '') > (z.data?.updatedAt || '')) q.r[c + '/' + o.id] = { t:o.updatedAt || nowIso() }; }
  setClQ(q); setSyncMeta({ ...syncMeta(), clNr:L.reduce((m, z) => Math.max(m, z.nr), 0), clUid:clCfg().uid, geladen:nowIso() }); return neu;
}
/* Daten aus der ersten Fassung der Cloud-Sicherung (eine Datei daten.json) übernehmen */
async function alterStand(){
  const b = await clHole('daten.json').catch(() => null); if(!b) return 0; const data = JSON.parse(await b.text());
  if(data.app !== 'sanierungskosten' || !data.daten?.settings?.length) return 0;
  const dateien = []; for(const [id, m] of Object.entries(data.dateien || {})){ const x = await clHole('dateien/' + id); if(x) dateien.push({ id, ...m, data:await x.arrayBuffer() }); }
  await importData({ data, dateien }); return 1;
}
/* Belege: neue hochladen, fehlende holen, gelöschte entfernen */
async function belegeAbgleichen(){
  const benutzt = new Map(); for(const c of COLLS) for(const o of D[c]) for(const d of (o.dateien || [])) if(d.fileId) benutzt.set(d.fileId, d);
  const hier = new Set(await store.fileIds()); let neu = 0;
  const fehlt = [...benutzt.keys()].filter(id => !hier.has(id)), hoch = [...benutzt.keys()].filter(id => hier.has(id));
  if(!CL.dateien || fehlt.some(id => !CL.dateien.has(id))) CL.dateien = await clListe();
  const q = clQ(), weg = q.fdel.filter(id => !benutzt.has(id) && CL.dateien.has(id));
  if(weg.length){ const r = await sb(`object/${CL_BUCKET}`, { method:'DELETE', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ prefixes:weg.map(id => clPfad('dateien/' + id)) }) }); if(!r.ok) throw clFehler(r.status, await clJson(r)); weg.forEach(id => CL.dateien.delete(id)); }
  if(q.fdel.length){ const q2 = clQ(); q2.fdel = q2.fdel.filter(id => !q.fdel.includes(id)); setClQ(q2); }
  for(const id of hoch) if(!CL.dateien.has(id)){ const f = await store.getFile(id); if(!f) continue; await clLege('dateien/' + id, new Blob([f.data], { type:f.type }), f.type); CL.dateien.add(id); }
  for(const id of fehlt) if(CL.dateien.has(id)){ const x = await clHole('dateien/' + id); if(!x) continue; const d = benutzt.get(id); await store.putFile({ id, name:d.name || 'Beleg', type:d.type || x.type || 'application/octet-stream', size:x.size, data:await x.arrayBuffer(), createdAt:nowIso() }); neu++; }
  return neu;
}
async function senden(){
  const q = clQ(), keys = Object.keys(q.r); if(!keys.length) return 0;
  const u = clCfg().uid, g = geraetId(), ohne_ = o => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));
  const rows = keys.map(k => { const i = k.indexOf('/'), c = k.slice(0, i), id = k.slice(i + 1), e = q.r[k], o = byId(c, id);
    return e.del || !o ? { uid:u, coll:c, id, data:{ id, updatedAt:e.t }, geloescht:true, geraet:g } : { uid:u, coll:c, id, data:ohne_(o), geloescht:false, geraet:g }; });
  for(let i = 0; i < rows.length; i += 200){
    const r = await clReq(`rest/v1/${CL_TAB}?on_conflict=uid,coll,id`, { method:'POST', headers:{ 'content-type':'application/json', prefer:'resolution=merge-duplicates,return=minimal' }, body:JSON.stringify(rows.slice(i, i + 200)) });
    if(!r.ok) throw clFehler(r.status, await clJson(r));
  }
  /* nur entfernen, was seitdem nicht erneut geändert wurde */
  const q2 = clQ(); for(const k of keys) if(q2.r[k] && q2.r[k].t === q.r[k].t && !!q2.r[k].del === !!q.r[k].del) delete q2.r[k]; setClQ(q2);
  return rows.length;
}
/* Ansicht nach Änderungen vom anderen Gerät auffrischen, ohne laufende Eingaben zu stören */
function neuZeigen(n){
  if(!SET?.eingerichtet) return render();
  const a = document.activeElement, main = document.getElementById('main');
  if(a && main?.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) a.addEventListener('blur', () => rerender(), { once:true }); else rerender();
  if(!M) toast(n === 1 ? 'Eine Änderung vom anderen Gerät übernommen' : `${n} Änderungen vom anderen Gerät übernommen`, 2500);
}

/* ---------- Live-Verbindung (Supabase Realtime): andere Geräte melden ihre Änderungen sofort ---------- */
function liveStart(){
  if(CL.ws || !cloudAktiv() || document.visibilityState !== 'visible' || !window.WebSocket) return;
  const c = clCfg(); let ws; try { ws = new WebSocket(c.url.replace(/^https/, 'wss') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(c.key) + '&vsn=1.0.0'); } catch(_){ return; }
  CL.ws = ws; let ref = 0, hb = 0, tok = '', letzte = Date.now();
  const zu = () => { clearInterval(hb); if(CL.ws !== ws) return; CL.ws = null; CL.live = false; cloudZeige();
    if(cloudAktiv() && document.visibilityState === 'visible') setTimeout(liveStart, Math.min(120, 5 * 2 ** CL.wsVersuch++) * 1000); };
  const topic = 'realtime:' + CL_TAB, schick = (t, event, payload) => { if(ws.readyState === 1) ws.send(JSON.stringify({ topic:t, event, payload, ref:String(++ref), join_ref:t === 'phoenix' ? null : '1' })); };
  ws.onopen = async () => {
    try { tok = await clToken(); } catch(_){ return ws.close(); }
    schick(topic, 'phx_join', { config:{ broadcast:{ self:false }, presence:{ key:'' }, postgres_changes:[{ event:'*', schema:'public', table:CL_TAB }], private:false }, access_token:tok });
    hb = setInterval(() => { if(Date.now() - letzte > 60e3){ try { ws.close(); } catch(_){} return zu(); }   // Verbindung still abgerissen
      schick('phoenix', 'heartbeat', {}); clToken().then(t => { if(t !== tok){ tok = t; schick(topic, 'access_token', { access_token:t }); } }).catch(() => {}); }, 25000);
  };
  ws.onmessage = e => { letzte = Date.now(); let m; try { m = JSON.parse(e.data); } catch(_){ return; } if(m.topic !== topic) return;
    if(m.event === 'phx_reply' && m.payload?.status === 'ok' && !CL.live){ CL.live = true; CL.wsVersuch = 0; cloudZeige(); planeAbgleich(200); }   // Lücke seit dem letzten Abgleich schließen
    else if(m.event === 'postgres_changes'){ const r = m.payload?.data?.record; if(r?.geraet !== geraetId()) planeAbgleich(400); }
    else if(m.event === 'phx_error' || m.event === 'phx_close' || (m.event === 'phx_reply' && m.payload?.status === 'error')) ws.close(); };
  ws.onclose = zu;
}
function liveStop(){ const ws = CL.ws; CL.ws = null; CL.live = false; try { ws?.close(); } catch(_){} }
/* zur Sicherheit regelmäßig nachfragen: ohne Live-Verbindung alle 20 Sekunden, sonst und nach Fehlern jede Minute */
setInterval(() => { if(!cloudAktiv() || document.visibilityState !== 'visible' || CL.laeuft || ['anmelden','offline','mfa'].includes(CL.zustand)) return;
  if(Date.now() - CL.zuletzt > (CL.zustand === 'fehler' ? 60e3 : CL.live ? 60e3 : 20e3)) abgleich(); }, 5000);   // nach einem Fehler jede Minute erneut

/* ---------- beim Öffnen ---------- */
async function cloudBeimStart(){ if(!cloudAktiv() || !SET?.eingerichtet) return false; await abgleich(); return true; }
/* nach dem Laden einer Sicherungsdatei: mit der Cloud zusammenführen, neuere Einträge bleiben */
async function cloudNachImport(){ if(!cloudAktiv()) return; setClQ({ r:{}, fdel:[] }); const m = syncMeta(); delete m.clNr; setSyncMeta(m); await abgleich(); }

/* ---------- Anzeige ---------- */
const cloudBanner = () => `<div id="clstatus">${cloudStatusHtml()}</div>`;
function cloudStatusHtml(){
  if(!cloudAktiv()) return '';
  const z = CL.zustand, box = (t, k) => `<div class="note warn row jb wrap" style="margin-bottom:12px"><span>${t}</span>${k}</div>`;
  if(z === 'anmelden') return box(`<b>Cloud:</b> Bitte neu anmelden, damit weiter abgeglichen wird.`, knopf('clLogin','Anmelden','sm pri'));
  if(z === 'mfa') return box(`<b>Cloud:</b> Bitte den Code aus deiner Authenticator-App eingeben.`, knopf('clCode','Code eingeben','sm pri'));
  if(z === 'fehler') return box(`<b>Cloud-Abgleich fehlgeschlagen.</b> <span class="small">${esc(CL.fehler)}</span>`, knopf('clJetzt','Erneut versuchen','sm pri'));
  if(z === 'offline') return `<div class="note info small" style="margin-bottom:12px">Offline: Deine Änderungen werden abgeglichen, sobald du wieder Internet hast.</div>`;
  if(CL.laeuft || (CL.timer && cloudOffen())) return `<div class="small mut row" style="margin-bottom:10px;gap:8px">${CL.laeuft ? '<span class="spin" style="width:14px;height:14px;border-width:2px"></span>' : ''}Wird mit der Cloud abgeglichen …</div>`;
  return '';
}
function cloudZeige(){ const el = document.getElementById('clstatus'); if(el) el.innerHTML = cloudStatusHtml(); const k = document.getElementById('cllive'); if(k) k.innerHTML = liveText(); }
const liveText = () => CL.live ? '<span style="color:#1a7f37">● Live verbunden</span>: Änderungen erscheinen sofort auf dem anderen Gerät.' : 'Abgleich alle 20 Sekunden und beim Öffnen.';
/* Empfehlung: Google Authenticator (kostenlos, Anbieter Google LLC) */
const GA_IOS = 'https://apps.apple.com/de/app/google-authenticator/id388497605', GA_ANDROID = 'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2';
const googleEmpfehlung = (offen = false) => `<details class="small" ${offen ? 'open' : ''}><summary><b>Empfohlen: Google Authenticator</b> (kostenlos)</summary><p style="margin:8px 0">Wir empfehlen die App <b>Google Authenticator</b>. Sie ist kostenlos, Anbieter ist <b>Google LLC</b>. Apps mit ähnlichem Namen, die ein Abo verlangen, sind Nachahmer.</p>
  <div class="row wrap" style="gap:16px;justify-content:center"><a href="${GA_IOS}" target="_blank" rel="noopener" style="text-align:center;text-decoration:none;color:inherit"><img src="img/qr-authenticator-ios.svg" alt="QR-Code App Store" style="width:120px;height:120px;display:block"><span>iPhone und iPad<br>(App Store)</span></a>
  <a href="${GA_ANDROID}" target="_blank" rel="noopener" style="text-align:center;text-decoration:none;color:inherit"><img src="img/qr-authenticator-android.svg" alt="QR-Code Google Play" style="width:120px;height:120px;display:block"><span>Android<br>(Google Play)</span></a></div>
  <p class="mut" style="margin:8px 0 0">QR-Code mit der Kamera des Handys scannen oder auf dem Handy direkt antippen.</p></details>`;
const codeFeld = () => `<label class="field"><span>Code aus der Authenticator-App</span><input id="clcode" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" style="font-size:22px;letter-spacing:4px"></label>`;
A.clCode = () => { openModal({ render: () => ({ title:'Zwei-Faktor-Code', body:`<div class="stack"><p style="margin:0">Öffne deine Authenticator-App und gib den 6-stelligen Code für „Sanierungskosten“ ein.</p><div class="card"><div class="fields">${codeFeld()}</div></div></div>`, foot: knopf('clCodeOk','Bestätigen','pri',{ einmal:'' }) }) }); setTimeout(() => document.getElementById('clcode')?.focus(), 100); };
A.clCodeOk = async () => { await codePruefen(document.getElementById('clcode')?.value); await closeModal(true); CL.zustand = ''; CL.fehler = ''; toast('Bestätigt', 2000); await abgleich(); rerender(); };
A.mfaNeu = async () => {
  if(brauchtCode()) return A.clCode();
  const u = await authReq('user'); for(const f of (u.factors || []).filter(f => f.factor_type === 'totp' && f.status !== 'verified')) await authReq('factors/' + f.id, { method:'DELETE' }).catch(() => {});   // abgebrochene Versuche aufräumen
  const e = await authReq('factors', { method:'POST', body:JSON.stringify({ factor_type:'totp', friendly_name:'Sanierungskosten ' + new Date().toISOString().slice(0, 16), issuer:'Sanierungskosten' }) });
  const roh = e.totp?.qr_code || '', svg = roh.startsWith('<') ? roh : /^data:image\/svg\+xml;utf-?8,</i.test(roh) ? roh.slice(roh.indexOf(',') + 1) : '';
  const qr = svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : roh;
  openModal({ onClose: () => { if(!clCfg().mfa) authReq('factors/' + e.id, { method:'DELETE' }).catch(() => {}); }, render: () => ({ title:'Zwei-Faktor-Anmeldung einrichten', body:`<div class="stack">
    ${googleEmpfehlung()}
    <p style="margin:0"><b>1.</b> In deiner Authenticator-App einen neuen Code hinzufügen und diesen QR-Code scannen. Am iPhone geht es auch direkt: ${`<a href="${esc(e.totp?.uri || '')}">in Passwörter oder einer anderen App öffnen</a>`}.</p>
    <div style="text-align:center"><img src="${esc(qr)}" alt="QR-Code" style="width:200px;height:200px;background:#fff;padding:8px;border-radius:8px"></div>
    <p class="small mut" style="margin:0;word-break:break-all">Ohne Scannen: Schlüssel <b style="user-select:all">${esc(e.totp?.secret || '')}</b> von Hand eingeben.</p>
    <p style="margin:0"><b>2.</b> Den angezeigten 6-stelligen Code hier eintragen:</p><div class="card"><div class="fields">${codeFeld()}</div></div>
    <div class="note info small">Danach fragt die App bei jeder neuen Anmeldung nach dem Code, auf dem anderen Gerät einmalig gleich danach. Dieses Gerät bleibt angemeldet.</div></div>`,
    foot: knopf('mfaOk','Einschalten','pri',{ einmal:'', id:e.id }) }) });
};
A.mfaOk = async el => { setClCfg({ ...clCfg(), faktor:el.dataset.id }); try { await codePruefen(document.getElementById('clcode')?.value); } catch(err){ setClCfg({ ...clCfg(), faktor:'' }); throw err; }
  setClCfg({ ...clCfg(), mfa:true }); await closeModal(true); toast('Zwei-Faktor-Anmeldung ist eingeschaltet', 3500); rerender(); };
A.mfaAus = async () => { if(!confirm('Zwei-Faktor-Anmeldung ausschalten? Danach reichen wieder E-Mail und Passwort.')) return;
  if(brauchtCode()) return A.clCode();
  await authReq('factors/' + clCfg().faktor, { method:'DELETE' }); setClCfg({ ...clCfg(), mfa:false, faktor:'' }); toast('Zwei-Faktor-Anmeldung ist ausgeschaltet'); rerender(); };
A.clJetzt = () => { CL.zustand = ''; return abgleich(); };
A.clLogin = () => openModal({ render: () => ({ title:'Bei Supabase anmelden', body:`<div class="card"><div class="fields">${clFelder(true)}</div></div>`, foot: knopf('clVerbinden','Anmelden','pri',{ einmal:'' }) }) }, { ...clCfg(), email:clCfg().konto || '' });
const clFelder = nurLogin => (nurLogin || CL_FEST.url ? '' : feld('Project URL','url',{ ph:'https://abcdefgh.supabase.co' }) + feld('Publishable key','key',{ ph:'sb_publishable_…' })) + feld('E-Mail','email',{ type:'email' }) + `<label class="field"><span>Passwort</span><input type="password" id="clpw" autocomplete="current-password"></label>`;
A.clVerbinden = async () => {
  const url = (F.url || clCfg().url || '').trim().replace(/\/+$/, ''), key = (F.key || clCfg().key || '').trim(), email = (F.email || '').trim(), pw = document.getElementById('clpw')?.value || '';
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw new Error('Die Project URL sieht so aus: https://abcdefgh.supabase.co');
  if(key.length < 20) throw new Error('Bitte den Publishable key einfügen.'); if(!email || !pw) throw new Error('Bitte E-Mail und Passwort eingeben.');
  const alt = clCfg(); setClCfg({ ...alt, url, key });
  try { await clAuth('password', { email, password:pw }); } catch(e){ if(!alt.rt) setClCfg({ url, key }); throw e; }
  if(alt.uid && alt.uid !== clCfg().uid){ setClQ({ r:{}, fdel:[] }); CL.dateien = null; }
  await closeModal(true); CL.zustand = ''; CL.fehler = ''; liveStop();
  await mfaPruefen().catch(() => {}); if(brauchtCode()){ CL.zustand = 'mfa'; rerender(); return A.clCode(); }
  toast('Verbunden, Daten werden abgeglichen …', 4000); await abgleich(); rerender();
};
A.clTrennen = () => { if(!confirm('Cloud trennen? Die Daten in Supabase bleiben dort erhalten, werden aber nicht mehr abgeglichen.')) return; const c = clCfg(); setClCfg({ url:c.url, key:c.key }); CL.mfaGeprueft = false; liveStop(); CL.zustand = ''; CL.dateien = null; setClQ({ r:{}, fdel:[] }); const m = syncMeta(); delete m.clNr; delete m.clUid; setSyncMeta(m); rerender(); };
A.clAbgleich = async () => { CL.zustand = ''; await abgleich(); if(!CL.zustand) toast('Alles ist aktuell'); rerender(); };
A.clNeu = () => openModal({ render: () => ({ title:'Mit Supabase verbinden', body:`<div class="stack"><div class="card"><div class="fields">${clFelder(false)}</div></div><p class="small mut" style="margin:0">Die Werte findest du in deinem Supabase-Projekt, die Anleitung steht im GitHub-Repository in der README. Das Passwort wird nicht gespeichert.</p></div>`, foot: knopf('clVerbinden','Verbinden','pri',{ einmal:'' }) }) }, { url:clCfg().url || '', key:clCfg().key || '' });
const cloudKarte = () => { const c = clCfg(), m = syncMeta();
  if(cloudAktiv()) return `<div class="card stack"><h2>Cloud (Supabase)</h2>${kv([['Konto', esc(c.konto || '')], ['Zuletzt gesendet', zeit(m.gesichert)], ['Noch zu senden', String(cloudOffen())], ['Projekt', esc(c.url.replace('https://', ''))]])}<p class="small mut" style="margin:0">Jede Änderung wird nach wenigen Sekunden abgeglichen. iPad und iPhone können gleichzeitig benutzt werden. Wird derselbe Eintrag auf beiden Geräten geändert, gilt die spätere Änderung.</p><p class="small" id="cllive" style="margin:0">${liveText()}</p><div class="row jb wrap" style="gap:8px"><span class="small"><b>Zwei-Faktor-Anmeldung:</b> ${c.mfa ? 'an' : 'aus'}</span>${c.mfa ? knopf('mfaAus','Ausschalten','sm') : knopf('mfaNeu','Einrichten','sm',{ einmal:'' })}</div>${googleEmpfehlung()}
    <label class="field"><span>Automatisch abmelden nach</span><select data-a="spMin">${[[15,'15 Minuten'],[30,'30 Minuten'],[60,'1 Stunde'],[240,'4 Stunden'],[0,'nie']].map(([v, t]) => `<option value="${v}" ${sperrMinuten() === v ? 'selected' : ''}>${t} ohne Nutzung</option>`).join('')}</select></label><div class="row wrap">${knopf('clAbgleich','Jetzt abgleichen','pri',{ einmal:'' })}${knopf('clTrennen','Trennen')}</div></div>`;
  return `<div class="card stack"><h2>Automatisch in der Cloud sichern</h2><p class="small" style="margin:0">Mit deinem eigenen Supabase-Projekt wird jede Änderung automatisch gesichert, und iPad und iPhone arbeiten gleichzeitig mit denselben Daten.</p><div>${knopf('clNeu','Mit Supabase verbinden','pri')}</div></div>`; };
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState === 'visible' && pruefeSperre()) return;
  if(!cloudAktiv()) return;
  if(document.visibilityState === 'hidden'){ if(cloudOffen()) abgleich(); }
  else { liveStart(); planeAbgleich(200); }
});
/* =====================================================================
   Automatische Abmeldung: nach einer Zeit ohne Bedienung (Standard 1 Stunde) wird die
   Supabase-Sitzung beendet und die App gesperrt. Entsperren mit Passwort und ggf. Code.
   Gilt nur, wenn die Cloud verbunden ist. Einstellung je Gerät.
   ===================================================================== */
const SP_MIN = 'sk_sperre_min', SP_AKTIV = 'sk_aktiv', SP_ZU = 'sk_gesperrt';
const sperrMinuten = () => { const v = localStorage.getItem(SP_MIN); return v === null ? 60 : +v || 0; };
const sperreAktiv = () => !!(clCfg().url && clCfg().uid && sperrMinuten() > 0);
const gesperrt = () => localStorage.getItem(SP_ZU) === '1';
let spZuletzt = 0;
const aktiv = () => { const t = Date.now(); if(t - spZuletzt > 15e3 && !gesperrt()){ spZuletzt = t; try { localStorage.setItem(SP_AKTIV, String(t)); } catch(_){} } };
['pointerdown','keydown','touchstart','wheel'].forEach(ev => document.addEventListener(ev, aktiv, { passive:true, capture:true }));
function sperreNoetig(){ if(!sperreAktiv()) return false; if(gesperrt()) return true; const t = +localStorage.getItem(SP_AKTIV) || 0; if(!t){ aktiv(); return false; } return Date.now() - t > sperrMinuten() * 60e3; }
function pruefeSperre(){ if(document.getElementById('sperre')) return true; if(!sperreNoetig()) return false; sperren(); return true; }
function sperren(){
  const alt = clCfg(); try { localStorage.setItem(SP_ZU, '1'); } catch(_){}
  setClCfg({ ...alt, at:'', atBis:0, rt:'' }); clearTimeout(CL.timer); CL.timer = 0; liveStop(); CL.zustand = ''; CL.mfaGeprueft = false;
  if(alt.at) fetch(`${alt.url}/auth/v1/logout?scope=local`, { method:'POST', headers:{ apikey:alt.key, authorization:'Bearer ' + alt.at } }).catch(() => {});   // Sitzung auch bei Supabase beenden
  stapel.length = 0; M = null; F = {}; document.getElementById('ov')?.classList.remove('open'); document.getElementById('vw')?.classList.remove('open'); document.body.style.overflow = '';
  const main = document.getElementById('main'); if(main) main.innerHTML = '';
  let el = document.getElementById('sperre'); if(!el){ el = document.createElement('div'); el.id = 'sperre'; document.body.appendChild(el); }
  SP.schritt = 'pw'; sperrZeichnen();
}
const SP = { schritt:'pw' };
function sperrZeichnen(){ const el = document.getElementById('sperre'); if(!el) return; const c = clCfg(), min = sperrMinuten();
  el.innerHTML = `<div class="spbox stack"><div><h2 style="margin:0 0 4px">Sanierungskosten</h2><p class="small mut" style="margin:0">Abgemeldet nach ${min >= 60 ? (min / 60 === 1 ? 'einer Stunde' : min / 60 + ' Stunden') : min + ' Minuten'} ohne Nutzung. Bitte neu anmelden.</p></div>
    ${SP.schritt === 'pw' ? `<div class="fields"><label class="field"><span>E-Mail</span><input type="email" id="spmail" autocomplete="username" value="${esc(c.konto || '')}"></label><label class="field"><span>Passwort</span><input type="password" id="sppw" autocomplete="current-password"></label></div>${knopf('spAnmelden','Anmelden','pri',{ einmal:'' })}`
      : `<div class="fields">${codeFeld()}</div>${knopf('spCode','Bestätigen','pri',{ einmal:'' })}${knopf('spZurueck','Zurück','')}`}
    ${navigator.onLine ? '' : '<div class="note warn small">Keine Internetverbindung. Für die Anmeldung wird Internet benötigt.</div>'}</div>`;
  setTimeout(() => document.getElementById(SP.schritt === 'pw' ? (c.konto ? 'sppw' : 'spmail') : 'clcode')?.focus(), 50); }
document.addEventListener('keydown', e => { if(e.key === 'Enter' && document.getElementById('sperre') && e.target.closest?.('#sperre input')){ e.preventDefault(); document.querySelector('#sperre [data-a="spAnmelden"],#sperre [data-a="spCode"]')?.click(); } });
A.spAnmelden = async () => {
  const email = document.getElementById('spmail')?.value.trim(), pw = document.getElementById('sppw')?.value || '', alt = clCfg();
  if(!email || !pw) throw new Error('Bitte E-Mail und Passwort eingeben.');
  await clAuth('password', { email, password:pw });
  if(clCfg().uid !== alt.uid){ setClCfg({ ...clCfg(), uid:alt.uid, konto:alt.konto, at:'', atBis:0, rt:'' }); throw new Error('Bitte mit dem Konto anmelden, mit dem diese App verbunden ist: ' + (alt.konto || '')); }
  await mfaPruefen(); if(brauchtCode()){ SP.schritt = 'code'; return sperrZeichnen(); }
  await entsperren();
};
A.spCode = async () => { await codePruefen(document.getElementById('clcode')?.value); await entsperren(); };
A.spZurueck = () => { SP.schritt = 'pw'; sperrZeichnen(); };
async function entsperren(){ localStorage.removeItem(SP_ZU); spZuletzt = 0; aktiv(); document.getElementById('sperre')?.remove(); CL.zustand = ''; render(); toast('Angemeldet', 1500); if(!(await cloudBeimStart())) syncStart(); }
A.spMin = el => { try { localStorage.setItem(SP_MIN, el.value); } catch(_){} aktiv(); toast(+el.value ? 'Gespeichert' : 'Automatische Abmeldung ist aus'); };
setInterval(() => { if(document.visibilityState === 'visible') pruefeSperre(); }, 15e3);
window.addEventListener('online', () => { if(document.getElementById('sperre')) sperrZeichnen(); });

window.addEventListener('online', () => { if(cloudAktiv()){ if(CL.zustand === 'offline') CL.zustand = ''; abgleich(); } });
