/* =====================================================================
   Automatische Sicherung in OneDrive (privates Microsoft-Konto).
   - Anmeldung: OAuth 2.0 mit PKCE direkt aus dem Browser, Endpunkt "consumers".
   - Rechte: nur Files.ReadWrite.AppFolder, also NUR der Ordner „Apps/<App-Name>“
     in OneDrive. Der Rest von OneDrive ist für die App unsichtbar.
   - Dateien dort: Sanierung_Daten.zip (alles) und Sanierung_Stand.json (Stand, Gerät, Zeit).
   - Abgleich: syncMeta().cloudStand = Stand, den dieses Gerät zuletzt in OneDrive gesehen
     oder hingelegt hat. Ist der OneDrive-Stand ein anderer, hat ein anderes Gerät gesichert.
   - Anmeldedaten liegen nur in diesem Browser (localStorage), nie in der Sicherung.
   ===================================================================== */
const OD_CLIENT = '';                       // Anwendungs-ID (Client-ID) aus Microsoft Entra, ist kein Geheimnis
const OD_KEY = 'sk_onedrive', OD_LOGIN = 'sk_od_login', OD_AUTH = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const OD_SCOPE = 'openid profile offline_access Files.ReadWrite.AppFolder', OD_GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
const OD_ZIP = 'Sanierung_Daten.zip', OD_STAND = 'Sanierung_Stand.json';
const OD = { zustand:'', fehler:'', laeuft:false, nochmal:false, timer:0 };
const odCfg = () => { try { return JSON.parse(localStorage.getItem(OD_KEY)) || {}; } catch(_){ return {}; } };
const setOdCfg = c => { try { localStorage.setItem(OD_KEY, JSON.stringify(c)); } catch(_){} };
const odClient = () => odCfg().clientId || OD_CLIENT;
const odAktiv = () => !!(odClient() && odCfg().verbunden);
const odRedirect = () => location.origin + location.pathname;
const geraet = () => /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer';
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const zufall = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

/* ---------- Anmeldung ---------- */
async function odAnmelden(still){
  const verifier = zufall(48), state = zufall(16), challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  try { localStorage.setItem(OD_LOGIN, JSON.stringify({ verifier, state, hash:location.hash, still:!!still })); } catch(_){}
  const p = new URLSearchParams({ client_id:odClient(), response_type:'code', redirect_uri:odRedirect(), response_mode:'query', scope:OD_SCOPE, state, code_challenge:challenge, code_challenge_method:'S256', prompt: still ? 'none' : 'select_account' });
  location.href = `${OD_AUTH}/authorize?${p}`;
}
async function odTokenAnfrage(felder){
  const res = await fetch(`${OD_AUTH}/token`, { method:'POST', headers:{ 'content-type':'application/x-www-form-urlencoded' }, body:new URLSearchParams({ client_id:odClient(), scope:OD_SCOPE, ...felder }) });
  const j = await res.json().catch(() => ({})); if(!res.ok) { const e = new Error(j.error_description || j.error || 'Anmeldung fehlgeschlagen'); e.code = j.error; throw e; }
  const c = odCfg(), jetzt = Date.now(); let konto = c.konto;
  try { if(j.id_token){ const x = JSON.parse(decodeURIComponent(escape(atob(j.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); konto = x.preferred_username || x.email || x.name || konto; } } catch(_){}
  /* Microsoft gibt Web-Apps die Verlängerung (refresh token) nur für 24 Stunden */
  setOdCfg({ ...c, verbunden:true, konto, at:j.access_token, atBis:jetzt + (j.expires_in - 120) * 1000, rt:j.refresh_token || c.rt, rtBis:j.refresh_token ? jetzt + 23.5 * 3600e3 : c.rtBis });
}
/* Rückkehr von Microsoft: ?code=… oder ?error=… in der Adresse */
async function odRueckkehr(){
  const q = new URLSearchParams(location.search); if(!q.has('code') && !q.has('error')) return;
  let l = {}; try { l = JSON.parse(localStorage.getItem(OD_LOGIN)) || {}; localStorage.removeItem(OD_LOGIN); } catch(_){}
  history.replaceState(null, '', odRedirect() + (l.hash || ''));
  if(q.get('state') !== l.state) return;
  if(q.has('error')){ OD.zustand = 'anmelden'; if(!l.still) OD.fehler = q.get('error') === 'access_denied' ? 'Die Anmeldung wurde abgebrochen.' : 'Anmeldung bei Microsoft fehlgeschlagen: ' + (q.get('error_description') || q.get('error')); return; }
  try { await odTokenAnfrage({ grant_type:'authorization_code', code:q.get('code'), redirect_uri:odRedirect(), code_verifier:l.verifier }); OD.zustand = ''; OD.neuVerbunden = !l.still; }
  catch(e){ OD.zustand = 'anmelden'; OD.fehler = 'Anmeldung bei Microsoft fehlgeschlagen: ' + e.message; }
}
/* gültiger Zugang oder null, wenn eine neue Anmeldung nötig ist */
async function odToken(){
  const c = odCfg(); if(c.at && c.atBis > Date.now()) return c.at;
  if(c.rt && (c.rtBis || 0) > Date.now()) try { await odTokenAnfrage({ grant_type:'refresh_token', refresh_token:c.rt }); return odCfg().at; } catch(e){ if(e.code !== 'invalid_grant' && e.code !== 'interaction_required') throw e; }
  setOdCfg({ ...odCfg(), at:'', rt:'' }); return null;
}
/* abgelaufene Anmeldung: still bei Microsoft erneuern, höchstens alle 10 Minuten, sonst Knopf zeigen */
async function odErneuern(){
  const c = odCfg(); if(navigator.onLine && Date.now() - (c.stillVersuch || 0) > 600e3){ setOdCfg({ ...c, stillVersuch:Date.now() }); await odAnmelden(true); return new Promise(() => {}); }
  OD.zustand = 'anmelden'; odZeige(); return null;
}
async function gf(pfad, opt = {}, nochmal = true){
  const t = (await odToken()) || await odErneuern(); if(!t) throw Object.assign(new Error('Bitte bei Microsoft anmelden.'), { anmelden:true });
  const res = await fetch(OD_GRAPH + pfad, { ...opt, headers:{ ...(opt.headers || {}), authorization:'Bearer ' + t } });
  if(res.status === 401 && nochmal){ setOdCfg({ ...odCfg(), at:'' }); return gf(pfad, opt, false); }
  return res;
}
async function odDatei(name){ const r = await gf(`:/${name}`); if(r.status === 404) return null; if(!r.ok) throw new Error('OneDrive antwortet nicht (' + r.status + ').'); const it = await r.json(), d = await fetch(it['@microsoft.graph.downloadUrl']); if(!d.ok) throw new Error('Download aus OneDrive fehlgeschlagen.'); return d.blob(); }
async function odStand(){ const b = await odDatei(OD_STAND); return b ? JSON.parse(await b.text()) : null; }

/* ---------- Hochladen ---------- */
async function odZipHoch(blob){
  const s = await gf(`:/${OD_ZIP}:/createUploadSession`, { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ item:{ '@microsoft.graph.conflictBehavior':'replace' } }) });
  if(!s.ok) throw new Error('OneDrive-Upload konnte nicht starten (' + s.status + ').'); const { uploadUrl } = await s.json(), T = 320 * 1024 * 16, n = blob.size;
  for(let a = 0; a < n; a += T){ const e = Math.min(n, a + T); let r;
    for(let v = 0; v < 3; v++){ try { r = await fetch(uploadUrl, { method:'PUT', headers:{ 'content-range':`bytes ${a}-${e - 1}/${n}` }, body:blob.slice(a, e) }); if(r.ok) break; } catch(_){ r = null; } await new Promise(x => setTimeout(x, 1500 * (v + 1))); }
    if(!r?.ok) throw new Error('Upload nach OneDrive abgebrochen.'); }
}
async function odHochladen(erzwingen){
  if(!odAktiv()) return; if(!navigator.onLine){ OD.zustand = 'offline'; odZeige(); return; } if(OD.laeuft){ OD.nochmal = true; return; }
  OD.laeuft = true; OD.zustand = 'sichert'; OD.fehler = ''; odZeige();
  try {
    const remote = await odStand(), m = syncMeta();
    if(!erzwingen && remote && remote.stand !== m.cloudStand){ OD.zustand = 'konflikt'; OD.remote = remote; odZeige(); odKonflikt(); return; }
    const z = await buildDataZip(null); await odZipHoch(z.blob);
    const info = { stand:z.stand, geraet:geraet(), zeit:nowIso(), groesse:z.blob.size };
    const r = await gf(`:/${OD_STAND}:/content`, { method:'PUT', headers:{ 'content-type':'text/plain' }, body:JSON.stringify(info) }); if(!r.ok) throw new Error('Stand konnte nicht gespeichert werden (' + r.status + ').');
    setSyncMeta({ ...syncMeta(), stand:z.stand, gesichert:info.zeit, cloudStand:z.stand }); OD.zustand = '';
  } catch(e){ console.warn(e); OD.zustand = e.anmelden ? 'anmelden' : 'fehler'; OD.fehler = e.message; }
  finally { OD.laeuft = false; odZeige(); if(OD.nochmal || (OD.zustand === '' && ungesichert())){ OD.nochmal = false; if(OD.zustand === '') aenderung(1500); } }
}
/* wird von save() und remove() aufgerufen */
function aenderung(ms = 5000){ if(!odAktiv() || OD.zustand === 'konflikt') return; clearTimeout(OD.timer); OD.timer = setTimeout(() => odHochladen(), ms); odZeige(); }

/* ---------- Laden und Abgleich beim Öffnen ---------- */
async function odLaden(remote){
  OD.zustand = 'laedt'; odZeige(); toast('Stand aus OneDrive wird geladen …', 30000);
  const b = await odDatei(OD_ZIP); if(!b) throw new Error('In OneDrive fehlt die Datei ' + OD_ZIP + '.');
  const r = await readDataZip(new File([b], OD_ZIP)); await importData(r);
  setSyncMeta({ ...syncMeta(), stand:datenStand(), geladen:nowIso(), gesichert:remote.zeit, cloudStand:remote.stand }); OD.zustand = ''; await alleZu(); render();
  toast(`Stand vom ${remote.geraet || 'anderen Gerät'} geladen (${zeit(remote.zeit)})`, 4000);
}
async function odBeimStart(){
  if(!odAktiv() || !SET?.eingerichtet) return false;
  if(!navigator.onLine){ OD.zustand = 'offline'; odZeige(); return true; }
  try {
    const remote = await odStand(), m = syncMeta(), lokal = datenStand(), u = ungesichert();
    if(!remote){ if(lokal) await odHochladen(true); return true; }
    if(remote.stand === lokal){ if(m.cloudStand !== remote.stand) setSyncMeta({ ...m, stand:lokal, cloudStand:remote.stand }); OD.zustand = ''; odZeige(); return true; }
    if(remote.stand === m.cloudStand){ if(u) aenderung(500); return true; }   // nur hier geändert
    const leer = !COLLS.some(c => !['settings','log'].includes(c) && D[c].length);   // neues Gerät ohne eigene Daten
    if((!u && m.cloudStand) || leer){ await odLaden(remote); return true; }   // nur dort geändert: einfach laden
    OD.zustand = 'konflikt'; OD.remote = remote; odZeige(); odKonflikt(); return true;
  } catch(e){ console.warn(e); OD.zustand = e.anmelden ? 'anmelden' : 'fehler'; OD.fehler = e.message; odZeige(); return true; }
}
function odKonflikt(){ const r = OD.remote; if(!r) return; alleZu().then(() => openModal({ render: () => ({ title:'Zwei verschiedene Stände', body:`<div class="stack"><p style="margin:0">In OneDrive liegt ein anderer Stand als auf diesem Gerät. Wahrscheinlich wurde auf zwei Geräten gearbeitet.</p><div class="card">${kv([['OneDrive', `${esc(r.geraet || '')}, ${zeit(r.zeit)}`], ['Dieses Gerät', `${geraet()}, zuletzt geändert ${zeit(datenStand())}`]])}</div><div class="note warn small">Die beiden Stände lassen sich nicht zusammenführen. Der andere Stand wird überschrieben. Wenn du unsicher bist, sichere vorher diesen Stand zusätzlich als Datei.</div></div>`,
  foot: knopf('syncSave','Als Datei sichern') + knopf('odNimmCloud','OneDrive-Stand laden','',{ einmal:'' }) + knopf('odNimmHier','Diesen Stand behalten','pri',{ einmal:'' }) }) })); }
A.odNimmCloud = async () => { if(!confirm('Die Änderungen auf diesem Gerät gehen dabei verloren. Fortfahren?')) return; try { await odLaden(OD.remote); } catch(e){ OD.zustand = 'fehler'; OD.fehler = e.message; odZeige(); throw e; } };
A.odNimmHier = async () => { if(!confirm('Der Stand in OneDrive wird mit diesem Gerät überschrieben. Fortfahren?')) return; await closeModal(true); OD.zustand = ''; await odHochladen(true); toast('In OneDrive gesichert'); };

/* ---------- Anzeige ---------- */
function odBanner(){ return `<div id="odstatus">${odStatusHtml()}</div>`; }
function odStatusHtml(){
  if(!odAktiv()) return '';
  const z = OD.zustand, warte = !!OD.timer && ungesichert();
  if(z === 'anmelden') return `<div class="note warn row jb wrap" style="margin-bottom:12px"><span><b>OneDrive:</b> Bitte kurz neu anmelden, damit weiter automatisch gesichert wird.${OD.fehler ? `<br><span class="small">${esc(OD.fehler)}</span>` : ''}</span>${knopf('odLogin','Bei Microsoft anmelden','sm pri')}</div>`;
  if(z === 'fehler') return `<div class="note warn row jb wrap" style="margin-bottom:12px"><span><b>OneDrive-Sicherung fehlgeschlagen.</b> <span class="small">${esc(OD.fehler)}</span></span>${knopf('odJetzt','Erneut versuchen','sm pri')}</div>`;
  if(z === 'konflikt') return `<div class="note warn row jb wrap" style="margin-bottom:12px"><span><b>OneDrive:</b> zwei verschiedene Stände. Automatisches Sichern ist angehalten.</span>${knopf('odKonfliktZeigen','Lösen','sm pri')}</div>`;
  if(z === 'offline') return `<div class="note info small" style="margin-bottom:12px">Offline: Deine Änderungen werden in OneDrive gesichert, sobald du wieder Internet hast.</div>`;
  if(z === 'sichert' || z === 'laedt' || warte) return `<div class="small mut row" style="margin-bottom:10px;gap:8px">${z ? '<span class="spin" style="width:14px;height:14px;border-width:2px"></span>' : ''}${z === 'laedt' ? 'Wird aus OneDrive geladen …' : 'Wird in OneDrive gesichert …'}</div>`;
  return '';
}
function odZeige(){ const el = document.getElementById('odstatus'); if(el) el.innerHTML = odStatusHtml(); }
A.odLogin = () => odAnmelden(false);
A.odJetzt = () => odHochladen();
A.odKonfliktZeigen = () => odKonflikt();
A.odVerbinden = async () => { const id = (document.getElementById('odclient')?.value || '').trim() || odClient(); if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Das sieht nicht wie eine Anwendungs-ID aus (Format 1234abcd-…).'); setOdCfg({ ...odCfg(), clientId:id === OD_CLIENT ? '' : id }); await odAnmelden(false); };
A.odTrennen = () => { if(!confirm('OneDrive trennen? Die Sicherung in OneDrive bleibt dort erhalten, wird aber nicht mehr aktualisiert.')) return; const c = odCfg(); setOdCfg({ clientId:c.clientId }); OD.zustand = ''; const m = syncMeta(); delete m.cloudStand; setSyncMeta(m); rerender(); };
A.odAbgleich = async () => { await odBeimStart(); if(!OD.zustand) toast('OneDrive ist aktuell'); rerender(); };
const odKarte = () => { const c = odCfg(), m = syncMeta();
  if(odAktiv()) return `<div class="card stack"><h2>OneDrive</h2>${kv([['Konto', esc(c.konto || 'verbunden')], ['Zuletzt in OneDrive gesichert', zeit(m.gesichert)], ['Ablage', 'OneDrive › Apps › Sanierungskosten']])}<p class="small mut" style="margin:0">Änderungen werden nach wenigen Sekunden automatisch gesichert. Beim Öffnen holt sich die App den neuesten Stand, auch vom anderen Gerät. Bitte nicht auf zwei Geräten gleichzeitig arbeiten.</p><div class="row wrap">${knopf('odAbgleich','Jetzt abgleichen','pri',{ einmal:'' })}${knopf('odTrennen','Trennen')}</div></div>`;
  return `<div class="card stack"><h2>Automatisch in OneDrive sichern</h2><p class="small" style="margin:0">Mit deinem privaten Microsoft-Konto sichert die App jede Änderung automatisch und gleicht iPad und iPhone ab. Die App sieht dabei nur ihren eigenen Ordner in OneDrive.</p>${OD_CLIENT ? '' : `<label class="field"><span>Anwendungs-ID aus Microsoft Entra</span><input id="odclient" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="1234abcd-…" value="${esc(c.clientId || '')}"></label>`}<div>${knopf('odVerbinden','Mit OneDrive verbinden','pri')}</div>${OD.fehler ? `<div class="note warn small">${esc(OD.fehler)}</div>` : ''}</div>`; };
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden' && odAktiv() && OD.timer && ungesichert()){ clearTimeout(OD.timer); odHochladen(); } });
window.addEventListener('online', () => { if(odAktiv() && OD.zustand === 'offline'){ OD.zustand = ''; odBeimStart(); } });
