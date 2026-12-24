/* =====================================================================
   Oberfläche
   ===================================================================== */
const S = { view:'uebersicht', rsuche:'', rfilter:'alle', bart:'rechnungen', ztyp:'', zfirma:'', pfilter:'offen' };
const A = {}, VIEWS = {}, LIVE = {};
let M = null, F = {}; const stapel = [];
const IC = {
  home:'<path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z"/>', beleg:'<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/>',
  bank:'<path d="M3 9l9-5 9 5M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/>', firma:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.800a3.500 3.500 0 010 6.400M18 14.500c2.200.8 3.500 2.700 3.500 5.500"/>',
  punkte:'<path d="M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17M12 6h8M12 12h8M12 18h8"/>', zeit:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
  angebot:'<path d="M4 12l8-8h8v8l-8 8z"/><circle cx="15.500" cy="8.500" r="1.200"/>', isfp:'<path d="M4 20V10l8-6 8 6v10z"/><path d="M9 15c0-3 3-3 6-4 0 4-1 7-4 7-1.500 0-2-1-2-3z"/>',
  foerder:'<circle cx="12" cy="12" r="9"/><path d="M15.500 8.500a4.500 4.500 0 100 7M7 11h6M7 13.500h5"/>',
  set:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M4.900 19.100L7 17M17 7l2.100-2.100"/>',
  mehr:'<circle cx="5" cy="12" r="1.500"/><circle cx="12" cy="12" r="1.500"/><circle cx="19" cy="12" r="1.500"/>', cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>', mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'
};
const ic = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const NAV = [['uebersicht','Übersicht','home',1],['rechnungen','Belege','beleg',1],['auszahlung','Auszahlung','bank',1],['punkte','Offen','punkte',1],['angebote','Angebote','angebot'],['firmen','Firmen','firma'],['zeitstrahl','Zeitstrahl','zeit'],['foerderung','Förderung','foerder'],['isfp','iSFP','isfp'],['einstellungen','Einstellungen','set']];

function renderNav(){
  const n = offenePunkte().filter(p => p.lvl === 'bad').length, sek = NAV.some(x => x[0] === S.view && !x[3]);
  document.getElementById('side').innerHTML = `<div class="brand"><span style="color:var(--pri)">${ic('home',28)}</span><div>${esc(SET.projekt || 'Sanierung')}<small>Sanierungskosten</small></div></div>` +
    NAV.map(([id, l, i, mob]) => `<a href="#${id}" class="${S.view===id?'on':''} ${mob?'':'desk'}" ${S.view===id?'aria-current="page"':''}>${ic(i)}<span>${l}</span>${id==='punkte' && n ? `<span class="cnt">${n}</span>` : ''}</a>`).join('') +
    `<a href="#" class="more ${sek?'on':''}" data-a="mehr">${ic('mehr')}<span>Mehr</span></a>`;
}
A.mehr = () => openModal({ render: () => ({ title:'Mehr', body:`<div class="list">${NAV.filter(n => !n[3]).map(([id,l,i]) => `<div class="li" data-a="goModal" data-v="${id}">${ic(i)}<div class="main t1">${l}</div></div>`).join('')}</div>` }) });
A.goModal = async el => { await alleZu(); go(el.dataset.v); };
A.go = el => go(el.dataset.v);
function go(v){ if(location.hash !== '#' + v) location.hash = v; else render(); }
function render(){
  const side = document.getElementById('side');
  if(!SET || !SET.eingerichtet){ side.style.display = 'none'; return renderSetup(); }
  side.style.display = '';
  const v = (location.hash || '#uebersicht').slice(1); S.view = VIEWS[v] ? v : 'uebersicht'; renderNav();
  const main = document.getElementById('main');
  try { main.innerHTML = syncBanner() + VIEWS[S.view](); } catch(e){ console.error(e); main.innerHTML = `<div class="card"><h2>Fehler</h2><p>${esc(e.message)}</p></div>`; }
  fillThumbs(main);
}
function rerender(){ const y = window.scrollY; render(); window.scrollTo(0, y); }

/* ---------- Dialoge (stapelbar: zurück zum vorherigen) ---------- */
/* gescrollt wird nur der Inhalt, Kopf und Fuß des Dialogs stehen fest */
const mScroll = y => { const b = document.querySelector('#sheet .sb'); if(b && y !== undefined) b.scrollTop = y; return b ? b.scrollTop : 0; };
function openModal(m, f = {}){ if(M) stapel.push({ M, F, y: mScroll() }); M = m; F = f; drawModal(); document.getElementById('ov').classList.add('open'); mScroll(0); document.body.style.overflow = 'hidden'; }
function drawModal(){
  if(!M) return; const r = M.render(), sh = document.getElementById('sheet'), st = mScroll();
  sh.innerHTML = `<div class="sh"><h2>${r.title}</h2><button class="btn sm" data-a="closeModal" aria-label="${stapel.length ? 'Zurück' : 'Schließen'}">${stapel.length ? 'Zurück' : ic('x',18)}</button></div><div class="sb">${r.body}</div>${r.foot ? `<div class="sf">${r.foot}</div>` : ''}`;
  mScroll(st); fillThumbs(sh);
}
async function closeModal(force){
  if(M && M.onClose && !force && (await M.onClose()) === false) return false;
  const p = stapel.pop();
  if(p){ M = p.M; F = p.F; drawModal(); mScroll(p.y); }
  else { M = null; F = {}; document.getElementById('ov').classList.remove('open'); document.body.style.overflow = ''; }
}
async function alleZu(){ stapel.length = 0; await closeModal(true); }
A.closeModal = async () => { await closeModal(); if(SET?.eingerichtet) rerender(); };
document.addEventListener('keydown', e => { if(e.key !== 'Escape') return; if(document.getElementById('vw').classList.contains('open')) A.vwZu(); else if(M) A.closeModal(); });
let toastT;
function toast(t, ms = 2800){ const el = document.getElementById('toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => el.style.display = 'none', ms); }
const meldung = m => toast(String(m), 6000);

/* ---------- Ereignisse ---------- */
let laeuft = false;
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if(!el || el.matches('select,input')) return;
  const fn = A[el.dataset.a]; if(!fn) return; if(el.tagName === 'A') e.preventDefault();
  if(el.dataset.einmal !== undefined){ if(laeuft) return; laeuft = true; }
  try { await fn(el, e); } catch(err){ console.error(err); meldung(err.message); } finally { if(el.dataset.einmal !== undefined) laeuft = false; }
});
document.addEventListener('change', async e => { const el = e.target; if(el.matches('select,input') && A[el.dataset.a]) try { await A[el.dataset.a](el, e); } catch(err){ console.error(err); meldung(err.message); } });
document.addEventListener('input', e => {
  const el = e.target, v = el.type === 'checkbox' ? el.checked : el.value;
  if(el.dataset.f){ const ks = el.dataset.f.split('.'); let x = F; for(const k of ks.slice(0,-1)) x = x[k] = x[k] ?? {}; x[ks.at(-1)] = v; }
  if(el.dataset.s) S[el.dataset.s] = v;
  if(el.dataset.live) LIVE[el.dataset.live]?.();
});
window.addEventListener('hashchange', () => { if(location.hash === '#') return; render(); window.scrollTo(0,0); });
A.neu = () => drawModal();          // Formular neu zeichnen (z. B. nach Auswahl)
A.seg = el => { F[el.dataset.k] = el.dataset.v; drawModal(); };
A.filter = el => { S[el.dataset.k] = el.dataset.v; rerender(); };
A.filterSel = el => { S[el.dataset.k] = el.value; rerender(); };

/* ---------- Bausteine ---------- */
const tag = ([t, c]) => `<span class="tag ${c}">${esc(t)}</span>`;
const wegTag = w => WEGE[w] ? tag([WEGE[w].k, WEGE[w].c]) : tag(['EK oder Bank?', 't-warn']);
const uns = k => (F.unsicher || []).includes(k) ? ' unsicher' : '';
function feld(label, key, o = {}){
  const v = key.split('.').reduce((x, k) => x?.[k], F) ?? '';
  const attr = `data-f="${key}" ${o.live ? `data-live="${o.live}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}`;
  return `<label class="field${uns(o.u || key)}"><span>${label}</span>${o.area ? `<textarea ${attr} ${o.cls ? `class="${o.cls}"` : ''}>${esc(v)}</textarea>` : `<input ${attr} type="${o.type || 'text'}" ${o.geld ? 'inputmode="decimal" autocomplete="off"' : ''} ${o.mode ? `inputmode="${o.mode}"` : ''} value="${esc(v)}">`}</label>`;
}
const geld = (l, k, o = {}) => feld(l + ' (€)', k, { geld:1, ...o });
const dat = (l, k, o = {}) => feld(l, k, { type:'date', ...o });
function wahl(label, key, opts, o = {}){ return `<label class="field${uns(o.u || key)}"><span>${label}</span><select data-f="${key}" data-a="${o.a || 'neu'}">${opts.map(([v, l]) => opt(v, l, F[key])).join('')}</select></label>`; }
const haken = (l, k, a) => `<label class="ck"><input type="checkbox" data-f="${k}" ${a ? `data-a="${a}"` : ''} ${F[k] ? 'checked' : ''}><span>${l}</span></label>`;
const nameSort = a => [...a].sort((x, y) => x.name.localeCompare(y.name, 'de'));
const firmaOpts = (neu) => [['', '– bitte wählen –'], ...(neu ? [['__neu', '+ Neue Firma anlegen']] : []), ...nameSort(D.firmen).map(f => [f.id, f.name])];
const massOpts = () => [['', '– keine –'], ...D.massnahmen.map(m => [m.id, m.name])];
const zahl = (s, was) => { const n = parseNum(s); if(isNaN(n)) throw new Error(`Bitte einen gültigen Betrag eingeben${was ? ' (' + was + ')' : ''}.`); return r2(n); };
const zahl0 = s => { const n = parseNum(s); return isNaN(n) ? 0 : r2(n); };
const gs = n => n ? fmt(n) : '';
const kv = rows => `<dl class="kv">${rows.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const leer = (t, b = '') => `<div class="card empty"><p>${t}</p>${b}</div>`;
const knopf = (a, t, c = '', d = {}) => `<button class="btn ${c}" data-a="${a}" ${Object.entries(d).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${t}</button>`;
const upBtn = (c = 'pri') => knopf('upload', ic('cam', 18) + 'Beleg hochladen', c);
/* modus: 'form' = mit Betragsfeldern zum Aufteilen, 'detail' = nur Anzeige mit Knopf */
function wegSeg(key, alle = true, modus = ''){ const W = { ...WEGE, ...(modus ? { geteilt:GETEILT } : {}) }, w = W[F[key]];
  return `<div class="field"><span>Wie wird bezahlt?</span><div class="seg">${Object.entries(W).map(([id, x]) => `<button type="button" class="${F[key]===id?'on':''}" data-a="seg" data-k="${key}" data-v="${id}">${x.n}</button>`).join('')}</div>${w ? `<div class="small mut">${w.h}</div>` : alle ? '<div class="small mut">Kannst du auch später festlegen.</div>' : ''}</div>${modus === 'form' && F[key] === 'geteilt' ? anteileHtml() : ''}`; }
/* Aufteilung einer Rechnung in Euro. Felder liegen in F.antT, der Sollbetrag in F.soll oder im Rechnungsformular. */
const anteilSoll = () => F.soll ?? r2(zahl0(F.betragT) - zahl0(F.abzugT));
const anteileT = r => Object.fromEntries(Object.keys(WEGE).map(w => [w, gs(anteil(r, w))]));
function anteileHtml(){ F.antT ??= {}; return `<div class="stack" style="gap:10px">${Object.entries(WEGE).map(([w, x]) => `<div class="row" style="align-items:flex-end"><label class="field f1"><span><span class="dot" style="--c:${x.f}"></span> ${x.n} (€)</span><input inputmode="decimal" autocomplete="off" data-f="antT.${w}" data-live="anteil" value="${esc(F.antT[w] || '')}"></label><button type="button" class="btn" data-a="anteilRest" data-v="${w}" aria-label="Restbetrag bei ${x.n} eintragen">Rest</button></div>`).join('')}<div id="anteilinfo">${anteilInfo()}</div></div>`; }
const anteilSumme = () => sum(Object.keys(WEGE), w => zahl0(F.antT?.[w]));
function anteilInfo(){ const s = anteilSoll(), d = r2(s - anteilSumme()); return `<div class="note ${Math.abs(d) < .005 ? 'info' : 'warn'} small">${Math.abs(d) < .005 ? `Passt: ${eur(s)} vollständig aufgeteilt.` : d > 0 ? `Noch <b>${eur(d)}</b> von ${eur(s)} aufzuteilen.` : `<b>${eur(-d)}</b> zu viel verteilt, die Rechnung hat ${eur(s)}.`}</div>`; }
LIVE.anteil = () => { const el = document.getElementById('anteilinfo'); if(el) el.innerHTML = anteilInfo(); };
A.anteilRest = el => { const w = el.dataset.v, andere = sum(Object.keys(WEGE).filter(x => x !== w), x => zahl0(F.antT?.[x])); F.antT[w] = gs(Math.max(0, r2(anteilSoll() - andere))); drawModal(); };
/* liest die Aufteilung aus dem Formular und prüft sie gegen das, was schon gezahlt oder beantragt ist */
function anteileAus(alt){
  const a = {}; for(const w in WEGE){ a[w] = F.antT?.[w]?.trim() ? zahl(F.antT[w], WEGE[w].n) : 0; if(a[w] < 0) throw new Error('Bitte keine negativen Beträge aufteilen.'); }
  const d = r2(anteilSoll() - anteilSumme()); if(Math.abs(d) > .004) throw new Error(d > 0 ? `Es sind noch ${eur(d)} aufzuteilen.` : `Es sind ${eur(-d)} zu viel aufgeteilt.`);
  if(alt){ const selbst = selbstGezahlt(alt), bank = r2(sum(zahlungenVon(alt).filter(z => z.weg === 'bank' && zahlungFest(z)), z => z.betrag) + inAuftragR(alt)), vor = sum(zahlungenVon(alt), z => inAuftragZ(z));
    if(a.ek + a.vorgestreckt < selbst - .004) throw new Error(`Du hast schon ${eur(selbst)} selbst gezahlt. Eigenkapital und vorgestreckter Teil müssen zusammen mindestens so hoch sein.`);
    if(a.bank < bank - .004) throw new Error(`${eur(bank)} sind schon über einen Auszahlungsauftrag an die Bank gegangen. Der Anteil der Bank darf nicht kleiner sein.`);
    if(a.vorgestreckt < vor - .004) throw new Error(`${eur(vor)} stehen schon zur Erstattung in einem Auszahlungsauftrag. Der vorgestreckte Teil darf nicht kleiner sein.`); }
  return a;
}
/* schon eingetragene eigene Zahlungen an eine geänderte Aufteilung anpassen */
async function passeZahlungenAn(r, vorSoll){ let rest = vorSoll; const Z = zahlungenVon(r).filter(z => z.weg !== 'bank').sort((a, b) => inAuftragZ(b) - inAuftragZ(a));
  for(const z of Z) rest -= inAuftragZ(z);
  for(const z of Z){ const fest = inAuftragZ(z), v = r2(fest + Math.max(0, Math.min(z.betrag - fest, rest))); rest -= v - fest; const weg = v > .004 ? 'vorgestreckt' : 'ek', eigen = weg === 'ek' ? 0 : r2(z.betrag - v); if(z.weg !== weg || (z.eigen || 0) !== eigen){ z.weg = weg; z.eigen = eigen; await save('zahlungen', z, 'Zahlung neu aufgeteilt'); } } }
function anteilForm(id){ const r = byId('rechnungen', id), start = r.weg === 'geteilt' ? anteileT(r) : { ek:gs(sum(zahlungenVon(r).filter(z => z.weg !== 'bank'), z => z.betrag - vorTeil(z))), vorgestreckt:gs(sum(zahlungenVon(r), vorTeil)), bank:gs(r2(bankGezahlt(r) + inAuftragR(r))) };
  openModal({ render: () => ({ title:'Rechnung aufteilen', body:`<div class="stack"><p style="margin:0"><b>${esc(firmaName(r.firmaId))}</b> · ${eur(zahlbetrag(r))}</p><div class="card">${anteileHtml()}</div><p class="small mut" style="margin:0">„Rest“ trägt den noch fehlenden Betrag ein.${selbstGezahlt(r) ? ' Deine schon eingetragenen Zahlungen werden automatisch angepasst.' : ''}</p></div>`, foot: knopf('anteilSichern','Speichern','pri',{ id, einmal:'' }) }) }, { soll:zahlbetrag(r), antT:start }); }
A.anteilForm = el => anteilForm(el.dataset.id);
A.anteilSichern = async el => { const r = byId('rechnungen', el.dataset.id), a = anteileAus(r); r.weg = 'geteilt'; r.anteile = a; await save('rechnungen', r, 'Rechnung aufgeteilt'); await nachWegwechsel(r); await closeModal(true); toast('Gespeichert'); rerender(); };

/* Dateien im Formular (F.dateien) */
function dateienHtml(label = 'Beleg', edit = true, files = F.dateien){
  return `<div class="field"><span>${label}</span><div class="files">${(files || []).map((d, i) => `<span class="fthumb" role="button" tabindex="0" aria-label="${esc(d.name)} ansehen" data-a="datei" data-id="${d.fileId}">${thumb(d)}${edit ? `<span class="x" role="button" aria-label="Entfernen" data-a="dateiWeg" data-i="${i}">✕</span>` : ''}</span>`).join('')}${edit ? `<button type="button" class="btn sm" data-a="dateiPlus">${ic('cam',18)} Foto oder PDF</button>` : (files || []).length ? '' : '<span class="mut">kein Beleg</span>'}</div></div>`;
}
const AKZEPT = 'image/*,application/pdf';
/* Prüfsumme der Originaldatei, um doppelte Uploads zu erkennen */
const pruefsumme = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
/* Wo wird eine Datei verwendet? */
function verwendungen(){ const V = [], t = { eingang:() => 'neuer Beleg', rechnungen:r => `Rechnung ${r.rnr || r.nr} von ${firmaName(r.firmaId)}`, angebote:a => `Angebot von ${firmaName(a.firmaId)}`, zahlungen:z => `Zahlung vom ${dDE(z.datum)} an ${firmaName(byId('rechnungen', z.rechnungId)?.firmaId)}`, ereignisse:e => `Ereignis „${e.titel}“` };
  for(const c in t) for(const o of D[c]) for(const d of o.dateien || []) V.push({ c, o, d, name:t[c](o) }); for(const d of SET?.isfp?.dateien || []) V.push({ c:'isfp', o:SET.isfp, d, name:'Sanierungsfahrplan' }); return V; }
async function findeDoppelt(f, hash){ for(const v of verwendungen()){ if(v.d.hash ? v.d.hash === hash : false) return v; if(!v.d.hash && v.d.size === f.size){ const alt = await store.getFile(v.d.fileId); if(alt && await pruefsumme(alt.data) === hash) return v; } } return null; }
async function speichereDateien(fs){ const out = []; for(const f of fs){ if(!/^image\/|pdf/.test(f.type) && !/\.pdf$/i.test(f.name)) { meldung(`„${f.name}“ ist weder Bild noch PDF.`); continue; } const hash = await pruefsumme(await f.arrayBuffer()), dop = await findeDoppelt(f, hash), hier = out.some(x => x.hash === hash) || (F.dateien || []).some(x => x.hash === hash);
    if(hier || dop){ if(!confirm(`„${f.name}“ ist schon hochgeladen${dop ? ' (' + dop.name + ')' : ''}.\n\nTrotzdem noch einmal hinzufügen?`)) continue; }
    const r = await storeFile(f.type ? f : new File([f], f.name, { type:'application/pdf' })); out.push({ ...r, hash }); } return out; }
A.dateiPlus = async () => { const z = F, fs = await pickFiles(AKZEPT, true), neu = await speichereDateien(fs); z.dateien = [...(z.dateien || []), ...neu]; if(F === z) drawModal(); };
A.dateiWeg = el => { F.dateien.splice(+el.dataset.i, 1); drawModal(); };
A.dateiLoeschen = async el => { const id = el.dataset.id, v = verwendungen().find(v => v.d.fileId === id);
  if(v?.c === 'eingang' && v.o.dateien.length === 1) return verwerfen(v.o.id);
  if(!confirm(v && v.c !== 'eingang' ? `Nur die Datei löschen?\n\n${v.name} bleibt mit allen Beträgen erhalten.` : 'Diese Datei löschen?')) return;
  if(v){ v.o.dateien = v.o.dateien.filter(d => d.fileId !== id); if(v.c === 'isfp') await saveSettings(); else await save(v.c, v.o); await logIt('Datei gelöscht', v.c === 'isfp' ? 'settings' : v.c, v.o.id || 'main'); }
  if(F.dateien) F.dateien = F.dateien.filter(d => d.fileId !== id); for(const s of stapel) if(s.F.dateien) s.F.dateien = s.F.dateien.filter(d => d.fileId !== id);
  if(!verwendungen().some(v => v.d.fileId === id)) await store.delFile(id); A.vwZu(); toast('Datei gelöscht'); rerender(); if(M) drawModal(); };
/* neuen, noch nicht übernommenen Beleg wegwerfen */
async function verwerfen(id){ if(!confirm('Diesen Beleg löschen? Er wird dann nicht erfasst.')) return; await remove('eingang', id, 'Beleg verworfen'); await raeumeDateien(); A.vwZu(); if(M && (M.eingang === id || F.eingangId === id)) await closeModal(true); else if(M) drawModal(); toast('Beleg gelöscht'); rerender(); }
A.verwerfen = el => verwerfen(el.dataset.id);
const verwerfKnopf = () => F.eingangId ? knopf('verwerfen','Beleg löschen','',{ id:F.eingangId }) : '';
A.vwLaden = async el => { const f = await store.getFile(el.dataset.id); await teilen([new File([f.data], f.name, { type:f.type })]); };
async function teilen(files){ if(navigator.canShare?.({ files }) && matchMedia('(pointer:coarse)').matches){ try { await navigator.share({ files }); return true; } catch(e){ if(e.name === 'AbortError') return false; } } files.forEach((f, i) => setTimeout(() => download(f, f.name), i * 600)); return true; }
/* Dateien löschen, auf die nichts mehr verweist */
async function raeumeDateien(){
  const used = new Set([...(SET?.isfp?.dateien || [])].map(d => d.fileId)); for(const c of COLLS) for(const o of D[c]) for(const d of (o.dateien || [])) used.add(d.fileId);
  for(const f of await store.allFiles()) if(!used.has(f.id)) await store.delFile(f.id);
}

/* ---------- Ersteinrichtung ---------- */
function renderSetup(){
  document.getElementById('main').innerHTML = `<div style="max-width:560px;margin:0 auto" class="stack"><h1>Sanierungskosten</h1><p class="mut" style="margin:0">Rechnungen, Eigenkapital, Kredit und Förderung in einer App. Alle Angaben sind freiwillig und später änderbar.</p>
  <div class="card stack"><div class="fields">${projektFelder()}</div>${knopf('setupFertig','App starten','pri')}</div>
  <div class="card"><h3>Schon auf einem anderen Gerät genutzt?</h3><p class="small mut">Lade die gesicherte Datei ${SYNC_DATEI}.</p>${knopf('syncLoad','Datenstand laden')}</div></div>`;
}
const projektFelder = () => feld('Name des Projekts','projekt',{ ph:'z. B. Unser Haus' }) + feld('Dein Name (für E-Mails)','absender') + feld('Adresse der Baustelle','adresse') + geld('Gesamtbudget','budgetT') + geld('Kreditsumme','kreditT') + geld('Geplantes Eigenkapital','ekT') + feld('Bank','bank') + feld('E-Mail deiner Bank','bankMail',{ type:'email' }) + feld('Darlehensnummer','darlehen') + feld('IBAN deines Referenzkontos','refIban');
const projektAus = () => ({ projekt:F.projekt || 'Sanierung', absender:F.absender || '', adresse:F.adresse || '', bank:F.bank || '', bankMail:F.bankMail || '', darlehen:F.darlehen || '', refIban:ibanFmt(F.refIban), budget:zahl0(F.budgetT), kredit:zahl0(F.kreditT), ekPlan:zahl0(F.ekT) });
A.setupFertig = async () => { dauerhaftSpeichern(); SET = { id:'main', ...projektAus(), kiModell:'claude-sonnet-5-5', isfp:{}, eingerichtet:true }; F = {}; await saveSettings(); navigator.storage?.persist?.(); render(); };

/* ---------- Übersicht ---------- */
function splitBar(f){ const t = [['Kredit (Bank)', f.fk, WEGE.bank.f], ['Eigenkapital', f.ek, WEGE.ek.f], ['EK vorgestreckt', f.vor, WEGE.vorgestreckt.f]];
  return `<div class="split" aria-hidden="true">${t.filter(x => x[1] > 0).map(x => `<i style="flex:${x[1]};background:${x[2]}"></i>`).join('')}</div><div class="leg">${t.map(x => `<span><span class="dot" style="--c:${x[2]}"></span>${x[0]} <b>${eur(x[1])}</b></span>`).join('')}</div>`; }
VIEWS.uebersicht = () => {
  const f = finanz(), ber = sum(D.rechnungen, zahlbetrag), offen = sum(D.rechnungen.filter(r => offenVon(r) > 0), offenVon), auftr = D.angebote.filter(a => a.status === 'beauftragt'), rest = sum(auftr, a => Math.max(0, a.betrag - abgerechnet(a)));
  const geschaetzt = schaetzOffen(), prognose = r2(ber + rest + geschaetzt), FP = foerderplan(), foerd = fErhalten(), P = offenePunkte(), k = kandidaten();
  const eingereicht = sum(D.auftraege.filter(a => a.status === 'eingereicht'), auftragSumme);
  return `<div class="top"><h1>${esc(SET.projekt)}</h1><div class="acts">${upBtn()}</div></div>
  <div class="stack">
  ${D.eingang.length ? `<div class="note info row jb wrap"><span><b>${D.eingang.length} ${D.eingang.length === 1 ? 'Beleg wartet' : 'Belege warten'}</b> auf deine Prüfung.</span>${knopf('eingangListe','Ansehen','sm')}</div>` : ''}
  <div class="card"><div class="lbl">Bisher bezahlt</div><div class="big" style="font-size:32px;margin-bottom:12px">${eur(f.gesamt)}</div>${splitBar(f)}</div>
  <div class="g3">
    <div class="card"><div class="lbl">Noch offene Rechnungen</div><div class="big">${eur(offen)}</div></div>
    <div class="card"><div class="lbl">Beauftragt, noch nicht berechnet</div><div class="big">${eur(rest)}</div></div>
    <div class="card"><div class="lbl">Voraussichtlich gesamt</div><div class="big">${eur(prognose)}</div>${geschaetzt ? `<div class="small mut">inkl. ${eur(geschaetzt)} aus eigenen Schätzungen</div>` : ''}${SET.budget ? `<div class="small ${prognose > SET.budget ? '' : 'mut'}" ${prognose > SET.budget ? 'style="color:var(--red)"' : ''}>${prognose > SET.budget ? eur(prognose - SET.budget) + ' über Budget' : eur(SET.budget - prognose) + ' unter Budget'}</div>` : ''}</div></div>
  ${SET.kredit || SET.ekPlan ? `<div class="g2">${SET.kredit ? `<div class="card"><div class="row jb"><b>Kredit</b><span class="small mut">von ${eur(SET.kredit)}</span></div><div class="bar" style="margin:8px 0"><i style="width:${Math.min(100, f.fk / SET.kredit * 100)}%;background:${WEGE.bank.f}"></i></div><div class="small">Abgerufen ${eur(f.fk)}, noch verfügbar <b>${eur(SET.kredit - f.fk)}</b>${eingereicht ? `, davon eingereicht ${eur(eingereicht)}` : ''}</div></div>` : ''}${SET.ekPlan ? `<div class="card"><div class="row jb"><b>Eigenkapital</b><span class="small mut">von ${eur(SET.ekPlan)}</span></div><div class="bar" style="margin:8px 0"><i style="width:${Math.min(100, f.ekGesamt / SET.ekPlan * 100)}%;background:${WEGE.ek.f}"></i></div><div class="small">Gebunden ${eur(f.ekGesamt)}, noch übrig <b>${eur(SET.ekPlan - f.ekGesamt)}</b></div></div>` : ''}</div>` : ''}
  ${k.length ? `<div class="card row jb wrap"><div><b>${eur(sum(k, p => p.betrag))}</b> kannst du bei der Bank abrufen<div class="small mut">${eur(sum(k.filter(p => p.art === 'vorgestreckt'), p => p.betrag))} vorgestreckt, ${eur(sum(k.filter(p => p.art === 'bank'), p => p.betrag))} direkt an Firmen</div></div>${knopf('auftragNeu','Auszahlungsauftrag','pri')}</div>` : ''}
  ${FP.summe || foerd ? `<a class="card row jb" href="#foerderung" style="color:inherit;text-decoration:none"><div><div class="lbl">Förderung, höchstens möglich</div><div class="big pos">${eur(FP.summe)}</div></div><div class="small r">erhalten<br><b>${eur(foerd)}</b></div></a>` : ''}
  <div><div class="row jb sec"><span>Als Nächstes</span>${P.length > 5 ? `<a href="#punkte">Alle ${P.length}</a>` : ''}</div>${P.length ? `<div class="list">${P.slice(0,5).map(punktLi).join('')}</div>` : leer('Nichts offen.')}</div>
  ${D.firmen.length ? `<div><div class="sec">Summen je Firma</div>${firmenTabelle()}</div>` : leer('Lade deine erste Rechnung oder ein Angebot hoch. Die Firma wird dabei gleich mit angelegt.', upBtn())}
  </div>`;
};
function firmenTabelle(){
  const P = foerderplan(), Z = D.firmen.map(f => [f, firmaZahlen(f.id)]).sort((a, b) => b[1].berechnet - a[1].berechnet || a[0].name.localeCompare(b[0].name,'de')), s = k => eur(sum(Z, z => z[1][k]));
  return `<div class="scroll"><table class="t"><thead><tr><th>Firma</th><th class="num">Angebote</th><th class="num">Abgerechnet</th><th class="num">Bezahlt</th><th class="num">Offen</th><th class="num">Kredit</th><th class="num">EK</th><th class="num">EK vorgestr.</th><th class="num">Förderung max.</th></tr></thead><tbody>${Z.map(([f, z]) => `<tr class="click" data-a="firma" data-id="${f.id}"><td><b>${esc(f.name)}</b></td><td class="num">${z.angebot ? eur(z.angebot) : '–'}</td><td class="num">${eur(z.berechnet)}</td><td class="num"><b>${eur(z.gesamt)}</b></td><td class="num">${eur(z.offen)}</td><td class="num">${eur(z.fk)}</td><td class="num">${eur(z.ek)}</td><td class="num">${eur(z.vor)}</td><td class="num pos">${eur(P.vonFirma(f.id))}</td></tr>`).join('')}<tr class="sum"><td>Gesamt</td><td class="num">${s('angebot')}</td><td class="num">${s('berechnet')}</td><td class="num">${s('gesamt')}</td><td class="num">${s('offen')}</td><td class="num">${s('fk')}</td><td class="num">${s('ek')}</td><td class="num">${s('vor')}</td><td class="num pos">${eur(P.summe)}</td></tr></tbody></table></div>`;
}

/* ---------- Hochladen, Eingang, KI ---------- */
/* Hochladen: Kamera-Scan (mehrseitig) oder vorhandene Dateien */
A.upload = () => openModal({ render: () => ({ title:'Beleg hinzufügen', body:`<div class="list">
  <div class="li" data-a="scanStart">${ic('cam', 24)}<div class="main"><div class="t1">Mit der Kamera scannen</div><div class="t2 w">Mehrere Seiten, Ränder werden erkannt und begradigt</div></div></div>
  <div class="li" data-a="uploadDateien">${ic('beleg', 24)}<div class="main"><div class="t1">Dateien oder Fotos wählen</div><div class="t2 w">PDF oder Bilder, auch mehrere</div></div></div></div>` }) });
A.uploadDateien = async () => {
  await closeModal(true); const fs = await pickFiles(AKZEPT, true); if(!fs.length) return;
  if(fs.length === 1) return eingangNeu([fs]);
  openModal({ render: () => ({ title:`${fs.length} Dateien`, body:'<p style="margin:0">Gehören die Dateien zusammen?</p>', foot: knopf('upEins','Seiten eines Belegs','',{ einmal:'' }) + knopf('upViele','Lauter einzelne Belege','pri',{ einmal:'' }) }) }, { fs });
};
A.upEins = async () => { const fs = F.fs; await closeModal(true); await eingangNeu([fs]); };
A.upViele = async () => { const fs = F.fs; await closeModal(true); await eingangNeu(fs.map(f => [f])); };
async function eingangNeu(gruppen){
  toast('Wird gespeichert …'); const neu = [];
  for(const g of gruppen){ const dateien = await speichereDateien(g); if(dateien.length) neu.push(await save('eingang', { dateien, status: kiKey() ? 'liest' : 'manuell' }, 'Beleg hochgeladen')); }
  if(!neu.length) return;
  rerender(); if(neu.length === 1) oeffneEingang(neu[0].id); else A.eingangListe();
  for(const e of neu) if(kiKey()) await erkenne(e.id);
}
async function erkenne(id){
  const e = byId('eingang', id); if(!e) return;
  e.status = 'liest'; e.fehler = ''; aktualisiere(id);
  let ki, fehler; try { ki = await kiBeleg(e.dateien); } catch(err){ fehler = err.message; }
  const jetzt = byId('eingang', id); if(!jetzt) return;
  if(ki){ jetzt.ki = ki; jetzt.status = 'gelesen'; } else { jetzt.status = 'fehler'; jetzt.fehler = fehler; }
  await save('eingang', jetzt); aktualisiere(id);
}
function aktualisiere(id){
  if(M?.eingang === id && !M.zuordnen){ const e = byId('eingang', id); if(e.status === 'gelesen') return uebernehmen(id, true); drawModal(); }
  else if(M?.liste) drawModal(); else if(!M) rerender();
}
const ESTAT = { liest:['wird gelesen …','t-info'], gelesen:['gelesen, bitte prüfen','t-ok'], fehler:['nicht erkannt','t-bad'], manuell:['von Hand erfassen','t-gray'] };
A.eingangListe = () => openModal({ liste:true, render: () => ({ title:'Neue Belege', body: D.eingang.length ? `<div class="list">${D.eingang.map(e => `<div class="li" data-a="eingang" data-id="${e.id}">${thumb(e.dateien[0])}<div class="main"><div class="t1">${esc(e.ki?.firma?.name || e.dateien[0].name)}</div><div class="t2">${e.ki ? esc(eur(e.ki.zahlbetrag)) : ''}</div><div class="t3">${tag(ESTAT[e.status])}</div></div></div>`).join('')}</div>` : '<div class="empty">Alles übernommen.</div>' }) });
A.eingang = el => oeffneEingang(el.dataset.id);
function oeffneEingang(id){
  const e = byId('eingang', id); if(!e) return; if(e.status === 'gelesen') return uebernehmen(id);
  openModal({ eingang:id, render: () => { const e = byId('eingang', id) || { dateien:[] }; return { title:'Neuer Beleg', body:`<div class="stack">${dateienHtml('Datei', false, e.dateien)}
    ${e.status === 'liest' ? `<div class="card row"><span class="spin"></span><div>Beleg wird gelesen. Das dauert meist unter einer Minute. Du kannst weiterarbeiten.</div></div>` : ''}
    ${e.status === 'fehler' ? `<div class="note warn">${esc(e.fehler)} Du kannst den Beleg trotzdem von Hand erfassen.</div>` : ''}
    ${e.status === 'manuell' ? `<div class="note info small">Die automatische Erkennung ist noch nicht eingerichtet (Einstellungen › KI-Erkennung).</div>` : ''}
    <div class="field"><span>Von Hand erfassen als</span><div class="seg">${[['rechnung','Rechnung'],['angebot','Angebot'],['zahlungsbeleg','Zahlungsbeleg']].map(([v, l]) => `<button data-a="eingangAls" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div></div></div>`,
    foot: knopf('eingangWeg','Löschen','',{ id }) + (kiKey() && e.status !== 'liest' ? knopf('eingangKi','Automatisch lesen','pri',{ id }) : '') }; } });
}
A.eingangKi = el => { erkenne(el.dataset.id); };
A.eingangWeg = el => verwerfen(el.dataset.id);
A.eingangAls = async el => { const e = byId('eingang', el.dataset.id); await closeModal(true); belegForm(e, el.dataset.v, null); };
async function uebernehmen(id, ersetze){ const e = byId('eingang', id); if(ersetze) await closeModal(true); belegForm(e, e.ki.typ, e.ki); }
function belegForm(e, typ, ki){
  const x = ki || {}, fi = x.firma || {}, vorhanden = findeFirma(fi), pd = s => parseDate(s);
  const basis = { eingangId:e.id, dateien:[...e.dateien], ki:!!ki, unsicher:x.unsicher || [], hinweis:x.hinweis || '', firmaId: vorhanden ? vorhanden.id : fi.name ? '__neu' : '', fneu:{ name:fi.name || '', ansprech:fi.ansprechpartner || '', strasse:fi.strasse || '', plz:fi.plz || '', ort:fi.ort || '', email:fi.email || '', telefon:fi.telefon || '', website:fi.website || '', iban:fi.iban || '', steuernr:fi.steuernummer || '', gewerk:fi.gewerk || '' },
    massnahmeId: byId('massnahmen', x.massnahme_id) ? x.massnahme_id : '', beschreibung:x.beschreibung || '' };
  if(typ === 'angebot') return angebotForm({ ...basis, anr:x.nummer || '', datum:pd(x.datum) || today(), gueltigBis:pd(x.gueltig_bis), betragT:gs(x.zahlbetrag || x.gesamt_brutto), status:'offen' });
  if(typ === 'zahlungsbeleg') return belegZuZahlung(e, x, vorhanden);
  const gut = typ === 'gutschrift', b = x.zahlbetrag || (x.gesamt_brutto ? r2(x.gesamt_brutto - (x.abzug_bisherige_zahlungen || 0)) : 0), voll = Math.abs(b - (x.gesamt_brutto || 0)) < .02;
  const kauf = typ === 'kauf';
  rechnungForm({ ...basis, art: RARTEN[typ] ? typ : 'rechnung', rnr:x.nummer || '', datum:pd(x.datum) || today(), faellig:pd(x.faellig), betragT: b ? (gut ? '-' : '') + fmt(b) : '', nettoT: voll ? gs(x.netto) : '', ustT: voll ? gs(x.umsatzsteuer) : '', lohnT:gs(x.lohnanteil_brutto), skontoProzent: x.skonto_prozent ? String(x.skonto_prozent).replace('.', ',') : '', skontoBis:pd(x.skonto_bis),
    gesamtInfo: x.abzug_bisherige_zahlungen ? `Gesamtrechnung ${eur(x.gesamt_brutto)} abzüglich ${eur(x.abzug_bisherige_zahlungen)} bisherige Abschläge. Erfasst wird nur der noch zu zahlende Rest, damit nichts doppelt zählt.` : '', weg: kauf ? 'ek' : '', schonBezahlt:kauf, zDatum:pd(x.datum) || today() });
}
/* Zahlungsbeleg: passende offene Rechnung vorschlagen */
function belegZuZahlung(e, x, firma){
  const zweck = String(x.zahlung_verwendungszweck || '').toLowerCase(), punkte = r => (Math.abs(offenVon(r) - x.zahlbetrag) < .01 ? 3 : 0) + (firma && r.firmaId === firma.id ? 2 : 0) + (r.rnr && zweck.includes(r.rnr.toLowerCase()) ? 4 : 0);
  const R = D.rechnungen.filter(r => !istBezahlt(r)).map(r => [r, punkte(r)]).sort((a, b) => b[1] - a[1] || nachDatum(a[0], b[0]));
  const alt = D.zahlungen.filter(z => !z.dateien?.length && x.zahlbetrag && Math.abs(z.betrag - x.zahlbetrag) < .01);
  openModal({ eingang:e.id, zuordnen:true, render: () => ({ title:'Zahlungsbeleg zuordnen', body:`<div class="stack">${dateienHtml('Datei', false, e.dateien)}${x.zahlbetrag ? `<p style="margin:0">Erkannt: <b>${eur(x.zahlbetrag)}</b>${x.firma?.name ? ' an ' + esc(x.firma.name) : ''}${x.datum ? ' am ' + dDE(parseDate(x.datum)) : ''}</p>` : ''}
    ${alt.length ? `<div><div class="sec">Schon gebuchte Zahlung ohne Beleg</div><div class="list">${alt.map(z => `<div class="li" data-a="belegAnZahlung" data-id="${z.id}" data-e="${e.id}"><div class="main"><div class="t1">${esc(firmaName(byId('rechnungen', z.rechnungId)?.firmaId))}</div><div class="t2">gezahlt ${dDE(z.datum)}</div></div><div class="amt">${eur(z.betrag)}</div></div>`).join('')}</div></div>` : ''}
    <div><div class="sec">Offene Rechnungen</div>${R.length ? `<div class="list">${R.map(([r, p]) => `<div class="li" data-a="belegNeueZahlung" data-id="${r.id}" data-e="${e.id}"><div class="main"><div class="t1">${esc(firmaName(r.firmaId))}</div><div class="t2">${r.rnr ? 'Nr. ' + esc(r.rnr) + ' · ' : ''}${dDE(r.datum)}</div>${p >= 3 ? `<div class="t3">${tag(['passt','t-ok'])}</div>` : ''}</div><div class="amt">${eur(offenVon(r))}</div></div>`).join('')}</div>` : leer('Keine offene Rechnung vorhanden. Erfasse zuerst die Rechnung, der Beleg bleibt so lange unter „Neue Belege“.')}</div></div>`, foot: knopf('verwerfen','Beleg löschen','',{ id:e.id }) }) });
}
A.belegAnZahlung = async el => { const z = byId('zahlungen', el.dataset.id), e = byId('eingang', el.dataset.e); z.dateien = [...(z.dateien || []), ...e.dateien]; await save('zahlungen', z, 'Zahlungsbeleg ergänzt'); await remove('eingang', e.id); await closeModal(true); toast('Beleg zugeordnet'); rerender(); };
A.belegNeueZahlung = async el => { const e = byId('eingang', el.dataset.e), r = byId('rechnungen', el.dataset.id), x = e.ki || {}; await closeModal(true); zahlungForm({ rechnungId:r.id, datum:parseDate(x.datum) || today(), ...zahlungVorschlag(r, x.zahlbetrag), dateien:[...e.dateien], eingangId:e.id }); };

/* Firma im Formular */
function firmaBlock(){
  const f = byId('firmen', F.firmaId), n = F.fneu || {}, w = f && n.iban && f.iban && normIban(n.iban) !== normIban(f.iban);
  const neuDaten = f ? ['ansprech','strasse','plz','ort','email','telefon','website','iban','steuernr','gewerk'].filter(k => n[k] && !f[k]) : [];
  return `<div class="card stack">${wahl('Firma','firmaId',firmaOpts(true))}
    ${F.firmaId === '__neu' ? `<div class="fields">${feld('Firmenname','fneu.name')}${feld('Gewerk','fneu.gewerk')}${feld('Ansprechpartner','fneu.ansprech')}${feld('E-Mail','fneu.email',{ type:'email' })}${feld('Telefon','fneu.telefon',{ type:'tel' })}${feld('Straße','fneu.strasse')}${feld('PLZ','fneu.plz',{ mode:'numeric' })}${feld('Ort','fneu.ort')}${feld('IBAN','fneu.iban')}</div>` : ''}
    ${w ? `<div class="note warn small"><b>Achtung, andere IBAN.</b> Gespeichert: ${esc(f.iban)}. Auf dem Beleg: ${esc(n.iban)}. Bitte vor dem Bezahlen bei der Firma unter der bekannten Telefonnummer nachfragen.</div>` : ''}
    ${neuDaten.length ? `<div class="small mut">Fehlende Kontaktdaten werden aus dem Beleg ergänzt.</div>` : ''}</div>`;
}
async function firmaSichern(){
  const n = F.fneu || {};
  if(F.firmaId === '__neu'){ if(!n.name?.trim()) throw new Error('Bitte den Firmennamen eingeben.'); const f = await save('firmen', { ...n, name:n.name.trim() }, 'Firma angelegt'); F.firmaId = f.id; return f; }
  const f = byId('firmen', F.firmaId); if(!f) throw new Error('Bitte eine Firma wählen.');
  let neu = false; for(const k of ['ansprech','strasse','plz','ort','email','telefon','website','iban','steuernr','gewerk']) if(n[k] && !f[k]){ f[k] = n[k]; neu = true; }
  if(neu) await save('firmen', f, 'Kontaktdaten ergänzt'); return f;
}
const kiHinweis = () => F.ki ? `<div class="note ${F.hinweis || F.unsicher?.length ? 'warn' : 'info'} small">Automatisch ausgelesen. Bitte Beträge und Datum kurz mit dem Beleg vergleichen.${F.hinweis ? ' ' + esc(F.hinweis) : ''}</div>` : '';
async function eingangFertig(){ if(F.eingangId && byId('eingang', F.eingangId)) await remove('eingang', F.eingangId); }
function naechsterEingang(){ const e = D.eingang.find(e => e.status !== 'liest'); if(e && !M) toast(`Noch ${D.eingang.length} neue Belege offen`); }

/* ---------- Rechnungen ---------- */
function rStatus(r){ const o = offenVon(r), b = bezahltVon(r); if(istBezahlt(r)) return ['bezahlt','t-ok']; if(o < 0) return r.art === 'gutschrift' ? ['Gutschrift offen','t-warn'] : ['überzahlt','t-bad']; if(r.faellig && tageBis(r.faellig) < 0) return ['überfällig','t-bad']; return b > 0 ? [`noch ${eur(o)} offen`,'t-warn'] : ['offen','t-warn']; }
function wegTags(r){ if(r.weg === 'geteilt') return Object.keys(WEGE).filter(w => anteil(r, w) > 0).map(w => tag([`${WEGE[w].k} ${eur(anteil(r, w))}`, WEGE[w].c])).join(''); const s = new Set(zahlungenVon(r).map(z => z.weg)); if(!istBezahlt(r)) s.add(r.weg || ''); if(!s.size) s.add(r.weg || ''); return [...s].map(wegTag).join(''); }
/* teil: nur dieser Betrag der Rechnung zählt im gewählten Filter */
const rechnungLi = r => rechnungZeile(r);
const rechnungZeile = (r, teil = zahlbetrag(r)) => `<div class="li" data-a="rechnung" data-id="${r.id}">${thumb(r.dateien?.[0])}<div class="main"><div class="t1">${esc(firmaName(r.firmaId))}</div><div class="t2">${dDE(r.datum)}${r.rnr ? ' · Nr. ' + esc(r.rnr) : ''}${r.beschreibung ? ' · ' + esc(r.beschreibung) : ''}</div><div class="t3">${tag(rStatus(r))}${wegTags(r)}${auszahlungTags(r).map(tag).join('')}${tagChips(r)}</div></div><div class="amt">${eur(teil)}${Math.abs(teil - zahlbetrag(r)) > .004 ? `<div class="xs mut" style="font-weight:400">von ${eur(zahlbetrag(r))}</div>` : ''}</div></div>`;
const RFILTER = { alle:['Alle', () => true], offen:['Offen', r => !istBezahlt(r)], abruf:['Noch abrufen', r => kandidaten().some(k => k.rechnungId === r.id)], ek:['EK', r => wegAnteil(r, 'ek').betrag !== 0], vorgestreckt:['Vorgestreckt', r => wegAnteil(r, 'vorgestreckt').betrag !== 0], bank:['Bank direkt', r => wegAnteil(r, 'bank').betrag !== 0] };
/* welcher Teil der Rechnung gehört zum gewählten Filter? */
function filterAnteil(r){ const w = filterWeg(r), T = tagFilter(), g = zahlbetrag(r); if(!T) return w; const q = g ? tagTeil(r, T) / g : 0; /* Tag und Bezahlweg zusammen: anteilig */ return { betrag:r2(w.betrag * q), offen:w.offen === null ? null : r2(w.offen * q) }; }
function filterWeg(r){ const f = S.rfilter; if(WEGE[f]) return wegAnteil(r, f); if(f === 'abruf') return { betrag:sum(kandidaten().filter(k => k.rechnungId === r.id), k => k.betrag), offen:null }; return { betrag:zahlbetrag(r), offen:offenVon(r) }; }
function rechnungListe(){ const T = new Map(), t = r => { if(!T.has(r)) T.set(r, filterAnteil(r)); return T.get(r); }, q = S.rsuche.trim().toLowerCase(), TF = tagFilter(), L = D.rechnungen.filter(RFILTER[S.rfilter][1]).filter(r => !TF || Math.abs(tagTeil(r, TF)) > .004).filter(r => !q || (TF && q[0] === '#') || [firmaName(r.firmaId), r.rnr, r.beschreibung, fmt(r.betrag), byId('massnahmen', r.massnahmeId)?.name, tagText(r)].join(' ').toLowerCase().includes(q)).sort(nachDatum);
  return L.length ? `<div class="row jb wrap small mut" style="margin-bottom:6px"><span>${L.length} ${L.length === 1 ? 'Rechnung' : 'Rechnungen'}</span><span>${WEGE[S.rfilter] ? `Summe ${WEGE[S.rfilter].k}` : S.rfilter === 'abruf' ? 'Noch abzurufen' : 'Summe'} <b>${eur(sum(L, r => t(r).betrag))}</b>${S.rfilter === 'abruf' ? '' : ` · offen <b>${eur(sum(L, r => t(r).offen))}</b>`}</span></div><div class="list">${L.map(r => rechnungZeile(r, t(r).betrag)).join('')}</div>` : leer(D.rechnungen.length ? 'Keine Rechnung passt zum Filter.' : 'Noch keine Rechnungen.'); }
/* Seite „Belege“: Rechnungen, Angebote und Zahlungen nebeneinander */
const BART = { rechnungen:'Rechnungen', angebote:'Angebote', zahlungen:'Zahlungen' };
function belegListe(){ const q = S.rsuche.toLowerCase(), passt = (...x) => !q || x.join(' ').toLowerCase().includes(q), kopf = (n, t) => `<div class="row jb small mut" style="margin-bottom:6px"><span>${n}</span><span>${t}</span></div>`;
  if(S.bart === 'angebote'){ const L = D.angebote.filter(a => !S.rtag || (S.rtag === 'ohne' ? !byId('schaetzungen', a.schaetzungId) : !byId('schaetzungen', S.rtag) || a.schaetzungId === S.rtag)).filter(a => passt('#' + (byId('schaetzungen', a.schaetzungId)?.name || ''), firmaName(a.firmaId), a.anr, a.beschreibung, fmt(a.betrag), byId('massnahmen', a.massnahmeId)?.name)).sort(nachDatum); return L.length ? kopf(`${L.length} ${L.length === 1 ? 'Angebot' : 'Angebote'}`, `ohne abgesagte <b>${eur(sum(L.filter(a => a.status !== 'abgelehnt'), a => a.betrag))}</b>`) + `<div class="list">${L.map(a => angebotLi(a)).join('')}</div>` : leer(D.angebote.length ? 'Kein Angebot passt zur Suche.' : 'Noch keine Angebote.'); }
  if(S.bart === 'zahlungen'){ const f = z => firmaName(byId('rechnungen', z.rechnungId)?.firmaId), L = D.zahlungen.filter(z => passt(f(z), byId('rechnungen', z.rechnungId)?.rnr, fmt(z.betrag))).sort(nachDatum); return L.length ? kopf(`${L.length} ${L.length === 1 ? 'Zahlung' : 'Zahlungen'}`, `Summe <b>${eur(sum(L, z => z.betrag))}</b>`) + `<div class="list">${L.map(z => zahlungLi(z, f(z))).join('')}</div>` : leer(D.zahlungen.length ? 'Keine Zahlung passt zur Suche.' : 'Noch keine Zahlungen.'); }
  return rechnungListe(); }
VIEWS.rechnungen = () => `<div class="top"><h1>Belege</h1><div class="acts">${S.bart === 'zahlungen' ? '' : knopf(S.bart === 'angebote' ? 'angebotNeu' : 'rechnungNeu','Von Hand')}${upBtn()}</div></div><div class="stack">${D.eingang.length ? `<div class="note info row jb wrap"><span><b>${D.eingang.length} ${D.eingang.length === 1 ? 'Beleg wartet' : 'Belege warten'}</b> auf deine Prüfung.</span>${knopf('eingangListe','Ansehen','sm')}</div>` : ''}<div class="seg">${Object.entries(BART).map(([k, l]) => `<button class="${S.bart===k?'on':''}" data-a="filter" data-k="bart" data-v="${k}">${l}</button>`).join('')}</div><input type="search" placeholder="Firma, Nummer, Betrag …" aria-label="Suchen" data-s="rsuche" data-live="rliste" value="${esc(S.rsuche)}">${S.bart === 'zahlungen' ? '' : tagWahl()}${S.bart === 'rechnungen' ? `<div class="chips">${Object.entries(RFILTER).map(([k, v]) => `<button class="chip ${S.rfilter===k?'on':''}" data-a="filter" data-k="rfilter" data-v="${k}">${v[0]}</button>`).join('')}</div>` : ''}<div id="rliste">${belegListe()}</div>${S.bart === 'rechnungen' && D.rechnungen.length ? knopf('csv','Liste für Excel (CSV)','sm') : ''}</div>`;
LIVE.rliste = () => { const el = document.getElementById('rliste'); el.innerHTML = belegListe(); fillThumbs(el); };
A.csv = () => { const K = ['Intern','Firma','Rechnungsnr','Art','Datum','Fällig','Beschreibung','Maßnahme','Schätzung','Zu zahlen','Bezahlt','Offen','Eigenkapital','EK vorgestreckt','Kredit','davon Lohnanteil'];
  const L = [...D.rechnungen].sort((a, b) => -nachDatum(a, b)).map(r => { const f = finanz(zahlungenVon(r)); return [r.nr, firmaName(r.firmaId), r.rnr, RARTEN[r.art], dDE(r.datum), dDE(r.faellig), r.beschreibung, byId('massnahmen', r.massnahmeId)?.name || '', tagText(r), ...[zahlbetrag(r), bezahltVon(r), offenVon(r), f.ek, f.vor, f.fk, r.lohn || 0].map(csvNum)]; });
  /* führendes =,+,@ entschärfen, damit Excel Texte aus Belegen nie als Formel ausführt */
  const z = v => csvCell(/^[=+@\t]|^-(?![\d,]+$)/.test(String(v ?? '')) ? "'" + v : v);
  return teilen([new File(['\ufeff' + [K, ...L].map(x => x.map(z).join(';')).join('\r\n')], `Rechnungen_${today()}.csv`, { type:'text/csv' })]); };
A.rechnungNeu = el => rechnungForm({ datum:today(), art:'rechnung', firmaId:el.dataset.firma || '', dateien:[], weg:'' });

function rechnungForm(f){
  openModal({ onClose: formZu, render: () => {
    const as = D.angebote.filter(a => a.firmaId === F.firmaId && a.status === 'beauftragt'); if(F.angebotId === undefined && as.length === 1){ F.angebotId = as[0].id; F.massnahmeId ||= as[0].massnahmeId || ''; }
    return { title: F.id ? 'Rechnung bearbeiten' : 'Rechnung erfassen', body:`<div class="stack">${kiHinweis()}${dateienHtml('Rechnung')}${firmaBlock()}
    <div class="card stack"><div class="fields">${wahl('Art','art',Object.entries(RARTEN),{ u:'typ' })}${feld('Rechnungsnummer','rnr',{ u:'nummer' })}${dat('Rechnungsdatum','datum')}${dat('Fällig am','faellig')}${geld('Zu zahlen, brutto','betragT',{ u:'zahlbetrag', live:'rsumme' })}${feld('Beschreibung','beschreibung')}</div>${F.gesamtInfo ? `<div class="note info small">${esc(F.gesamtInfo)}</div>` : ''}<div id="rsumme">${rSummeHtml()}</div></div>
    <div class="card stack">${wegSeg('weg', true, 'form')}${!F.id ? haken(F.weg === 'geteilt' ? 'Meinen Anteil habe ich schon bezahlt' : 'Schon bezahlt','schonBezahlt','neu') + (F.schonBezahlt ? `<div class="fields">${dat('Bezahlt am','zDatum')}</div>` : '') : ''}</div>
    <div class="card"><div class="fields">${wahl('Maßnahme (iSFP)','massnahmeId',massOpts(),{ u:'massnahme_id' })}${wahl('Gehört zu Angebot','angebotId',[['','– keines –'], ...as.map(a => [a.id, `${eur(a.betrag)}${a.beschreibung ? ' · ' + a.beschreibung : ''}`])])}</div></div>
    ${D.schaetzungen.length ? `<div class="card">${tagHtml()}</div>` : ''}
    <details class="card"><summary>Weitere Angaben</summary><div class="fields" style="margin-top:10px">${geld('Netto','nettoT',{ u:'netto', live:'rsumme' })}${geld('Umsatzsteuer','ustT',{ u:'umsatzsteuer', live:'rsumme' })}${geld('Lohnanteil brutto (§ 35a)','lohnT',{ u:'lohnanteil_brutto' })}${feld('Skonto (%)','skontoProzent',{ geld:1 })}${dat('Skonto bis','skontoBis')}${geld('Abzug, z. B. genutztes Skonto','abzugT')}${feld('Notiz','notiz',{ area:1 })}</div></details></div>`,
    foot: verwerfKnopf() + knopf('rechnungSichern','Speichern','pri',{ einmal:'' }) }; } }, f);
}
function rSummeHtml(){ const b = parseNum(F.betragT), n = parseNum(F.nettoT), u = parseNum(F.ustT), dop = F.rnr && D.rechnungen.find(r => r.id !== F.id && r.firmaId === F.firmaId && normName(r.rnr) === normName(F.rnr));
  return (dop ? `<div class="note warn small"><b>Schon erfasst?</b> Rechnung Nr. ${esc(dop.rnr)} über ${eur(dop.betrag)} gibt es bei dieser Firma bereits.${F.eingangId ? ' Wenn es derselbe Beleg ist, tippe unten auf „Beleg löschen“.' : ''}</div>` : '') + (!isNaN(b) && !isNaN(n) && !isNaN(u) && Math.abs(n + u - b) > .02 ? `<div class="note warn small">Netto + Umsatzsteuer ergibt ${eur(n + u)}, nicht ${eur(b)}. Bitte prüfen.</div>` : ''); }
LIVE.rsumme = () => { LIVE.anteil(); LIVE.tagrest(); document.getElementById('rsumme').innerHTML = rSummeHtml(); };
async function formZu(){ return F.eingangId ? true : confirm('Ohne Speichern schließen?'); }
A.rechnungSichern = async () => {
  const betrag = zahl(F.betragT, 'zu zahlen'); if(!F.datum) throw new Error('Bitte das Rechnungsdatum eingeben.');
  if(F.art === 'gutschrift' ? betrag >= 0 : betrag < 0) throw new Error(F.art === 'gutschrift' ? 'Eine Gutschrift bitte mit Minus eingeben, z. B. -100,00.' : 'Ein negativer Betrag geht nur bei der Art „Gutschrift“.');
  const alt = byId('rechnungen', F.id), abzug = zahl0(F.abzugT);
  if(alt && inAuftragR(alt) > 0 && (!['bank','geteilt'].includes(F.weg) || r2(betrag - abzug - bezahltVon(alt)) < inAuftragR(alt) - .004)) throw new Error('Diese Rechnung steckt in einem Auszahlungsauftrag. Bitte zuerst dort herausnehmen.');
  const tags = D.schaetzungen.length ? tagsAus(r2(betrag - abzug)) : { schaetzungId:'', tagTeile:[] };
  const anteile = F.weg === 'geteilt' ? anteileAus(alt) : null; if(alt && alt.weg !== F.weg) pruefeWeg(alt, F.weg);
  const wegNeu = alt && (alt.weg !== (F.weg || '') || F.weg === 'geteilt');
  await firmaSichern();
  const r = { ...(alt || { nr:naechsteNr('rechnungen','R') }), firmaId:F.firmaId, art:F.art, rnr:(F.rnr || '').trim(), datum:F.datum, faellig:F.faellig || '', betrag, abzug, netto:zahl0(F.nettoT), ust:zahl0(F.ustT), lohn:zahl0(F.lohnT), skontoProzent:zahl0(F.skontoProzent), skontoBis:F.skontoBis || '', beschreibung:F.beschreibung || '', notiz:F.notiz || '', massnahmeId:F.massnahmeId || '', angebotId:F.angebotId || '', ...tags, weg:F.weg || '', anteile, dateien:F.dateien || [] };
  if(!F.id && F.schonBezahlt && !r.weg) throw new Error('Bitte wählen, wie bezahlt wurde.');
  await save('rechnungen', r, alt ? 'Rechnung geändert' : 'Rechnung erfasst');
  if(wegNeu) await nachWegwechsel(r);
  const selbst = anteile ? r2(anteile.ek + anteile.vorgestreckt) : zahlbetrag(r);
  if(!F.id && F.schonBezahlt && selbst) await save('zahlungen', { nr:naechsteNr('zahlungen','Z'), rechnungId:r.id, datum:F.zDatum || today(), betrag:selbst, ...teileZahlung(r, selbst), dateien:[], keinBeleg:r.art === 'kauf' }, 'Zahlung erfasst');
  await eingangFertig(); await closeModal(true); toast('Gespeichert'); rerender(); naechsterEingang();
};
A.rechnung = el => { const id = el.dataset.id; openModal({ render: () => {
  const r = byId('rechnungen', id); if(!r) return { title:'Rechnung', body:'<div class="empty">Gelöscht</div>' }; const Z = zahlungenVon(r).sort(nachDatum), a = byId('angebote', r.angebotId), o = offenVon(r);
  return { title: esc(firmaName(r.firmaId)), body:`<div class="stack"><div class="card"><div class="row jb wrap"><div><div class="lbl">${RARTEN[r.art]}${r.rnr ? ' Nr. ' + esc(r.rnr) : ''}</div><div class="big">${eur(zahlbetrag(r))}</div></div><div class="chips">${tag(rStatus(r))}${wegTags(r)}${auszahlungTags(r).map(tag).join('')}</div></div></div>
    ${wegKonflikt(r) ? `<div class="note warn"><b>Was stimmt?</b> In der Rechnung steht „${WEGE[r.weg].n}“, in der Zahlung ${[...new Set(Z.filter(z => z.weg !== r.weg || z.eigen).map(z => z.eigen ? 'eine Aufteilung' : `„${WEGE[z.weg].n}“`))].join(' und ')}.<div class="row wrap" style="margin-top:10px">${knopf('wegNachRechnung','Rechnung stimmt','sm',{ id, einmal:'' })}${knopf('wegNachZahlung','Zahlung stimmt','sm',{ id, einmal:'' })}</div></div>` : ''}
    ${!istBezahlt(r) ? `<div class="card stack">${(F.weg = r.weg, wegSeg('weg', true, 'detail')).replace(/data-a="seg"/g, `data-a="rWeg" data-id="${id}"`)}${r.weg === 'geteilt' ? kv(Object.keys(WEGE).filter(w => anteil(r, w)).map(w => [WEGE[w].n, `<b>${eur(anteil(r, w))}</b>`])) + `<div>${knopf('anteilForm','Beträge ändern','sm',{ id })}</div>` : ''}${r.weg === 'geteilt' && Math.abs(sum(Object.keys(WEGE), w => anteil(r, w)) - zahlbetrag(r)) > .004 ? '<div class="note warn small">Die Aufteilung passt nicht mehr zum Rechnungsbetrag. Bitte die Beträge ändern.</div>' : ''}</div>` : zahlbetrag(r) > 0 ? `<div>${knopf('anteilForm','Bezahlweg ändern','sm',{ id })}</div>` : ''}
    <div class="card"><div class="row jb"><h3>Zahlungen</h3><span class="small">${o > 0.004 ? `offen <b>${eur(o)}</b>` : ''}</span></div>${Z.length ? `<div class="list" style="margin-top:8px;border:1px solid var(--line)">${Z.map(z => zahlungLi(z)).join('')}</div>` : '<p class="small mut">Noch nichts bezahlt.</p>'}${!istBezahlt(r) ? `<div style="margin-top:10px">${bankOffen(r) > 0 ? `<p class="small mut">${r.weg === 'geteilt' ? `Der Bankanteil von ${eur(bankOffen(r))}` : 'Die Zahlung'} wird automatisch gebucht, sobald der Auszahlungsauftrag ausgezahlt ist.</p>` : ''}${knopf('zahlungNeu',r.weg === 'geteilt' && selbstOffen(r) > 0 ? `Meine Zahlung eintragen (${eur(selbstOffen(r))})` : 'Zahlung eintragen',selbstOffen(r) > 0 ? 'pri' : 'sm',{ id })}</div>` : ''}</div>
    ${D.schaetzungen.length ? `<div>${knopf('tagForm', tagAnteile(r).length ? 'Tags ändern oder aufteilen' : 'Tag hinzufügen','sm',{ id })}</div>` : ''}
    <div class="card stack">${dateienHtml('Rechnung', false, r.dateien)}${kv([['Intern', r.nr], ['Datum', dDE(r.datum)], ['Fällig', dDE(r.faellig)], ['Skonto', r.skontoProzent ? `${fmt(r.skontoProzent)} % bis ${dDE(r.skontoBis)}` : ''], ['Abzug', r.abzug ? eur(r.abzug) : ''], ['Netto / USt.', r.netto ? `${eur(r.netto)} / ${eur(r.ust)}` : ''], ['Lohnanteil', r.lohn ? eur(r.lohn) : ''], ['Beschreibung', esc(r.beschreibung)], ['Maßnahme', esc(byId('massnahmen', r.massnahmeId)?.name)], ['Tags', tagChips(r)], ['Angebot', a ? `${eur(a.betrag)}, abgerechnet ${eur(abgerechnet(a))}` : ''], ['Notiz', esc(r.notiz)]])}</div></div>`,
    foot: knopf('rechnungWeg','Löschen','',{ id }) + knopf('mailNeu', ic('mail',18) + 'E-Mail','',{ firma:r.firmaId, rechnung:id, typ:'rechnung' }) + knopf('rechnungEdit','Bearbeiten','',{ id }) }; } }); };
/* aus „geteilt“ zurück auf einen einzigen Weg: eigene Zahlungen mitziehen */
/* Bezahlweg steht an der Rechnung UND an jeder Zahlung. Damit beides immer gleich ist:
   pruefeWeg vor dem Speichern, nachWegwechsel nach Änderung der Rechnung, rechnungNachZahlung nach Änderung einer Zahlung. */
function pruefeWeg(r, weg){ if(weg && weg !== 'geteilt' && zahlungenVon(r).some(z => zahlungFest(z) && (z.weg !== weg || z.eigen))) throw new Error('Eine Zahlung dieser Rechnung gehört zu einem Auszahlungsauftrag. Bitte zuerst dort herausnehmen oder die Auszahlung zurücknehmen.'); }
async function nachWegwechsel(r){
  if(r.weg === 'geteilt'){ await bankZuEigen(r); return passeZahlungenAn(r, anteil(r, 'vorgestreckt')); }
  if(r.weg) for(const z of zahlungenVon(r)) if(!zahlungFest(z) && (z.weg !== r.weg || z.eigen)){ z.weg = r.weg; z.eigen = 0; await save('zahlungen', z, 'Bezahlweg der Zahlung angepasst'); } }
/* von Hand als „Bank“ gebuchte Zahlungen, die über den Bankanteil hinausgehen, zu eigenen machen */
async function bankZuEigen(r){ let zuviel = r2(bankGezahlt(r) - anteil(r, 'bank'));
  for(const z of zahlungenVon(r).filter(z => z.weg === 'bank' && !zahlungFest(z))){ if(zuviel < .005) break;
    if(z.betrag <= zuviel + .004){ zuviel = r2(zuviel - z.betrag); z.weg = 'ek'; z.eigen = 0; await save('zahlungen', z, 'Zahlung neu aufgeteilt'); }
    else { const { id, createdAt, updatedAt, ...k } = z; z.betrag = r2(z.betrag - zuviel); await save('zahlungen', z, 'Zahlung neu aufgeteilt'); await save('zahlungen', { ...k, nr:naechsteNr('zahlungen','Z'), betrag:zuviel, weg:'ek', eigen:0, dateien:[...(k.dateien || [])] }); zuviel = 0; } } }
async function rechnungNachZahlung(r){
  const Z = zahlungenVon(r); if(!Z.length) return; const a = { ek:sum(Z.filter(z => z.weg !== 'bank'), z => z.betrag - vorTeil(z)), vorgestreckt:sum(Z, vorTeil), bank:bankGezahlt(r) }, offen = offenVon(r);
  if(r.weg === 'geteilt' && offen > .004) return;                       // Plan gilt noch für den offenen Rest
  if(offen > .004){ if(!r.weg) r.weg = Z[0].weg; a[r.weg] = r2(a[r.weg] + offen); }
  const W = Object.keys(a).filter(w => Math.abs(a[w]) > .004);
  if(W.length === 1){ r.weg = W[0]; r.anteile = null; } else if(zahlbetrag(r) > 0 && offen > -.005){ r.weg = 'geteilt'; r.anteile = a; } else return;
  await save('rechnungen', r); }
A.wegNachZahlung = async el => { await rechnungNachZahlung(byId('rechnungen', el.dataset.id)); toast('Gespeichert'); rerender(); drawModal(); };
A.wegNachRechnung = async el => { const r = byId('rechnungen', el.dataset.id); pruefeWeg(r, r.weg); await nachWegwechsel(r); toast('Gespeichert'); rerender(); drawModal(); };
A.rWeg = async el => { const r = byId('rechnungen', el.dataset.id); if(el.dataset.v === 'geteilt') return anteilForm(r.id); if(inAuftragR(r) > 0) throw new Error('Diese Rechnung steckt in einem Auszahlungsauftrag. Bitte zuerst dort herausnehmen.'); pruefeWeg(r, el.dataset.v); r.weg = el.dataset.v; r.anteile = null; await save('rechnungen', r, 'Bezahlweg geändert'); await nachWegwechsel(r); drawModal(); };
A.rechnungEdit = el => { const r = byId('rechnungen', el.dataset.id); rechnungForm({ ...r, dateien:[...(r.dateien || [])], antT:anteileT(r), teile:teileT(r), betragT:fmt(r.betrag), nettoT:gs(r.netto), ustT:gs(r.ust), lohnT:gs(r.lohn), abzugT:gs(r.abzug), skontoProzent:gs(r.skontoProzent) }); };
A.rechnungWeg = async el => { const r = byId('rechnungen', el.dataset.id); if(positionen(p => p.rechnungId === r.id).length) throw new Error('Diese Rechnung steckt in einem Auszahlungsauftrag und kann nicht gelöscht werden.'); const Z = zahlungenVon(r);
  if(!confirm(`Rechnung über ${eur(r.betrag)}${Z.length ? ` mit ${Z.length} Zahlung(en)` : ''} und Beleg endgültig löschen?`)) return; for(const z of Z) await remove('zahlungen', z.id); await remove('rechnungen', r.id, 'Rechnung gelöscht'); await raeumeDateien(); await closeModal(true); rerender(); };

/* ---------- Zahlungen ---------- */
const zahlungLi = (z, firma) => `<div class="li" data-a="zahlung" data-id="${z.id}">${thumb(z.dateien?.[0])}<div class="main"><div class="t1">${firma ? esc(firma) : dDE(z.datum)}</div>${firma ? `<div class="t2">gezahlt ${dDE(z.datum)}</div>` : ''}<div class="t3">${z.eigen ? tag([`EK ${eur(z.eigen)}`, WEGE.ek.c]) + tag([`EK vorgestreckt ${eur(vorTeil(z))}`, WEGE.vorgestreckt.c]) : wegTag(z.weg)}${z.weg === 'vorgestreckt' ? tag(erstattet(z) >= vorTeil(z) - .004 ? ['von Bank erstattet','t-ok'] : inAuftragZ(z) > 0 ? ['im Auszahlungsauftrag','t-warn'] : ['noch abrufen','t-bad']) : ''}</div></div><div class="amt">${eur(z.betrag)}</div></div>`;
function zahlungVorschlag(r, betrag){ const b = betrag || (r.weg === 'geteilt' && selbstOffen(r) > 0 ? selbstOffen(r) : offenVon(r)), t = r.weg === 'geteilt' && selbstOffen(r) <= 0 ? { weg:'bank', eigen:0 } : teileZahlung(r, b); return { betragT:fmt(b), weg:t.weg, eigenT:gs(t.eigen) }; }
A.zahlungNeu = el => { const r = byId('rechnungen', el.dataset.id); zahlungForm({ rechnungId:r.id, datum:today(), ...zahlungVorschlag(r), dateien:[] }); };
A.zahlung = el => { const z = byId('zahlungen', el.dataset.id); zahlungForm({ ...z, betragT:fmt(z.betrag), eigenT:gs(z.eigen), dateien:[...(z.dateien || [])] }); };
function zahlungForm(f){ openModal({ onClose: f.id ? null : formZu, render: () => { const r = byId('rechnungen', F.rechnungId), fest = F.id && inAuftragZ(F) > 0 || F.auftragId, o = r2(offenVon(r) + (byId('zahlungen', F.id)?.betrag || 0));
  return { title: F.id ? 'Zahlung' : 'Zahlung eintragen', body:`<div class="stack"><p style="margin:0"><b>${esc(firmaName(r.firmaId))}</b>${r.rnr ? ' · Nr. ' + esc(r.rnr) : ''} · zu zahlen ${eur(o)}</p>${fest ? `<div class="note info small">Diese Zahlung gehört zu einem Auszahlungsauftrag. Betrag und Bezahlweg sind deshalb gesperrt.</div>${kv([['Betrag', eur(F.betrag)], ['Weg', WEGE[F.weg].n], ['Davon Eigenkapital', F.eigen ? eur(F.eigen) : '']])}` : `<div class="card stack"><div class="fields">${geld('Gezahlter Betrag','betragT',{ live:'zrest' })}${dat('Gezahlt am','datum')}</div><div id="zrest">${zRestHtml()}</div>${wegSeg('weg', false)}${F.weg === 'vorgestreckt' ? `${geld('Davon bleibt endgültig Eigenkapital','eigenT',{ live:'zrest' })}<div id="zteil">${zTeilHtml()}</div>` : ''}</div>`}
  <div class="card stack">${dateienHtml('Zahlungsbeleg (Überweisung, Kontoauszug, Quittung)')}${haken('Kein Zahlungsbeleg nötig','keinBeleg')}${feld('Notiz','notiz')}</div></div>`, foot: (F.id && !fest ? knopf('zahlungWeg','Löschen','',{ id:F.id }) : '') + knopf('zahlungSichern','Speichern','pri',{ einmal:'' }) }; } }, f); }
function zRestHtml(){ const r = byId('rechnungen', F.rechnungId), alt = byId('zahlungen', F.id), b = parseNum(F.betragT) || 0, offen = r2(offenVon(r) + (alt?.betrag || 0)), rest = r2(offen - b), bank = F.weg === 'bank' ? 0 : r.weg === 'geteilt' ? Math.min(Math.max(0, rest), Math.max(0, r2(anteil(r, 'bank') - bankGezahlt(r)))) : 0, meins = r2(rest - bank);
  return (bank > 0.004 ? `<div class="note info small">Den Bankanteil von ${eur(bank)} rufst du über einen Auszahlungsauftrag ab.</div>` : '') + (meins > 0.004 ? `<div class="note info small">Danach bleiben ${eur(meins)}${bank ? ' von deinem Anteil' : ''} offen.<br>${haken('Rest als Skonto oder Kürzung abziehen','restWeg')}</div>` : rest < -.004 && r.art !== 'gutschrift' ? `<div class="note warn small">Das sind ${eur(-rest)} mehr, als offen ist.</div>` : ''); }
const zTeilHtml = () => { const v = r2(zahl0(F.betragT) - zahl0(F.eigenT)); return `<div class="small ${v < 0 ? '' : 'mut'}">${v < 0 ? 'Der Eigenkapital-Teil ist höher als die Zahlung.' : `${eur(v)} holst du dir von der Bank zurück.`}</div>`; };
LIVE.zrest = () => { const t = document.getElementById('zteil'); if(t) t.innerHTML = zTeilHtml(); document.getElementById('zrest').innerHTML = zRestHtml(); };
A.zahlungSichern = async () => {
  const alt = byId('zahlungen', F.id), r = byId('rechnungen', F.rechnungId), fest = alt && (inAuftragZ(alt) > 0 || alt.auftragId);
  const z = { ...(alt || { nr:naechsteNr('zahlungen','Z'), rechnungId:r.id }), dateien:F.dateien || [], keinBeleg:!!F.keinBeleg, notiz:F.notiz || '' };
  if(!fest){ z.betrag = zahl(F.betragT, 'gezahlt'); z.datum = F.datum; z.weg = F.weg; z.eigen = z.weg === 'vorgestreckt' ? zahl0(F.eigenT) : 0; if(z.eigen < 0 || (z.eigen && z.eigen > z.betrag)) throw new Error('Der Eigenkapital-Teil kann nicht höher sein als die Zahlung.'); if(z.eigen && z.eigen === z.betrag){ z.weg = 'ek'; z.eigen = 0; } if(!z.betrag) throw new Error('Bitte den gezahlten Betrag eingeben.'); if(!z.datum) throw new Error('Bitte das Zahldatum eingeben.'); if(!z.weg) throw new Error('Bitte wählen, wie bezahlt wurde.');
    if(inAuftragR(r) > 0 && r2(offenVon(r) + (alt?.betrag || 0) - z.betrag) < inAuftragR(r) - .004) throw new Error('Diese Rechnung steckt schon in einem Auszahlungsauftrag. Markiere den Auftrag als ausgezahlt, oder nimm sie dort heraus.'); }
  await save('zahlungen', z, alt ? 'Zahlung geändert' : 'Zahlung erfasst');
  if(!fest && F.restWeg && selbstOffen(r) > 0.004){ const ab = selbstOffen(r); r.abzug = r2((r.abzug || 0) + ab); if(r.weg === 'geteilt'){ const e = Math.min(ab, anteil(r, 'ek')); r.anteile = { ...r.anteile, ek:r2(anteil(r, 'ek') - e), vorgestreckt:r2(Math.max(0, anteil(r, 'vorgestreckt') - (ab - e))) }; } } await save('rechnungen', r); if(!fest) await rechnungNachZahlung(r);
  await eingangFertig(); await closeModal(true); toast(z.weg === 'vorgestreckt' && !alt ? 'Gespeichert. Der Betrag steht für den Auszahlungsauftrag bereit.' : 'Gespeichert'); rerender(); naechsterEingang();
};
A.zahlungWeg = async el => { if(!confirm('Zahlung löschen?')) return; await remove('zahlungen', el.dataset.id, 'Zahlung gelöscht'); await raeumeDateien(); await closeModal(true); rerender(); };

/* ---------- Auszahlungsaufträge ---------- */
VIEWS.auszahlung = () => { const K = kandidaten(), g = art => K.filter(k => k.art === art), st = s => sum(D.auftraege.filter(a => a.status === s), auftragSumme);
  const blk = (t, L) => L.length ? `<div><div class="row jb sec"><span>${t}</span><b>${eur(sum(L, p => p.betrag))}</b></div><div class="list">${L.map(p => { const r = byId('rechnungen', p.rechnungId); return `<div class="li" data-a="rechnung" data-id="${r.id}">${thumb(r.dateien?.[0])}<div class="main"><div class="t1">${esc(firmaName(r.firmaId))}</div><div class="t2">${r.rnr ? 'Nr. ' + esc(r.rnr) + ' · ' : ''}${dDE(r.datum)}${p.zahlungId ? ' · gezahlt ' + dDE(byId('zahlungen', p.zahlungId).datum) : ''}</div></div><div class="amt">${eur(p.betrag)}</div></div>`; }).join('')}</div></div>` : '';
  return `<div class="top"><h1>Auszahlung</h1><div class="acts">${K.length ? knopf('auftragNeu','Auszahlungsauftrag erstellen','pri') : ''}</div></div><div class="stack">
  <div class="g3"><div class="card"><div class="lbl">Noch abzurufen</div><div class="big">${eur(sum(K, p => p.betrag))}</div></div><div class="card"><div class="lbl">Bei der Bank eingereicht</div><div class="big">${eur(st('eingereicht'))}</div></div><div class="card"><div class="lbl">Ausgezahlt</div><div class="big">${eur(st('ausgezahlt'))}</div></div></div>
  ${blk('Schon bezahlt: Überweisen auf Referenzkonto', g('vorgestreckt'))}${blk('Bank zahlt direkt an die Firma', g('bank'))}
  ${!K.length ? leer('Gerade gibt es nichts abzurufen. Rechnungen erscheinen hier, sobald du bei ihnen „Bank zahlt direkt“ wählst oder eine Zahlung als „Aus EK vorgestreckt“ einträgst.') : ''}
  ${D.auftraege.length ? `<div><div class="sec">Aufträge</div><div class="list">${[...D.auftraege].sort(nachDatum).map(a => `<div class="li" data-a="auftrag" data-id="${a.id}"><div class="main"><div class="t1">${esc(a.nr)} vom ${dDE(a.datum)}</div><div class="t3">${tag(AZSTATUS[a.status])}<span class="xs mut">${a.positionen.length} Positionen</span></div></div><div class="amt">${eur(auftragSumme(a))}</div></div>`).join('')}</div></div>` : ''}</div>`; };
const posKey = p => p.art + (p.zahlungId || p.rechnungId);
A.auftragNeu = () => { const K = kandidaten(); if(!K.length) throw new Error('Es gibt gerade nichts abzurufen.'); auftragForm({ datum:today(), pos:K.map(p => ({ ...p, an:true, max:p.betrag, t:fmt(p.betrag) })) }); };
A.auftragEdit = el => { const a = byId('auftraege', el.dataset.id), K = kandidaten(a.id); auftragForm({ id:a.id, datum:a.datum, notiz:a.notiz, pos:K.map(k => { const p = a.positionen.find(p => posKey(p) === posKey(k)); return { ...k, max:k.betrag, an:!!p, t:fmt(p ? p.betrag : k.betrag) }; }) }); };
function posZeile(p){ const r = byId('rechnungen', p.rechnungId), z = byId('zahlungen', p.zahlungId); return { r, z, t:`${esc(firmaName(r?.firmaId))}`, s:`${r?.rnr ? 'Nr. ' + esc(r.rnr) + ' · ' : ''}${dDE(r?.datum)}${z ? ' · gezahlt ' + dDE(z.datum) : ''}` }; }
function auftragForm(f){ openModal({ render: () => ({ title: F.id ? 'Auftrag bearbeiten' : 'Auszahlungsauftrag', body:`<div class="stack"><div class="fields">${dat('Datum','datum')}${feld('Notiz','notiz')}</div>${['vorgestreckt','bank'].map(art => { const L = F.pos.map((p, i) => [p, i]).filter(x => x[0].art === art); return L.length ? `<div><div class="sec">${art === 'bank' ? 'Direkt an die Firma' : 'Schon bezahlt: ' + REF}</div><div class="list">${L.map(([p, i]) => { const x = posZeile(p); return `<div class="li" style="cursor:default"><input type="checkbox" aria-label="${x.t} aufnehmen" data-f="pos.${i}.an" data-live="asumme" ${p.an ? 'checked' : ''}><div class="main"><div class="t1">${x.t}</div><div class="t2 w">${x.s}</div></div><input style="width:120px;text-align:right" inputmode="decimal" aria-label="Betrag" data-f="pos.${i}.t" data-live="asumme" value="${esc(p.t)}"></div>`; }).join('')}</div></div>` : ''; }).join('')}<div class="card row jb"><b>Summe</b><span class="big" id="asumme">${eur(aSumme())}</span></div></div>`, foot: knopf('auftragSichern','Speichern','pri',{ einmal:'' }) }) }, f); }
const aSumme = () => sum(F.pos.filter(p => p.an), p => zahl0(p.t));
LIVE.asumme = () => { document.getElementById('asumme').textContent = eur(aSumme()); };
A.auftragSichern = async () => { const pos = F.pos.filter(p => p.an).map(p => { const b = zahl(p.t); if(b <= 0 || b > p.max + .004) throw new Error(`${firmaName(byId('rechnungen', p.rechnungId).firmaId)}: höchstens ${eur(p.max)} möglich.`); return { art:p.art, rechnungId:p.rechnungId, ...(p.zahlungId ? { zahlungId:p.zahlungId } : {}), betrag:b }; });
  if(!pos.length) throw new Error('Bitte mindestens eine Position auswählen.'); const alt = byId('auftraege', F.id); const a = await save('auftraege', { ...(alt || { nr:naechsteNr('auftraege','AZ'), status:'entwurf' }), datum:F.datum || today(), notiz:F.notiz || '', positionen:pos }, alt ? 'Auszahlungsauftrag geändert' : 'Auszahlungsauftrag erstellt');
  await closeModal(true); rerender(); if(!alt) zeigeAuftrag(a.id); };
A.auftrag = el => zeigeAuftrag(el.dataset.id);
function zeigeAuftrag(id){ openModal({ render: () => { const a = byId('auftraege', id); if(!a) return { title:'', body:'' };
  const U = ueberweisungen(a), fehlt = auftragFehlt(a), blk = g => `<div class="card"><div class="row jb"><div><b>${esc(g.name)}</b><div class="small">${g.iban ? `IBAN ${esc(ibanFmt(g.iban))}` : g.ref ? '<span class="mut">IBAN in den Einstellungen unter „Projekt“ eintragen</span>' : '<span style="color:var(--red)">IBAN fehlt</span>'}</div></div><div class="big" style="white-space:nowrap;flex:none;font-size:20px">${eur(g.betrag)}</div></div><div class="row wrap" style="margin:10px 0">${g.iban ? knopf('ibanKopie','IBAN kopieren','sm',{ iban:g.iban }) : g.ref ? knopf('projektEdit','IBAN eintragen','sm') : knopf('firmaEdit','IBAN eintragen','sm',{ id:g.firmaId })}</div><div class="list" style="border:1px solid var(--line)">${g.pos.map(({ p, r, f, z }) => `<div class="li" data-a="rechnung" data-id="${p.rechnungId}"><div class="main"><div class="t1">${g.ref ? esc(f?.name) : 'Rechnung ' + esc(r.rnr || r.nr)}</div><div class="t2 w">${g.ref ? 'Nr. ' + esc(r.rnr || r.nr) + ' · ' : ''}vom ${dDE(r.datum)}${z ? ' · bezahlt am ' + dDE(z.datum) : ''}</div><div class="t3">${tag(r.dateien?.length ? ['Rechnung ✓','t-ok'] : ['Rechnung fehlt','t-bad'])}${z ? tag(z.dateien?.length ? ['Nachweis ✓','t-ok'] : ['Nachweis fehlt','t-bad']) : ''}</div></div><div class="amt">${eur(p.betrag)}</div></div>`).join('')}</div></div>`;
  return { title:`Auszahlungsauftrag ${esc(a.nr)}`, body:`<div class="stack"><div class="card row jb wrap"><div><div class="lbl">vom ${dDE(a.datum)}</div><div class="big">${eur(auftragSumme(a))}</div></div>${tag(AZSTATUS[a.status])}</div>${fehlt.length ? `<div class="note warn small"><b>Für die Bank fehlt noch:</b><ul style="margin:4px 0 0;padding-left:18px">${fehlt.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${U.map(blk).join('')}${a.notiz ? `<p>${esc(a.notiz)}</p>` : ''}
    <div class="card"><h3>Unterlagen für die Bank</h3><p class="small mut" style="margin:4px 0 0">Die PDF enthält die Überweisungen je IBAN, alle Rechnungen und die Nachweise deiner Zahlungen.</p><div class="row wrap" style="margin-top:10px">${knopf('auftragPdf','PDF erstellen','pri',{ id })}${knopf('auftragMail', ic('mail',18) + 'E-Mail an Bank','',{ id })}</div></div>
    ${a.status === 'entwurf' ? `<div class="card stack"><h3>Eingereicht?</h3><div class="fields">${dat('Eingereicht am','am')}</div>${knopf('auftragEin','Als eingereicht markieren','pri',{ id })}</div>` : ''}
    ${a.status === 'eingereicht' ? `<div class="card stack"><h3>Geld ist da?</h3><p class="small mut" style="margin:0">Eingereicht am ${dDE(a.eingereichtAm)}. Beim Markieren werden direkte Zahlungen an Firmen automatisch gebucht und vorgestreckte Beträge als Kredit gezählt.</p><div class="fields">${dat('Ausgezahlt am','am')}</div>${knopf('auftragAus','Als ausgezahlt markieren','pri',{ id, einmal:'' })}</div>` : ''}
    ${a.status === 'ausgezahlt' ? `<p class="small mut">Ausgezahlt am ${dDE(a.ausgezahltAm)}.</p>` : ''}</div>`,
    foot: (a.status === 'entwurf' ? knopf('auftragWeg','Löschen','',{ id }) + knopf('auftragEdit','Bearbeiten','',{ id }) : knopf('auftragZur',a.status === 'ausgezahlt' ? 'Auszahlung zurücknehmen' : 'Zurück auf Entwurf','',{ id, einmal:'' })) }; } }, { am:today() }); }
A.ibanKopie = async el => { await navigator.clipboard.writeText(el.dataset.iban); toast('IBAN kopiert'); };
A.auftragEin = async el => { const a = byId('auftraege', el.dataset.id); a.status = 'eingereicht'; a.eingereichtAm = F.am || today(); await save('auftraege', a, 'Auszahlungsauftrag eingereicht'); drawModal(); };
A.auftragAus = async el => { const a = byId('auftraege', el.dataset.id), am = F.am || today();
  for(const p of a.positionen) if(p.art === 'bank' && p.betrag > offenVon(byId('rechnungen', p.rechnungId)) + .004) throw new Error(`Bei ${firmaName(byId('rechnungen', p.rechnungId).firmaId)} ist weniger offen als im Auftrag steht. Bitte die Zahlungen prüfen.`);
  for(const p of a.positionen) if(p.art === 'bank') await save('zahlungen', { nr:naechsteNr('zahlungen','Z'), rechnungId:p.rechnungId, datum:am, betrag:p.betrag, weg:'bank', auftragId:a.id, dateien:[] });
  a.status = 'ausgezahlt'; a.ausgezahltAm = am; await save('auftraege', a, 'Auszahlungsauftrag ausgezahlt'); toast('Ausgezahlt und gebucht'); drawModal(); };
A.auftragZur = async el => { const a = byId('auftraege', el.dataset.id); if(a.status === 'ausgezahlt'){ if(!confirm('Auszahlung zurücknehmen? Die automatisch gebuchten Bankzahlungen werden entfernt.')) return; for(const z of D.zahlungen.filter(z => z.auftragId === a.id)) await remove('zahlungen', z.id); a.status = 'eingereicht'; a.ausgezahltAm = ''; } else { a.status = 'entwurf'; a.eingereichtAm = ''; } await save('auftraege', a, 'Auszahlungsauftrag zurückgesetzt'); drawModal(); };
A.auftragWeg = async el => { if(!confirm('Auszahlungsauftrag löschen? Die Rechnungen bleiben erhalten.')) return; await remove('auftraege', el.dataset.id, 'Auszahlungsauftrag gelöscht'); await closeModal(true); rerender(); };

/* ---------- Angebote ---------- */
const angebotLi = (a, best) => `<div class="li" data-a="angebot" data-id="${a.id}">${thumb(a.dateien?.[0])}<div class="main"><div class="t1">${esc(firmaName(a.firmaId))}</div><div class="t2">${dDE(a.datum)}${a.beschreibung ? ' · ' + esc(a.beschreibung) : ''}</div><div class="t3">${tag(ASTATUS[a.status])}${best ? tag(['niedrigster Preis','t-info']) : ''}${a.status === 'beauftragt' ? tag([`${eur(abgerechnet(a))} abgerechnet`, abgerechnet(a) > a.betrag + .5 && !ueberAngebotOk(a) ? 't-bad' : 't-gray']) : ''}${byId('schaetzungen', a.schaetzungId) ? tag(['#' + byId('schaetzungen', a.schaetzungId).name, 't-gray']) : ''}</div></div><div class="amt">${eur(a.betrag)}</div></div>`;
VIEWS.angebote = () => { const gr = [...D.massnahmen, { id:'', name:'Ohne Maßnahme' }].map(m => [m, D.angebote.filter(a => (byId('massnahmen', a.massnahmeId)?.id || '') === m.id).sort((a, b) => a.betrag - b.betrag)]).filter(x => x[1].length);
  return `<div class="top"><h1>Angebote</h1><div class="acts">${knopf('angebotNeu','Von Hand')}${upBtn()}</div></div><div class="stack">${D.angebote.length ? `<div class="g2"><div class="card"><div class="lbl">Beauftragt</div><div class="big">${eur(sum(D.angebote.filter(a => a.status === 'beauftragt'), a => a.betrag))}</div></div><div class="card"><div class="lbl">Noch zu entscheiden</div><div class="big">${D.angebote.filter(a => a.status === 'offen').length}</div></div></div>${gr.map(([m, L]) => { const off = L.filter(a => a.status === 'offen'); return `<div><div class="sec">${esc(m.name)}</div><div class="list">${L.map(a => angebotLi(a, m.id && off.length > 1 && a === off[0])).join('')}</div></div>`; }).join('')}` : leer('Noch keine Angebote.', upBtn())}</div>`; };
A.angebotNeu = el => angebotForm({ datum:today(), status:'offen', firmaId:el.dataset.firma || '', massnahmeId:el.dataset.mass || '', dateien:[] });
function angebotForm(f){ openModal({ onClose: formZu, render: () => ({ title: F.id ? 'Angebot bearbeiten' : 'Angebot erfassen', body:`<div class="stack">${kiHinweis()}${dateienHtml('Angebot')}${firmaBlock()}<div class="card"><div class="fields">${geld('Angebotssumme, brutto','betragT',{ u:'zahlbetrag' })}${feld('Beschreibung','beschreibung')}${wahl('Maßnahme (iSFP)','massnahmeId',massOpts(),{ u:'massnahme_id' })}${D.schaetzungen.length ? wahl('Eigene Schätzung (Tag)','schaetzungId',schaetzOpts()) : ''}${feld('Angebotsnummer','anr',{ u:'nummer' })}${dat('Datum','datum')}${dat('Gültig bis','gueltigBis',{ u:'gueltig_bis' })}${wahl('Status','status',Object.entries(ASTATUS).map(([k, v]) => [k, v[0]]))}${F.status !== 'offen' ? dat(F.status === 'beauftragt' ? 'Beauftragt am' : 'Abgesagt am','entschiedenAm') : ''}${feld('Notiz','notiz',{ area:1 })}</div></div></div>`, foot: verwerfKnopf() + knopf('angebotSichern','Speichern','pri',{ einmal:'' }) }) }, f); }
A.angebotSichern = async () => { const betrag = zahl(F.betragT, 'Angebotssumme'); if(betrag <= 0) throw new Error('Bitte die Angebotssumme eingeben.'); await firmaSichern(); const alt = byId('angebote', F.id);
  await save('angebote', { ...(alt || { nr:naechsteNr('angebote','A') }), firmaId:F.firmaId, anr:F.anr || '', datum:F.datum || today(), gueltigBis:F.gueltigBis || '', betrag, beschreibung:F.beschreibung || '', massnahmeId:F.massnahmeId || '', schaetzungId:F.schaetzungId || '', status:F.status, entschiedenAm:F.status === 'offen' ? '' : F.entschiedenAm || today(), notiz:F.notiz || '', dateien:F.dateien || [] }, alt ? 'Angebot geändert' : 'Angebot erfasst');
  await eingangFertig(); await closeModal(true); toast('Gespeichert'); rerender(); naechsterEingang(); };
A.angebot = el => { const id = el.dataset.id; openModal({ render: () => { const a = byId('angebote', id); if(!a) return { title:'', body:'' }; const R = D.rechnungen.filter(r => r.angebotId === id), ab = abgerechnet(a), m = byId('massnahmen', a.massnahmeId), fs = D.foerderungen.filter(f => f.firmaId === a.firmaId), fWarn = fs.some(f => f.programm !== 'steuer' && f.teile.some(t => !t.beantragt)) || (!fs.length && m && m.kat !== 'sonst');
  return { title:'Angebot ' + esc(firmaName(a.firmaId)), body:`<div class="stack"><div class="card"><div class="row jb wrap"><div class="big">${eur(a.betrag)}</div>${tag(ASTATUS[a.status])}</div>${a.status === 'beauftragt' ? `<div class="bar" style="margin:10px 0"><i style="width:${Math.min(100, ab / a.betrag * 100)}%;${ab > a.betrag + .5 ? 'background:var(--red)' : ''}"></i></div><div class="small">${eur(ab)} abgerechnet, ${ab > a.betrag ? `<b style="color:var(--red)">${eur(ab - a.betrag)} über dem Angebot</b>${ueberAngebotOk(a) ? ' (von dir geprüft, ist in Ordnung)' : ` ${knopf('ueberOk','Ist in Ordnung','sm',{ id })}`}` : `noch ${eur(a.betrag - ab)}`}</div>` : ''}
   ${a.status === 'offen' ? `<div class="row" style="margin-top:12px">${knopf('angebotStatus','Beauftragt','pri',{ id, v:'beauftragt' })}${knopf('angebotStatus','Abgesagt','',{ id, v:'abgelehnt' })}</div>${fWarn ? `<div class="note warn small" style="margin-top:10px"><b>Förderung zuerst prüfen.</b> Für diese Firma ist noch kein Antrag bei BAFA oder KfW eingetragen. Der Vertrag muss schon bei der Unterschrift von der Förderzusage abhängig sein, nachträglich geht das nicht.</div>` : ''}` : ''}</div>
   <div class="card stack">${dateienHtml('Angebot', false, a.dateien)}${kv([['Nummer', esc(a.anr)], ['Datum', dDE(a.datum)], ['Gültig bis', dDE(a.gueltigBis)], ['Entschieden', dDE(a.entschiedenAm)], ['Beschreibung', esc(a.beschreibung)], ['Maßnahme', esc(m?.name)], ['Notiz', esc(a.notiz)]])}</div>${R.length ? `<div><div class="sec">Rechnungen dazu</div><div class="list">${R.map(rechnungLi).join('')}</div></div>` : ''}</div>`,
   foot: knopf('angebotWeg','Löschen','',{ id }) + knopf('mailNeu', ic('mail',18) + 'E-Mail','',{ firma:a.firmaId, angebot:id, typ:'angebot' }) + knopf('angebotEdit','Bearbeiten','',{ id }) }; } }); };
A.angebotStatus = async el => { const a = byId('angebote', el.dataset.id); a.status = el.dataset.v; a.entschiedenAm = today(); await save('angebote', a, 'Angebot ' + ASTATUS[a.status][0]); drawModal(); };
A.ueberOk = async el => { const a = byId('angebote', el.dataset.id), k = ['angebot', a.id, `${eur(r2(abgerechnet(a) - a.betrag))} über Angebot abgerechnet`].join('|'); SET.abgehakt = { ...(SET.abgehakt || {}), [k]:{ am:today(), sub:firmaName(a.firmaId) } }; await saveSettings(); drawModal(); };
A.angebotEdit = el => { const a = byId('angebote', el.dataset.id); angebotForm({ ...a, betragT:fmt(a.betrag), dateien:[...(a.dateien || [])] }); };
A.angebotWeg = async el => { if(!confirm('Angebot löschen?')) return; for(const r of D.rechnungen.filter(r => r.angebotId === el.dataset.id)){ r.angebotId = ''; await save('rechnungen', r); } await remove('angebote', el.dataset.id, 'Angebot gelöscht'); await raeumeDateien(); await closeModal(true); rerender(); };

/* ---------- Firmen ---------- */
VIEWS.firmen = () => `<div class="top"><h1>Firmen</h1><div class="acts">${knopf('firmaEdit','Firma anlegen')}</div></div><div class="stack">${D.firmen.length ? `<div class="list">${nameSort(D.firmen).map(f => { const z = firmaZahlen(f.id); return `<div class="li" data-a="firma" data-id="${f.id}"><div class="main"><div class="t1">${esc(f.name)}</div><div class="t2">${esc([f.gewerk, f.telefon].filter(Boolean).join(' · ')) || 'keine Kontaktdaten'}</div><div class="t2 w">${z.angebot ? `Angebote ${eur(z.angebot)} · ` : ''}abgerechnet ${eur(z.berechnet)}</div>${z.offen > .004 ? `<div class="t3">${tag([eur(z.offen) + ' offen','t-warn'])}</div>` : ''}</div><div class="amt">${eur(z.gesamt)}<div class="xs mut" style="font-weight:400">bezahlt</div></div></div>`; }).join('')}</div><div class="sec">Summen</div>${firmenTabelle()}` : leer('Firmen werden automatisch angelegt, wenn du eine Rechnung oder ein Angebot hochlädst.', upBtn())}</div>`;
A.firma = el => { const id = el.dataset.id; openModal({ render: () => { const f = byId('firmen', id); if(!f) return { title:'', body:'' }; const z = firmaZahlen(id), as = D.angebote.filter(a => a.firmaId === id).sort(nachDatum), web = f.website ? (/^https?:\/\//i.test(f.website) ? f.website : 'https://' + f.website) : '';
  return { title:esc(f.name), body:`<div class="stack"><div class="card"><div class="row" style="align-items:flex-start"><div class="f1"><div class="lbl">Angebote gesamt</div><div class="big" style="font-size:20px">${eur(z.angebot)}</div>${z.angebot - z.auftrag > .004 ? `<div class="xs mut">davon beauftragt ${eur(z.auftrag)}</div>` : ''}</div><div class="f1"><div class="lbl">Abgerechnet gesamt</div><div class="big" style="font-size:20px">${eur(z.berechnet)}</div></div></div>${z.auftrag ? `<div class="bar" style="margin:10px 0 6px"><i style="width:${Math.min(100, Math.max(0, z.berechnet / z.auftrag * 100))}%;background:${WEGE.bank.f}"></i></div><div class="small">${z.berechnet > z.auftrag + .004 ? `<b>${eur(z.berechnet - z.auftrag)}</b> mehr abgerechnet als beauftragt` : `Noch <b>${eur(z.auftrag - z.berechnet)}</b> bis zur beauftragten Summe`}</div>` : ''}</div>
   <div class="card"><div class="lbl">Insgesamt bezahlt</div><div class="big" style="margin-bottom:10px">${eur(z.gesamt)}</div>${splitBar(z)}<div class="small" style="margin-top:10px">Noch offen <b>${eur(z.offen)}</b></div></div>
   <div class="card stack">${kv([['Gewerk', esc(f.gewerk)], ['Ansprechpartner', esc(f.ansprech)], ['E-Mail', f.email && `<a href="mailto:${encodeURIComponent(f.email)}">${esc(f.email)}</a>`], ['Telefon', f.telefon && `<a href="tel:${esc(f.telefon.replace(/[^\d+]/g, ''))}">${esc(f.telefon)}</a>`], ['Adresse', esc([f.strasse, [f.plz, f.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '))], ['Website', web && `<a href="${esc(web)}" target="_blank" rel="noopener">${esc(f.website)}</a>`], ['IBAN', esc(f.iban)], ['Steuernr. / USt-ID', esc(f.steuernr)], ['Notiz', esc(f.notiz)]]) || ''}<div class="row wrap">${knopf('mailNeu', ic('mail',18) + 'E-Mail schreiben','pri',{ firma:id, typ:'termin' })}${knopf('punktNeu','Punkt merken','',{ firma:id })}</div></div>
   <div><div class="row jb sec"><span>Förderung</span>${knopf('foerderNeu','Zuordnen','sm',{ firma:id })}</div>${(L => L.length ? `<div class="list">${L.map(x => foerderLi(x, foerderplan())).join('')}</div>` : '<p class="small mut" style="margin:0">Noch kein Förderprogramm zugeordnet.</p>')(D.foerderungen.filter(x => x.firmaId === id))}</div>
   ${z.rs.length ? `<div><div class="sec">Rechnungen</div><div class="list">${z.rs.sort(nachDatum).map(rechnungLi).join('')}</div></div>` : ''}${as.length ? `<div><div class="sec">Angebote</div><div class="list">${as.map(a => angebotLi(a)).join('')}</div></div>` : ''}</div>`, foot: knopf('firmaWeg','Löschen','',{ id }) + knopf('firmaEdit','Bearbeiten','',{ id }) }; } }); };
A.firmaEdit = el => openModal({ onClose:formZu, render: () => ({ title: F.id ? 'Firma bearbeiten' : 'Firma anlegen', body:`<div class="card"><div class="fields">${feld('Firmenname','name')}${feld('Gewerk','gewerk')}${feld('Ansprechpartner','ansprech')}${feld('E-Mail','email',{ type:'email' })}${feld('Telefon','telefon',{ type:'tel' })}${feld('Straße','strasse')}${feld('PLZ','plz')}${feld('Ort','ort')}${feld('Website','website')}${feld('IBAN','iban')}${feld('Steuernr. / USt-ID','steuernr')}${feld('Notiz','notiz',{ area:1 })}</div></div>`, foot: knopf('firmaSichernBtn','Speichern','pri',{ einmal:'' }) }) }, { ...(byId('firmen', el.dataset.id) || {}) });
A.firmaSichernBtn = async () => { if(!F.name?.trim()) throw new Error('Bitte den Firmennamen eingeben.'); await save('firmen', { ...F, name:F.name.trim() }, 'Firma gespeichert'); await closeModal(true); rerender(); };
A.firmaWeg = async el => { const id = el.dataset.id; if(['rechnungen','angebote','foerderungen','punkte','ereignisse'].some(c => D[c].some(o => o.firmaId === id))) throw new Error('Zu dieser Firma gibt es noch Einträge. Sie kann deshalb nicht gelöscht werden.'); if(!confirm('Firma löschen?')) return; await remove('firmen', id, 'Firma gelöscht'); await closeModal(true); rerender(); };

/* ---------- Offene Punkte ---------- */
function punktLi(p){ const c = { bad:'var(--red)', warn:'#D98A2B', info:'#8A939E' }[p.lvl]; return `<div class="li" data-a="${p.a}" ${p.id ? `data-id="${p.id}"` : ''}>${p.eigen ? `<button class="btn sm" data-a="punktFertig" data-id="${p.id}" aria-label="Erledigt: ${esc(p.titel)}" style="width:44px;height:44px;padding:0">✓</button>` : p.hakbar ? `<button class="btn sm" data-a="punktOk" data-key="${esc(punktKey(p))}" data-sub="${esc(p.sub)}" aria-label="Ist in Ordnung: ${esc(p.titel)}" style="width:44px;height:44px;padding:0">✓</button>` : `<span class="dot" style="--c:${c}"></span>`}<div class="main"><div class="t1 w">${esc(p.titel)}</div><div class="t2 w">${esc(p.sub)}</div></div>${p.mail ? `<button class="btn sm" data-a="mailNeu" data-firma="${p.mail.firmaId}" data-typ="${p.mail.typ}" data-rechnung="${p.mail.rechnungId || ''}" data-angebot="${p.mail.angebotId || ''}" data-punkt="${esc(p.mail.punkt || '')}" aria-label="E-Mail schreiben">${ic('mail',18)}</button>` : ''}</div>`; }
VIEWS.punkte = () => { const P = offenePunkte(), g = [['Dringend','bad'],['Zu tun','warn'],['Nebenbei','info']], fertig = [...D.punkte.filter(p => p.erledigtAm).map(p => ({ am:p.erledigtAm, titel:p.titel, id:p.id })), ...Object.entries(SET.abgehakt || {}).map(([key, x]) => ({ am:x.am, titel:key.split('|').slice(2).join('|'), sub:x.sub, key }))].sort((a, b) => b.am.localeCompare(a.am));
  return `<div class="top"><h1>Offene Punkte</h1><div class="acts">${knopf('punktNeu','Punkt hinzufügen','pri')}</div></div><div class="stack">${P.length ? g.map(([t, l]) => { const L = P.filter(p => p.lvl === l); return L.length ? `<div><div class="sec">${t} (${L.length})</div><div class="list">${L.map(punktLi).join('')}</div></div>` : ''; }).join('') : leer('Nichts offen.')}${fertig.length ? `<details><summary class="sec">Erledigt (${fertig.length})</summary><div class="list">${fertig.map(p => `<div class="li" ${p.id ? `data-a="punkt" data-id="${p.id}"` : 'style="cursor:default"'}><div class="main"><div class="t1 w">${esc(p.titel)}</div><div class="t2 w">${p.sub ? esc(p.sub) + ' · ' : ''}erledigt ${dDE(p.am)}</div></div>${p.key ? knopf('punktDoch','Wieder öffnen','sm',{ key:p.key }) : ''}</div>`).join('')}</div></details>` : ''}</div>`; };
const punktForm = f => openModal({ render: () => ({ title: F.id ? 'Offener Punkt' : 'Punkt hinzufügen', body:`<div class="card"><div class="fields">${feld('Was ist zu tun?','titel')}${dat('Bis wann','faellig')}${wahl('Firma','firmaId',[['','– keine –'], ...firmaOpts().slice(1)])}${wahl('Maßnahme','massnahmeId',massOpts())}${feld('Notiz','notiz',{ area:1 })}</div></div>`, foot: (F.id ? knopf('punktWeg','Löschen','',{ id:F.id }) + (F.erledigtAm ? knopf('punktAuf','Wieder öffnen','',{ id:F.id }) : knopf('punktFertig','Erledigt','ok',{ id:F.id, zu:'1' })) : '') + knopf('punktSichern','Speichern','pri',{ einmal:'' }) }) }, f);
A.punktNeu = el => punktForm({ firmaId:el.dataset.firma || '' });
A.punkt = el => punktForm({ ...byId('punkte', el.dataset.id) });
A.punktSichern = async () => { if(!F.titel?.trim()) throw new Error('Bitte eintragen, was zu tun ist.'); await save('punkte', { ...F }, 'Offener Punkt gespeichert'); await closeModal(true); rerender(); };
A.punktFertig = async el => { const p = byId('punkte', el.dataset.id); p.erledigtAm = today(); await save('punkte', p, 'Punkt erledigt'); if(el.dataset.zu) await closeModal(true); toast('Erledigt'); rerender(); };
A.punktOk = async el => { const k = el.dataset.key; SET.abgehakt = { ...(SET.abgehakt || {}), [k]:{ am:today(), sub:el.dataset.sub } }; await saveSettings(); await logIt('Hinweis abgehakt','settings','main'); toast('Erledigt'); rerender(); };
A.punktDoch = async el => { const { [el.dataset.key]:_, ...rest } = SET.abgehakt || {}; SET.abgehakt = rest; await saveSettings(); toast('Wieder offen'); rerender(); };
A.punktAuf = async el => { const p = byId('punkte', el.dataset.id); p.erledigtAm = ''; await save('punkte', p); await closeModal(true); rerender(); };
A.punktWeg = async el => { if(!confirm('Punkt löschen?')) return; await remove('punkte', el.dataset.id, 'Punkt gelöscht'); await closeModal(true); rerender(); };

/* ---------- Zeitstrahl ---------- */
VIEWS.zeitstrahl = () => { const E = zeitstrahl().filter(e => (!S.ztyp || e.typ === S.ztyp) && (!S.zfirma || e.firmaId === S.zfirma)); let mon = '', h = '', heute = E.every(e => e.datum <= today());
  for(const e of E){ if(!heute && e.datum <= today()){ if(h) h += '</ul>'; h += '<ul class="tl"><li class="heute" style="list-style:none;--c:transparent">Heute</li></ul>'; heute = true; mon = ''; h += ''; }
    const m = new Date(e.datum + 'T12:00:00').toLocaleDateString('de-DE', { month:'long', year:'numeric' }); if(m !== mon){ if(h && !h.endsWith('</ul>')) h += '</ul>'; h += `<div class="sec">${m}</div><ul class="tl">`; mon = m; }
    h += `<li data-a="${e.a}" data-id="${e.id}" style="--c:${ZTYP[e.typ][1]}"><div class="d">${dDE(e.datum)}</div><div class="t">${esc(e.t)}</div><div class="small mut">${esc(e.sub)}</div>${e.dateien?.length ? `<div class="files" style="margin-top:6px">${e.dateien.map(thumb).join('')}</div>` : ''}</li>`; }
  if(h && !h.endsWith('</ul>')) h += '</ul>';
  return `<div class="top"><h1>Zeitstrahl</h1><div class="acts">${knopf('ereignisNeu','Ereignis eintragen','pri')}</div></div><div class="stack"><div class="chips"><button class="chip ${!S.ztyp?'on':''}" data-a="filter" data-k="ztyp" data-v="">Alles</button>${Object.entries(ZTYP).map(([k, v]) => `<button class="chip ${S.ztyp===k?'on':''}" data-a="filter" data-k="ztyp" data-v="${k}"><span class="dot" style="--c:${v[1]}"></span>${v[0]}</button>`).join('')}</div>${D.firmen.length ? `<select aria-label="Firma" data-a="filterSel" data-k="zfirma">${opt('','Alle Firmen',S.zfirma)}${nameSort(D.firmen).map(f => opt(f.id, f.name, S.zfirma)).join('')}</select>` : ''}${h || leer('Noch keine Ereignisse. Angebote, Rechnungen und Zahlungen erscheinen hier automatisch.')}</div>`; };
const ereignisForm = f => openModal({ render: () => ({ title: F.id ? 'Ereignis' : 'Ereignis eintragen', body:`<div class="card stack"><div class="fields">${feld('Was ist passiert?','titel',{ ph:'z. B. Dach fertig gedeckt' })}${dat('Datum','datum')}${wahl('Art','typ',[['bau','Baufortschritt'],['sonst','Sonstiges']])}${wahl('Firma','firmaId',[['','– keine –'], ...firmaOpts().slice(1)])}${feld('Notiz','notiz',{ area:1 })}</div>${dateienHtml('Fotos')}</div>`, foot: (F.id ? knopf('ereignisWeg','Löschen','',{ id:F.id }) : '') + knopf('ereignisSichern','Speichern','pri',{ einmal:'' }) }) }, f);
A.ereignisNeu = () => ereignisForm({ datum:today(), typ:'bau', dateien:[] });
A.ereignis = el => { const e = byId('ereignisse', el.dataset.id); ereignisForm({ ...e, dateien:[...(e.dateien || [])] }); };
A.ereignisSichern = async () => { if(!F.titel?.trim() || !F.datum) throw new Error('Bitte Titel und Datum eingeben.'); await save('ereignisse', { ...F }, 'Ereignis gespeichert'); await closeModal(true); rerender(); };
A.ereignisWeg = async el => { if(!confirm('Ereignis löschen?')) return; await remove('ereignisse', el.dataset.id, 'Ereignis gelöscht'); await raeumeDateien(); await closeModal(true); rerender(); };

/* ---------- iSFP ---------- */
VIEWS.isfp = () => { const i = SET.isfp || {}, Ms = D.massnahmen, Z = new Map(Ms.map(m => [m.id, massnahmeZahlen(m)]));
  const pakete = [...new Set(Ms.map(m => m.paket || 0))].sort((a, b) => (a || 99) - (b || 99));
  return `<div class="top"><h1>Sanierungsfahrplan</h1><div class="acts">${knopf('massNeu','Maßnahme')}${knopf('isfpUp','iSFP hochladen',Ms.length ? '' : 'pri')}</div></div><div class="stack">
  ${i.datum || i.dateien?.length ? `<div class="card stack">${kv([['Erstellt', dDE(i.datum)], ['Berater', esc(i.berater)], ['Nummer', esc(i.nummer)], ['Effizienzklasse', esc([i.klasseIst, i.klasseZiel].filter(Boolean).join(' → '))]])}${i.dateien?.length ? dateienHtml('Dokument', false, i.dateien) : ''}${knopf('isfpEdit','Angaben bearbeiten','sm')}</div>` : ''}
  ${Ms.length ? `<div class="g3"><div class="card"><div class="lbl">Kosten laut iSFP</div><div class="big">${eur(sum(Ms, m => m.kosten))}</div></div><div class="card"><div class="lbl">Beauftragt</div><div class="big">${eur(sum(Ms, m => Z.get(m.id).auftrag))}</div></div><div class="card"><div class="lbl">Bezahlt</div><div class="big">${eur(sum(Ms, m => Z.get(m.id).bezahlt))}</div></div></div>
  ${pakete.map(p => `<div><div class="sec">${p ? 'Maßnahmenpaket ' + p : 'Ohne Paket'}</div><div class="list">${Ms.filter(m => (m.paket || 0) === p).map(m => { const z = Z.get(m.id), ist = Math.max(z.auftrag, z.berechnet); return `<div class="li" data-a="massnahme" data-id="${m.id}"><div class="main"><div class="t1 w">${esc(m.name)}</div><div class="bar" style="margin:6px 0"><i style="width:${m.kosten ? Math.min(100, ist / m.kosten * 100) : 0}%;background:${m.kosten && ist > m.kosten ? 'var(--red)' : WEGE.bank.f}"></i></div><div class="t2 w">${m.kosten ? 'iSFP ' + eur(m.kosten) + ' · ' : ''}beauftragt ${eur(z.auftrag)} · bezahlt ${eur(z.bezahlt)}</div><div class="t3">${tag([MSTATUS[m.status || 'geplant'], m.status === 'fertig' ? 't-ok' : m.status === 'laufend' ? 't-info' : 't-gray'])}${m.kosten && ist > m.kosten ? tag([eur(ist - m.kosten) + ' über iSFP','t-bad']) : ''}</div></div></div>`; }).join('')}</div></div>`).join('')}
  <a class="btn" href="#foerderung">Förderung berechnen</a>` : leer('Lade deinen Sanierungsfahrplan als PDF hoch. Die App liest die Maßnahmenpakete mit Kosten aus, und du ordnest ihnen Angebote und Rechnungen zu.', knopf('isfpUp','iSFP hochladen','pri'))}</div>`; };
A.isfpUp = async () => { const fs = await pickFiles(AKZEPT, true), dateien = await speichereDateien(fs); if(!dateien.length) return; SET.isfp = { ...(SET.isfp || {}), dateien }; await saveSettings(); await logIt('iSFP hochgeladen','settings','main'); await raeumeDateien(); rerender();
  if(!kiKey()) return meldung('Dokument gespeichert. Zum automatischen Auslesen bitte erst die KI-Erkennung einrichten, oder die Maßnahmen von Hand anlegen.');
  const m = { render: () => ({ title:'Sanierungsfahrplan', body: F.fehler ? `<div class="note warn">${esc(F.fehler)} Das Dokument ist gespeichert, du kannst die Maßnahmen von Hand anlegen.</div>` : F.x ? `<div class="stack">${F.x.hinweis ? `<div class="note warn small">${esc(F.x.hinweis)}</div>` : ''}<div class="note info small">Bitte mit dem Dokument vergleichen. Maßnahmen und Beträge kannst du danach noch ändern.</div><div class="list">${F.x.massnahmen.map((q, i) => `<label class="li"><input type="checkbox" data-f="an.${i}" ${F.an[i] ? 'checked' : ''}><div class="main"><div class="t1 w">${esc(q.name)}</div><div class="t2 w">Paket ${q.paket || '–'} · ${esc(q.beschreibung)}</div></div><div class="amt">${eur(q.kosten)}</div></label>`).join('') || '<div class="empty">Keine Maßnahmen gefunden.</div>'}</div></div>` : '<div class="card row"><span class="spin"></span>Der Sanierungsfahrplan wird gelesen. Das kann ein bis zwei Minuten dauern.</div>', foot: F.x?.massnahmen.length ? knopf('isfpNimm','Übernehmen','pri',{ einmal:'' }) : '' }) }, f = {};
  openModal(m, f); try { const x = await kiIsfp(dateien); f.x = x; f.an = Object.fromEntries(x.massnahmen.map((q, i) => [i, !D.massnahmen.some(m => normName(m.name) === normName(q.name))])); } catch(e){ f.fehler = e.message; } if(M === m) drawModal(); };
A.isfpNimm = async () => { const x = F.x; SET.isfp = { ...SET.isfp, datum:parseDate(x.datum), berater:x.berater, nummer:x.nummer, klasseIst:x.klasse_ist, klasseZiel:x.klasse_ziel }; await saveSettings(); for(const [i, q] of x.massnahmen.entries()) if(F.an[i]) await save('massnahmen', { name:q.name, beschreibung:q.beschreibung, paket:Math.round(q.paket) || 0, kat:q.kategorie, kosten:r2(q.kosten), sowieso:r2(q.sowieso), foerderPlan:r2(q.foerderung), imIsfp:true, status:'geplant' }, 'Maßnahme aus iSFP'); await closeModal(true); toast('Übernommen'); rerender(); };
A.isfpEdit = () => openModal({ render: () => ({ title:'Angaben zum iSFP', body:`<div class="card"><div class="fields">${dat('Erstellt am','datum')}${feld('Energieberater','berater')}${feld('Nummer','nummer')}${feld('Effizienzklasse heute','klasseIst')}${feld('Effizienzklasse Ziel','klasseZiel')}</div></div>`, foot: knopf('isfpSichern','Speichern','pri') }) }, { ...(SET.isfp || {}) });
A.isfpSichern = async () => { SET.isfp = { ...F }; await saveSettings(); await closeModal(true); rerender(); };
const massForm = f => openModal({ onClose:formZu, render: () => ({ title: F.id ? 'Maßnahme bearbeiten' : 'Maßnahme anlegen', body:`<div class="stack"><div class="card stack"><div class="fields">${feld('Name','name',{ ph:'z. B. Dachdämmung' })}${wahl('Bereich','kat',Object.entries(MKAT))}${feld('Maßnahmenpaket Nr.','paket',{ mode:'numeric' })}${wahl('Status','status',Object.entries(MSTATUS))}${geld('Kosten laut iSFP','kostenT')}${geld('davon Sowieso-Kosten','sowiesoT')}${geld('Förderung laut iSFP','planT')}${feld('Beschreibung','beschreibung',{ area:1 })}</div>${haken('Steht im iSFP','imIsfp')}</div></div>`, foot: knopf('massSichern','Speichern','pri',{ einmal:'' }) }) }, f);
A.massNeu = () => massForm({ kat:'huelle', status:'geplant', imIsfp:true });
A.massEdit = el => { const m = byId('massnahmen', el.dataset.id); massForm({ ...m, kostenT:gs(m.kosten), sowiesoT:gs(m.sowieso), planT:gs(m.foerderPlan) }); };
A.massSichern = async () => { if(!F.name?.trim()) throw new Error('Bitte einen Namen eingeben.'); const { kostenT, sowiesoT, planT, ...o } = F; await save('massnahmen', { ...o, name:o.name.trim(), paket:parseInt(o.paket) || 0, kosten:zahl0(kostenT), sowieso:zahl0(sowiesoT), foerderPlan:zahl0(planT) }, 'Maßnahme gespeichert'); await closeModal(true); rerender(); };
A.massnahme = el => { const id = el.dataset.id; openModal({ render: () => { const m = byId('massnahmen', id); if(!m) return { title:'', body:'' }; const z = massnahmeZahlen(m);
  return { title:esc(m.name), body:`<div class="stack"><div class="card">${kv([['Bereich', MKAT[m.kat]], ['Laut iSFP', m.kosten ? eur(m.kosten) : ''], ['Sowieso-Kosten', m.sowieso ? eur(m.sowieso) : ''], ['Förderung laut iSFP', m.foerderPlan ? eur(m.foerderPlan) : ''], ['Beauftragt', eur(z.auftrag)], ['Berechnet', eur(z.berechnet)], ['Bezahlt', eur(z.bezahlt)], ['Beschreibung', esc(m.beschreibung)]])}</div>
  ${z.as.length ? `<div><div class="sec">Angebote</div><div class="list">${z.as.map(a => angebotLi(a)).join('')}</div></div>` : ''}${z.rs.length ? `<div><div class="sec">Rechnungen</div><div class="list">${z.rs.sort(nachDatum).map(rechnungLi).join('')}</div></div>` : ''}</div>`, foot: knopf('massWeg','Löschen','',{ id }) + knopf('massEdit','Bearbeiten','',{ id }) }; } }); };
A.massWeg = async el => { const id = el.dataset.id; if(!confirm('Maßnahme löschen? Zugeordnete Rechnungen und Angebote bleiben erhalten.')) return; for(const c of ['rechnungen','angebote','punkte']) for(const o of D[c]) if(o.massnahmeId === id){ o.massnahmeId = ''; await save(c, o); } await remove('massnahmen', id, 'Maßnahme gelöscht'); await closeModal(true); rerender(); };

/* ---------- E-Mails ---------- */
const MTYP = { angebot:'Angebot nachfassen', rechnung:'Rechnung anfordern', termin:'Termin erfragen', mangel:'Mangel melden', nachweis:'Förder-Unterlagen anfordern', zahlung:'Zahlung ankündigen', frei:'Anderes Anliegen' };
const TON = { freundlich:'Freundlich', bestimmt:'Bestimmt', letzte:'Letzte Erinnerung' };
function mailText(){
  const f = byId('firmen', F.firmaId) || {}, r = byId('rechnungen', F.rechnungId), a = byId('angebote', F.angebotId), bv = SET.adresse ? `, Bauvorhaben ${SET.adresse}` : '', frist = F.frist ? dDE(F.frist) : '', t = F.ton, erinn = t === 'letzte' ? 'Letzte Erinnerung: ' : t === 'bestimmt' ? 'Erinnerung: ' : '';
  const anrede = f.ansprech ? `Guten Tag ${f.ansprech},` : 'Guten Tag,', bis = frist ? ` bis zum ${frist}` : '';
  const rB = r ? `Rechnung${r.rnr ? ' Nr. ' + r.rnr : ''} vom ${dDE(r.datum)}` : '', aB = a ? `Ihr Angebot${a.anr ? ' Nr. ' + a.anr : ''} vom ${dDE(a.datum)}${a.beschreibung ? ' (' + a.beschreibung + ')' : ''}` : '';
  const X = {
    angebot: a ? ['Rückfrage zu Ihrem Angebot' + (a.anr ? ' Nr. ' + a.anr : ''), `vielen Dank für ${aB}. ${a.gueltigBis ? `Es ist bis zum ${dDE(a.gueltigBis)} gültig. ` : ''}Bevor wir uns entscheiden, haben wir noch folgende Fragen:\n\n- \n\nKönnen Sie uns dazu${bis} kurz Bescheid geben?`] : ['Nachfrage zum Angebot', `wir warten noch auf Ihr Angebot für unsere Sanierung. Können Sie uns${bis || ' kurz'} sagen, wann wir damit rechnen dürfen? Wir brauchen es für unsere weitere Planung.`],
    rechnung: r ? ['Beleg zur ' + rB, `zur ${rB} über ${eur(r.betrag)} fehlt uns noch der Beleg. Bitte schicken Sie ihn uns${bis} als PDF per E-Mail. Wir brauchen ihn für die Abrechnung mit unserer Bank.`] : ['Bitte um Rechnung', `für Ihre bisherigen Arbeiten fehlt uns noch die Rechnung. Bitte schicken Sie sie uns${bis} als PDF per E-Mail. Wir brauchen sie für die Auszahlung durch unsere Bank.`],
    termin: ['Terminabstimmung', `wir möchten die nächsten Schritte auf der Baustelle planen. Wann können Sie mit den Arbeiten beginnen bzw. weitermachen? Bitte nennen Sie uns${bis || ' zeitnah'} einen Termin, damit wir die anderen Gewerke abstimmen können.`],
    mangel: ['Mangel an Ihren Arbeiten', `bei Ihren Arbeiten ist uns folgender Mangel aufgefallen:\n\n- \n\nBitte beheben Sie ihn${bis} und nennen Sie uns vorab einen Termin. Fotos schicken wir Ihnen gern mit.`],
    nachweis: ['Unterlagen für unseren Förderantrag', `für den Nachweis unserer Förderung brauchen wir von Ihnen noch:\n\n- Fachunternehmererklärung\n- Rechnung mit ausgewiesenen förderfähigen Kosten\n- technische Nachweise zu den verbauten Produkten\n\nBitte schicken Sie uns die Unterlagen${bis}, damit wir unsere Frist einhalten.`],
    zahlung: r ? ['Zahlung Ihrer ' + rB, `kurze Info zu Ihrer ${rB} über ${eur(zahlbetrag(r))}: ${r.weg === 'geteilt' && anteil(r, 'bank') ? `Einen Teil von ${eur(r2(anteil(r, 'ek') + anteil(r, 'vorgestreckt')))} überweisen wir selbst, ${eur(anteil(r, 'bank'))} überweist unsere finanzierende Bank direkt. Die Bearbeitung dort kann einige Tage dauern.` : r.weg === 'bank' ? 'Die Zahlung läuft direkt über unsere finanzierende Bank. Den Auszahlungsauftrag stellen wir bzw. haben wir gestellt, die Bearbeitung kann einige Tage dauern.' : 'Wir überweisen den Betrag in den nächsten Tagen.'} Bitte melden Sie sich, falls Sie dazu Fragen haben.`] : ['Info zur Zahlung', `kurze Info zu Ihrer Rechnung: Die Zahlung läuft über unsere finanzierende Bank, die Bearbeitung kann einige Tage dauern. Bitte melden Sie sich, falls Sie dazu Fragen haben.`],
    frei: [F.punkt || 'Rückfrage', `wir haben noch einen offenen Punkt mit Ihnen: ${F.punkt || ''}\n\nKönnen Sie uns dazu${bis} Bescheid geben?`]
  }[F.typ];
  const vor = F.typ === 'zahlung' ? '' : t === 'bestimmt' ? 'wir hatten uns in dieser Sache schon gemeldet und noch keine Antwort erhalten.\n\n' : t === 'letzte' ? 'trotz mehrfacher Nachfrage haben wir von Ihnen noch keine Antwort erhalten. Das ist unsere letzte Erinnerung.\n\n' : '';
  const gross = s => s.charAt(0).toUpperCase() + s.slice(1);
  F.betreff = (F.typ === 'zahlung' ? '' : erinn) + X[0] + bv; F.text = `${anrede}\n\n${vor ? vor + gross(X[1]) : X[1]}\n\nViele Grüße\n${SET.absender || ''}`;
}
A.mailNeu = el => { const d = el.dataset; F_mail({ firmaId:d.firma || '', typ:d.typ || 'frei', rechnungId:d.rechnung || '', angebotId:d.angebot || '', punkt:d.punkt || '', ton:'freundlich', frist:plusTage(today(), 10) }); };
function F_mail(f){ openModal({ render: () => { if(F.text === undefined) mailText(); const fi = byId('firmen', F.firmaId);
  return { title:'E-Mail vorbereiten', body:`<div class="stack"><div class="card"><div class="fields">${wahl('Firma','firmaId',firmaOpts(),{ a:'mailFirma' })}${wahl('Anliegen','typ',Object.entries(MTYP),{ a:'mailNeuText' })}${['rechnung','zahlung'].includes(F.typ) ? wahl('Rechnung','rechnungId',[['','– allgemein –'], ...D.rechnungen.filter(r => r.firmaId === F.firmaId).map(r => [r.id, `${r.rnr || r.nr} · ${eur(r.betrag)}`])],{ a:'mailNeuText' }) : ''}${F.typ === 'angebot' ? wahl('Angebot','angebotId',[['','– fehlt noch –'], ...D.angebote.filter(a => a.firmaId === F.firmaId).map(a => [a.id, `${a.anr || a.nr} · ${eur(a.betrag)}`])],{ a:'mailNeuText' }) : ''}${F.typ !== 'zahlung' ? wahl('Ton','ton',Object.entries(TON),{ a:'mailNeuText' }) + `<label class="field"><span>Antwort bis</span><input type="date" data-f="frist" data-a="mailNeuText" value="${esc(F.frist)}"></label>` : ''}</div></div>
  <div class="card stack">${F.firmaId && !fi?.email ? `<div class="note warn small">Für diese Firma ist keine E-Mail-Adresse gespeichert.</div>` : ''}${feld('An','an')}${feld('Betreff','betreff')}${feld('Text','text',{ area:1, cls:'mailb' })}${kiKey() ? `<div class="row wrap">${feld('Wunsch an die KI (optional)','wunsch',{ ph:'z. B. kürzer, Hinweis auf Wintereinbruch' })}${knopf('mailKi', F.laedt ? '<span class="spin"></span>' : 'Mit KI verbessern','',{ einmal:'' })}</div>` : ''}</div></div>`,
  foot: knopf('mailKopie','Kopieren') + knopf('mailAuf','In Mail-App öffnen','pri') }; } }, { ...f, an: f.an ?? byId('firmen', f.firmaId)?.email ?? '' }); }
A.mailFirma = () => { F.an = byId('firmen', F.firmaId)?.email || ''; F.rechnungId = ''; F.angebotId = ''; mailText(); drawModal(); };
A.mailNeuText = () => { mailText(); drawModal(); };
A.mailKi = async () => { const f = F; f.laedt = true; drawModal(); try { const x = await kiMail(f.betreff, f.text, f.wunsch); f.betreff = x.betreff; f.text = x.text; } finally { f.laedt = false; if(F === f) drawModal(); } };
A.mailKopie = async () => { await navigator.clipboard.writeText(`${F.betreff}\n\n${F.text}`); toast('Kopiert'); };
A.mailAuf = async () => { const f = F; location.href = `mailto:${encodeURIComponent(f.an || '').replace(/%40/g,'@')}?subject=${encodeURIComponent(f.betreff)}&body=${encodeURIComponent(f.text.replace(/\r?\n/g, '\r\n'))}`;
  setTimeout(async () => { if(F !== f) return; if(confirm('Im Zeitstrahl festhalten, dass du die E-Mail geschickt hast?')){ await save('ereignisse', { datum:today(), typ:'sonst', titel:'E-Mail: ' + f.betreff, firmaId:f.firmaId, notiz:f.frist && f.typ !== 'zahlung' ? 'Antwort erbeten bis ' + dDE(f.frist) : '', dateien:[] }, 'E-Mail vermerkt'); if(f.firmaId && f.frist && f.typ !== 'zahlung' && confirm(`Soll ich dich am ${dDE(f.frist)} unter „Offene Punkte“ an die Antwort erinnern?`)) await save('punkte', { titel:`Antwort von ${firmaName(f.firmaId)}: ${MTYP[f.typ]}`, firmaId:f.firmaId, faellig:f.frist }, 'Erinnerung angelegt'); } await closeModal(true); rerender(); }, 1200); };
A.auftragMail = el => { const a = byId('auftraege', el.dataset.id), L = ueberweisungen(a).map(g => `${g.ref ? REF : g.name}${g.iban ? '\nIBAN: ' + ibanFmt(g.iban) : ''}\nBetrag: ${eur(g.betrag)}\n${g.pos.map(({ p, r, f }) => `- ${g.ref ? (f?.name || '') + ', ' : ''}Rechnung ${r.rnr || r.nr}: ${eur(p.betrag)}${g.ref ? ' (von mir bereits bezahlt)' : ''}`).join('\n')}`).join('\n\n');
  F_mail({ firmaId:'', typ:'frei', ton:'freundlich', frist:'', an:SET.bankMail || '', betreff:`Auszahlungsauftrag ${a.nr}${SET.darlehen ? ', Darlehen ' + SET.darlehen : ''}`, text:`Guten Tag,\n\nbitte zahlen Sie aus unserem Darlehen${SET.darlehen ? ' ' + SET.darlehen : ''} insgesamt ${eur(auftragSumme(a))} aus:\n\n${L}\n\nDie Aufstellung mit Rechnungen und Zahlungsnachweisen hängt an.\n\nViele Grüße\n${SET.absender || ''}` }); toast('Bitte das PDF selbst an die E-Mail anhängen.', 5000); };

/* ---------- Einstellungen ---------- */
VIEWS.einstellungen = () => `<div class="top"><h1>Einstellungen</h1></div><div class="stack">
  <div class="card"><div class="row jb"><h2>Projekt und Finanzierung</h2>${knopf('projektEdit','Bearbeiten','sm')}</div><div style="margin-top:10px">${kv([['Projekt', esc(SET.projekt)], ['Dein Name', esc(SET.absender)], ['Baustelle', esc(SET.adresse)], ['Budget', SET.budget ? eur(SET.budget) : ''], ['Kredit', SET.kredit ? eur(SET.kredit) : ''], ['Eigenkapital', SET.ekPlan ? eur(SET.ekPlan) : ''], ['Bank', esc(SET.bank)], ['Darlehensnr.', esc(SET.darlehen)], ['Referenzkonto', esc(SET.refIban)]])}</div></div>
  <div class="card stack"><h2>KI-Erkennung</h2><p class="small" style="margin:0">Liest Rechnungen, Angebote, Zahlungsbelege und den iSFP aus. Dafür wird der jeweilige Beleg an Anthropic (Claude-API, USA) übertragen. Alles andere bleibt auf diesem Gerät. Du zahlst direkt bei Anthropic nach Verbrauch.</p>
   <div class="fields"><label class="field"><span>API-Schlüssel</span><input type="password" id="kikey" autocomplete="off" placeholder="${kiKey() ? 'gespeichert, endet auf …' + esc(kiKey().slice(-4)) : 'sk-ant-…'}"></label><label class="field"><span>Modell</span><select data-a="kiModell">${Object.entries(KI_MODELLE).map(([k, v]) => opt(k, v, SET.kiModell)).join('')}</select></label></div><div class="row wrap">${knopf('kiSpeichern','Schlüssel speichern und testen','pri',{ einmal:'' })}${kiKey() ? knopf('kiWeg','Schlüssel entfernen') : ''}</div>
   <p class="xs mut" style="margin:0">Den Schlüssel bekommst du auf platform.claude.com unter API Keys. Setze dort am besten ein kleines Ausgabenlimit. Er liegt nur in diesem Browser, nicht in der Datensicherung, und muss deshalb je Gerät einmal eingetragen werden.</p></div>
  ${sicherungKarte()}
  <div class="card stack"><h2>Alles löschen</h2><p class="small mut" style="margin:0">Entfernt alle Daten und Belege von diesem Gerät.</p><div>${knopf('allesWeg','Alle Daten löschen','warn')}</div></div></div>`;
A.projektEdit = () => openModal({ render: () => ({ title:'Projekt und Finanzierung', body:`<div class="card"><div class="fields">${projektFelder()}</div></div>`, foot: knopf('projektSichern','Speichern','pri') }) }, { ...SET, budgetT:gs(SET.budget), kreditT:gs(SET.kredit), ekT:gs(SET.ekPlan) });
A.projektSichern = async () => { Object.assign(SET, projektAus()); await saveSettings(); await closeModal(true); rerender(); };
A.kiModell = async el => { SET.kiModell = el.value; await saveSettings(); toast('Gespeichert'); };
A.kiSpeichern = async () => { const k = document.getElementById('kikey').value.trim() || kiKey(); if(!k) throw new Error('Bitte den Schlüssel einfügen.'); setKiKey(k); toast('Wird getestet …', 20000); await kiCall([{ type:'text', text:'Antworte nur mit: OK' }], null, 2000); toast('Die KI-Erkennung ist bereit.'); rerender(); };
A.kiWeg = () => { setKiKey(''); rerender(); };
A.allesWeg = async () => { if(!confirm('Wirklich ALLE Daten und Belege von diesem Gerät löschen? Das geht nur rückgängig, wenn du eine Sicherung hast.')) return; if(!confirm('Letzte Rückfrage: endgültig löschen?')) return; await store.clear(); COLLS.forEach(c => D[c] = []); SET = null; setSyncMeta({}); setKiKey(''); location.hash = ''; render(); };
