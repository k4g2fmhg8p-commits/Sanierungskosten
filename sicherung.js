/* =====================================================================
   Datensicherung wie bei der Vereinskasse: eine ZIP-Datei mit allen Daten
   und Belegen (iCloud Drive o. Ä.), darin auch der Gesamtausdruck als PDF.
   Beim Öffnen fragt die App nach dem Datenstand.
   ===================================================================== */
const SYNC_KEY = 'sk_sync', SYNC_DATEI = 'Sanierung_Daten.zip';
function syncMeta(){ try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch(_){ return {}; } }
function setSyncMeta(m){ try { localStorage.setItem(SYNC_KEY, JSON.stringify(m)); } catch(_){} }
function datenStand(){ let m = ''; for(const c of COLLS) for(const o of D[c]){ const t = o.updatedAt || o.ts || ''; if(t > m) m = t; } return m; }
function ungesichert(){ const s = datenStand(), m = syncMeta(); if(!s) return 0; return !m.stand || s > m.stand ? Math.max(1, D.log.filter(l => l.ts > (m.stand || '')).length) : 0; }
function syncBanner(){ if(typeof cloudAktiv === 'function' && cloudAktiv()) return cloudBanner(); const n = ungesichert(); if(!n || !(D.firmen.length || D.eingang.length || D.massnahmen.length)) return ''; return `<div class="note warn row jb wrap" style="margin-bottom:12px"><span><b>${n === 1 ? '1 Änderung' : n + ' Änderungen'} noch nicht gesichert.</b> Vor dem Schließen bitte sichern.</span>${knopf('syncSave','Jetzt sichern','sm pri')}</div>`; }

async function buildDataZip(pdf){
  const zip = new JSZip(), stand = datenStand(), data = { app:'sanierungskosten', version:1, erstellt:nowIso(), stand, daten:{} }, meta = {};
  for(const c of COLLS) data.daten[c] = D[c]; zip.file('daten.json', JSON.stringify(data));
  for(const f of await store.allFiles()){ zip.file('dateien/' + f.id, f.data, { binary:true, compression:'STORE' }); meta[f.id] = { name:f.name, type:f.type, size:f.size, createdAt:f.createdAt }; }
  zip.file('dateien.json', JSON.stringify(meta)); if(pdf) zip.file(pdf.name, await pdf.arrayBuffer(), { binary:true, compression:'STORE' }); return { blob: await zip.generateAsync({ type:'blob', compression:'DEFLATE' }), stand };
}
async function readDataZip(file){
  const falsch = new Error(`Das ist keine Sicherung dieser App. Bitte die Datei ${SYNC_DATEI} wählen.`); let zip, data;
  try { zip = await JSZip.loadAsync(await file.arrayBuffer()); data = JSON.parse(await zip.file('daten.json').async('string')); } catch(_){ throw falsch; }
  if(data.app !== 'sanierungskosten' || !data.daten?.settings?.length) throw falsch;
  /* erst alles einlesen und prüfen, dann erst Gerätedaten ersetzen */
  const meta = JSON.parse(await zip.file('dateien.json')?.async('string') || '{}'), dateien = [];
  for(const [id, m] of Object.entries(meta)){ const f = zip.file('dateien/' + id); if(!f) throw new Error('Die Sicherung ist unvollständig, ein Beleg fehlt darin. Es wurde nichts geändert.'); dateien.push({ id, ...m, data: await f.async('arraybuffer') }); }
  return { data, dateien };
}
async function importData({ data, dateien }){
  await store.clear(); urlCache.clear(); for(const c of COLLS){ D[c] = data.daten[c] || []; for(const o of D[c]) await store.put(c, o); } for(const f of dateien) await store.putFile(f);
  SET = D.settings.find(s => s.id === 'main') || null;
}
A.syncLoad = async () => {
  const [file] = await pickFiles('.zip,application/zip,application/x-zip-compressed', false); if(!file) return;
  const r = await readDataZip(file), lokal = datenStand(), offen = ungesichert(), fs = r.data.stand || '';
  if(cloudAktiv() && !confirm('Die Cloud ist verbunden. Die Datei wird mit dem Cloud-Stand zusammengeführt: Einträge, die in der Cloud neuer sind, bleiben erhalten.\n\nFortfahren?')) return;
  if(lokal && fs === lokal && !cloudAktiv()){ setSyncMeta({ ...syncMeta(), stand:lokal, geladen:nowIso() }); await alleZu(); toast('Schon aktuell, Stand ' + zeit(fs)); return render(); }
  if(lokal && offen && !confirm(`Achtung: Auf diesem Gerät gibt es ${offen} Änderung(en), die nicht gesichert sind.\n\nDatei: Stand ${zeit(fs)}\nGerät: Stand ${zeit(lokal)}\n\nBeim Laden gehen sie verloren. Trotzdem laden?`)) return;
  if(lokal && !offen && fs < lokal && !confirm(`Die Datei (Stand ${zeit(fs)}) ist älter als die Daten auf diesem Gerät (Stand ${zeit(lokal)}).\n\nTrotzdem die ältere Datei laden?`)) return;
  toast('Datenstand wird geladen …', 20000); await importData(r); setSyncMeta({ ...syncMeta(), stand:datenStand(), geladen:nowIso(), gesichert:r.data.erstellt }); await alleZu(); await cloudNachImport(); toast('Geladen, Stand ' + zeit(fs)); render();
};
/* Die Dateinamen sind immer gleich, damit „Ersetzen“ die letzte Sicherung überschreibt. Ganz ohne Rückfrage geht das
   auf iPhone/iPad nicht: Safari lässt Web-Apps nicht selbst in Ordner schreiben. Herunterladen würde dort
   nummerierte Kopien erzeugen und wird deshalb nur angeboten, wenn Teilen nicht möglich ist. */
const teilbar = () => matchMedia('(pointer:coarse)').matches && !!navigator.canShare?.({ files:F.files });
/* genau EINE Datei, denn nur dann bietet iOS beim Sichern „Ersetzen“ an. Der Gesamtausdruck liegt in der ZIP. */
async function baueSicherung(f, m){ f.step = 'bau'; f.fehler = ''; if(M === m) drawModal();
  if(f.mitPdf && !f.pdf) try { f.pdf = await gesamtPdf(true); } catch(e){ console.error(e); f.fehler = 'Der Gesamtausdruck konnte nicht erstellt werden. Die Datensicherung ist trotzdem vollständig.'; }
  const z = await buildDataZip(f.mitPdf ? f.pdf : null); f.stand = z.stand; f.files = [new File([z.blob], SYNC_DATEI, { type:'application/zip' })]; f.step = 'bereit'; if(M === m) drawModal(); }
A.syncPdf = async () => { setSyncMeta({ ...syncMeta(), ohnePdf:!F.mitPdf }); await baueSicherung(F, M); };
A.syncSave = async () => {
  const f = { step:'bau', mitPdf:!syncMeta().ohnePdf }, m = { render: () => ({ title:'Daten sichern', body: F.step === 'bau' ? '<div class="card row"><span class="spin"></span>Sicherung und Gesamtausdruck werden erstellt …</div>' : `<div class="stack"><div class="list">${F.files.map(x => `<div class="li" style="cursor:default"><div class="main"><div class="t1">${esc(x.name)}</div><div class="t2 w">${F.mitPdf && F.pdf ? 'alle Daten, Belege und der Gesamtausdruck als PDF' : 'alle Daten und Belege'}</div></div><span class="small mut">${groesse(x.size)}</span></div>`).join('')}</div>${F.fehler ? `<div class="note warn small">${esc(F.fehler)}</div>` : ''}${haken('Gesamtausdruck (PDF) mit in die ZIP packen','mitPdf','syncPdf')}${teilbar() ? `<div class="note info small"><b>So bleibt immer nur eine Sicherung:</b><ol style="margin:4px 0 0;padding-left:18px"><li><b>Sichern</b> tippen, dann <b>In Dateien sichern</b></li><li>Denselben Ordner wie beim letzten Mal wählen, Namen nicht ändern</li><li>Bei der Rückfrage <b>Ersetzen</b> tippen, nicht „Beide behalten“</li></ol></div>` : '<div class="note info small">Im selben Ordner speichern und die vorhandene Datei ersetzen, dann bleibt immer nur eine Sicherung.</div>'}</div>`, foot: F.step === 'bau' ? '' : knopf('closeModal','Abbrechen') + (teilbar() && !F.fehlerTeilen ? knopf('syncShare','Sichern','pri') : knopf('syncDl','Herunterladen','pri')) }) };
  openModal(m, f); await baueSicherung(f, m);
};
async function syncDone(){ setSyncMeta({ ...syncMeta(), stand:F.stand, gesichert:nowIso() }); await closeModal(true); toast('Gesichert'); rerender(); }
A.syncShare = async () => { const files = F.files; if(!navigator.canShare?.({ files })) return A.syncDl(); try { await navigator.share({ files }); await syncDone(); } catch(e){ if(e.name === 'AbortError') return; F.fehlerTeilen = true; F.fehler = 'Teilen ist hier nicht möglich. Bitte „Herunterladen“ nutzen.'; drawModal(); } };
A.syncDl = async () => { F.files.forEach((x, i) => setTimeout(() => download(x, x.name), i * 800)); setTimeout(async () => { if(F.files && confirm('Wurde die Datei gespeichert?')) await syncDone(); }, 1500); };
/* Das Gerät bitten, die Daten dauerhaft aufzubewahren und nicht automatisch aufzuräumen (wichtig ohne Cloud) */
const DAUER = { ok:null };
async function dauerhaftSpeichern(){ try { if(!navigator.storage?.persist) return; DAUER.ok = await navigator.storage.persisted() || await navigator.storage.persist(); const el = document.getElementById('dauer'); if(el) el.innerHTML = dauerText(); } catch(_){} }
const dauerText = () => DAUER.ok === true ? 'ja' : DAUER.ok === false ? 'nein – App auf den Home-Bildschirm legen und von dort öffnen' : 'wird geprüft';
const syncZeilen = () => { const m = syncMeta(); return kv([['Stand auf diesem Gerät', `<b>${zeit(datenStand())}</b>`], ['Zuletzt gesichert', zeit(m.gesichert)], ['Zuletzt geladen', zeit(m.geladen)], ['Dauerhaft gespeichert', `<span id="dauer">${dauerText()}</span>`]]); };
function syncStart(){ if(!SET?.eingerichtet || M) return; const u = ungesichert();
  openModal({ render: () => ({ title:'Datenstand laden?', body:`<div class="stack"><p style="margin:0">Lade die Datei <b>${SYNC_DATEI}</b>, wenn du zuletzt auf einem anderen Gerät gearbeitet hast.</p><div class="card">${syncZeilen()}</div>${u ? '<div class="note warn small">Auf diesem Gerät gibt es ungesicherte Änderungen. Bitte zuerst sichern.</div>' : ''}</div>`, foot: knopf('closeModal','Mit Gerätestand weiter', u ? '' : 'pri') + (u ? knopf('syncErst','Erst sichern','pri') : '') + knopf('syncLoad','Datei laden') }) }); }
A.syncErst = async () => { await closeModal(true); await A.syncSave(); };
const sicherungKarte = () => cloudKarte() + `<div class="card stack"><h2>${cloudAktiv() ? 'Zusätzlich als Datei sichern' : 'Datensicherung'}</h2>${syncZeilen()}<div class="row wrap">${knopf('syncSave','Jetzt sichern','pri')}${knopf('syncLoad','Datei laden')}${knopf('gesamtPdf','Nur Gesamtausdruck (PDF)')}</div><p class="xs mut" style="margin:0">${cloudAktiv() ? 'Nur nötig, wenn du eine Kopie außerhalb der Cloud willst, z. B. mit Gesamtausdruck.' : 'Die App fragt bei jedem Öffnen nach dem Datenstand und erinnert an ungesicherte Änderungen.'}</p></div>`;
window.addEventListener('beforeunload', e => { if(SET && (cloudAktiv() ? cloudOffen() : ungesichert())){ e.preventDefault(); e.returnValue = ''; } });
let versteckt = 0; document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') versteckt = Date.now(); else if(versteckt && !cloudAktiv() && Date.now() - versteckt > 2 * 3600e3) syncStart(); });

/* ---------- Start ---------- */
(async () => {
  try { await loadAll(); } catch(e){ document.getElementById('main').innerHTML = `<div class="card"><h2>Speicher nicht verfügbar</h2><p>${esc(e.message)} Bitte die Seite nicht im privaten Modus öffnen.</p></div>`; return; }
  for(const e of D.eingang) if(e.status === 'liest') e.status = kiKey() ? 'fehler' : 'manuell', e.fehler = 'Das Lesen wurde unterbrochen.';
  dauerhaftSpeichern(); if(SET?.eingerichtet && sperreNoetig()) sperren(); else { render(); if(!(await cloudBeimStart())) syncStart(); } if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache:'none' }).then(r => r.update()).catch(() => {});
})();
