/* =====================================================================
   Eigene Schätzungen. Eine Schätzung ist zugleich ein Tag (#Name):
   - ganze Rechnung / ganzes Angebot: Feld schaetzungId
   - aufgeteilte Rechnung: tagTeile = [{id, betrag}], der Rest bleibt ohne Tag
   - Rechnung ohne eigenes Tag: erbt das Tag ihres Angebots
   Gerechnet wird überall nur mit tagAnteile(), so zählt kein Euro doppelt.
   ===================================================================== */
function tagAnteile(r){
  const ges = zahlbetrag(r), T = (r.tagTeile || []).map(t => ({ s:byId('schaetzungen', t.id), betrag:t.betrag })).filter(t => t.s);
  if(T.length){ const sm = sum(T, t => t.betrag), q = Math.abs(sm) > Math.abs(ges) + .004 ? ges / sm : 1; return q === 1 ? T : T.map(t => ({ ...t, betrag:r2(t.betrag * q) })); } /* z. B. nach Skonto: anteilig kürzen */
  const s = byId('schaetzungen', r.schaetzungId), a = s ? null : byId('schaetzungen', byId('angebote', r.angebotId)?.schaetzungId);
  return s || a ? [{ s:s || a, betrag:ges, geerbt:!s }] : []; }
/* Anteil für ein Tag, für mehrere (Set) oder 'ohne' = der Rest ohne Tag */
function tagTeil(r, welche){ const T = tagAnteile(r); return welche === 'ohne' ? r2(zahlbetrag(r) - sum(T, t => t.betrag)) : sum(T.filter(t => welche.has(t.s.id)), t => t.betrag); }
const tagChips = r => { const T = tagAnteile(r), ganz = T.length === 1 && Math.abs(T[0].betrag - zahlbetrag(r)) < .005; return T.map(t => tag([`#${t.s.name}${ganz ? '' : ' ' + eur(t.betrag)}`, 't-gray'])).join(''); };
const tagText = r => tagAnteile(r).map(t => `#${t.s.name} ${fmt(t.betrag)}`).join(', ');
/* aktiver Tag-Filter auf der Seite „Belege“: Auswahl oder Suche nach #Name */
function tagFilter(){ if(S.rtag === 'ohne') return 'ohne'; if(byId('schaetzungen', S.rtag)) return new Set([S.rtag]); const q = S.rsuche.trim().toLowerCase(); return q.length > 1 && q[0] === '#' ? new Set(D.schaetzungen.filter(s => s.name.toLowerCase().includes(q.slice(1).trim())).map(s => s.id)) : null; }
const tagWahl = () => D.schaetzungen.length ? `<select aria-label="Nach Tag filtern" data-a="filterSel" data-k="rtag">${opt('', 'Alle Tags', S.rtag || '')}${nameSort(D.schaetzungen).map(s => opt(s.id, '#' + s.name, S.rtag)).join('')}${opt('ohne', 'Ohne Tag', S.rtag)}</select>` : '';

/* ---------- Tags einer Rechnung bearbeiten: F.teile = [{id, t}], leerer Betrag = ganzer Rest ---------- */
const teileT = r => r.tagTeile?.length ? r.tagTeile.filter(t => byId('schaetzungen', t.id)).map(t => ({ id:t.id, t:fmt(t.betrag) })) : byId('schaetzungen', r.schaetzungId) ? [{ id:r.schaetzungId, t:'' }] : [];
function tagHtml(){ F.teile ??= []; if(!D.schaetzungen.length) return ''; const wahlOpts = [['', ''], ...nameSort(D.schaetzungen).map(s => [s.id, s.name])];
  return `<div class="stack" style="gap:10px"><b>Tags (eigene Schätzungen)</b>${F.teile.map((t, i) => `<div class="row" style="align-items:flex-end"><label class="field f1"><span>Tag</span><select data-f="teile.${i}.id" data-a="neu">${wahlOpts.map(([v, l]) => opt(v, v ? '#' + l : '– wählen –', t.id)).join('')}</select></label><label class="field" style="width:108px"><span>Betrag (€)</span><input inputmode="decimal" autocomplete="off" placeholder="ganzer Rest" data-f="teile.${i}.t" data-live="tagrest" value="${esc(t.t || '')}"></label><button type="button" class="btn" style="flex:none" data-a="tagWeg" data-i="${i}" aria-label="Tag entfernen">✕</button></div>`).join('')}<div>${knopf('tagPlus', F.teile.length ? 'Weiteres Tag' : 'Tag hinzufügen','sm')}</div><div id="tagrest">${tagRest()}</div></div>`; }
function tagRest(){ const T = (F.teile || []).filter(t => t.id); if(!T.length) return ''; const leer = T.filter(t => !t.t?.trim()), rest = r2(anteilSoll() - sum(T, t => zahl0(t.t)));
  return `<div class="small ${Math.abs(anteilSoll()) && rest * Math.sign(anteilSoll() || 1) < -.004 ? '' : 'mut'}">${rest * Math.sign(anteilSoll() || 1) < -.004 ? `<span style="color:var(--red)">${eur(Math.abs(rest))} zu viel aufgeteilt.</span>` : leer.length ? `${eur(rest)} für #${esc(byId('schaetzungen', leer[0].id)?.name)}${leer.length > 1 ? '. Bitte nur bei einem Tag den Betrag leer lassen.' : ''}` : rest ? `Rest ohne Tag: <b>${eur(rest)}</b>` : 'Vollständig aufgeteilt.'}</div>`; }
LIVE.tagrest = () => { const el = document.getElementById('tagrest'); if(el) el.innerHTML = tagRest(); };
A.tagPlus = () => { F.teile.push({ id:'', t:'' }); drawModal(); };
A.tagWeg = el => { F.teile.splice(+el.dataset.i, 1); drawModal(); };
/* prüft die Eingabe und liefert die Felder für die Rechnung */
function tagsAus(ges){ const T = (F.teile || []).filter(t => t.id); if(!T.length) return { schaetzungId:'', tagTeile:[] };
  if(new Set(T.map(t => t.id)).size < T.length) throw new Error('Ein Tag ist doppelt ausgewählt. Bitte die Beträge zusammenfassen.');
  const leer = T.filter(t => !t.t?.trim()); if(leer.length > 1) throw new Error('Bitte nur bei einem Tag den Betrag leer lassen.');
  const L = T.map(t => ({ id:t.id, betrag:t.t?.trim() ? zahl(t.t, '#' + byId('schaetzungen', t.id).name) : null })), rest = r2(ges - sum(L, t => t.betrag));
  if(L.some(t => t.betrag !== null && t.betrag * ges < 0) || rest * Math.sign(ges || 1) < -.004) throw new Error(`Die Tags ergeben zusammen mehr als ${eur(ges)}.`);
  return tagFelder(L.map(t => ({ id:t.id, betrag:t.betrag ?? rest })), ges); }
function tagFelder(L, ges){ L = L.filter(t => Math.abs(t.betrag) > .004); return L.length === 1 && Math.abs(L[0].betrag - ges) < .005 ? { schaetzungId:L[0].id, tagTeile:[] } : { schaetzungId:'', tagTeile:L }; }
A.tagForm = el => { const r = byId('rechnungen', el.dataset.id), T = teileT(r); openModal({ render: () => ({ title:'Tags der Rechnung', body:`<div class="stack"><p style="margin:0"><b>${esc(firmaName(r.firmaId))}</b>${r.rnr ? ' · Nr. ' + esc(r.rnr) : ''} · ${eur(zahlbetrag(r))}</p><div class="card">${tagHtml()}</div><p class="small mut" style="margin:0">Lässt du einen Betrag leer, bekommt dieses Tag den ganzen Rest.</p></div>`, foot: knopf('tagSichern','Speichern','pri',{ id:r.id, einmal:'' }) }) }, { soll:zahlbetrag(r), teile:T.length ? T : [{ id:'', t:'' }] }); };
A.tagSichern = async el => { const r = byId('rechnungen', el.dataset.id); Object.assign(r, tagsAus(zahlbetrag(r))); await save('rechnungen', r, 'Tags geändert'); await closeModal(true); toast('Gespeichert'); rerender(); };

const schaetzOpts = () => [['', '– keine –'], ...nameSort(D.schaetzungen).map(s => [s.id, `${s.name} (${eur(s.betrag)})`])];
function schaetzZahlen(s){
  const nur = new Set([s.id]), teile = new Map(D.rechnungen.map(r => [r, tagTeil(r, nur)]).filter(x => Math.abs(x[1]) > .004)), rs = [...teile.keys()], as = D.angebote.filter(a => a.schaetzungId === s.id), best = as.filter(a => a.status === 'beauftragt'), off = as.filter(a => a.status === 'offen');
  /* Beauftragte Angebote zählen zusammen (Nachträge). Sonst zum Vergleich das günstigste offene. */
  const angebot = best.length ? sum(best, a => a.betrag) : off.length ? Math.min(...off.map(a => a.betrag)) : null, ist = sum(rs, r => teile.get(r));
  return { rs, teile, as, angebot, beauftragt:best.length > 0, ist, offen: s.fertig || best.length ? 0 : Math.max(0, r2(s.betrag - ist)) };
}
/* was laut Schätzung noch kommt: nur Schätzungen ohne Auftrag, denn der Auftrag ersetzt die Schätzung */
const schaetzOffen = () => sum(D.schaetzungen, s => schaetzZahlen(s).offen);
const abw = (x, s) => { const d = r2(x - s); return Math.abs(d) < .005 ? '<span class="mut">genau wie geschätzt</span>' : d > 0 ? `<span style="color:var(--red)">${eur(d)} über Schätzung</span>` : `<span class="pos">${eur(-d)} unter Schätzung</span>`; };
const schaetzBar = (s, z) => `<div class="bar" style="margin:8px 0"><i style="width:${s.betrag ? Math.min(100, Math.max(0, z.ist / s.betrag * 100)) : 0}%;background:${z.ist > s.betrag + .004 ? 'var(--red)' : WEGE.bank.f}"></i></div>`;

const angeboteSeg = () => `<div class="seg">${[['angebote','Angebote'],['schaetzung','Eigene Schätzungen']].map(([k, l]) => `<button class="${(S.aart || 'angebote') === k ? 'on' : ''}" data-a="filter" data-k="aart" data-v="${k}">${l}</button>`).join('')}</div>`;
const angeboteAnsicht = VIEWS.angebote;
VIEWS.angebote = () => S.aart === 'schaetzung' ? schaetzSeite() : angeboteAnsicht().replace('<div class="stack">', () => '<div class="stack">' + angeboteSeg());
function schaetzSeite(){
  const L = nameSort(D.schaetzungen).map(s => [s, schaetzZahlen(s)]), mitA = L.filter(x => x[1].angebot !== null);
  return `<div class="top"><h1>Eigene Schätzungen</h1><div class="acts">${knopf('schaetzNeu','Schätzung anlegen','pri')}</div></div><div class="stack">${angeboteSeg()}${L.length ? `
  <div class="g3"><div class="card"><div class="lbl">Geschätzt</div><div class="big">${eur(sum(L, x => x[0].betrag))}</div></div><div class="card"><div class="lbl">Abgerechnet</div><div class="big">${eur(sum(L, x => x[1].ist))}</div></div><div class="card"><div class="lbl">Angebote dazu</div><div class="big">${eur(sum(mitA, x => x[1].angebot))}</div>${mitA.length ? `<div class="small">${abw(sum(mitA, x => x[1].angebot), sum(mitA, x => x[0].betrag))}</div>` : ''}</div></div>
  <div class="list">${L.map(([s, z]) => `<div class="li" data-a="schaetzung" data-id="${s.id}"><div class="main"><div class="t1 w">#${esc(s.name)}</div>${schaetzBar(s, z)}<div class="t2 w">abgerechnet ${eur(z.ist)} aus ${z.rs.length} ${z.rs.length === 1 ? 'Rechnung' : 'Rechnungen'}${z.ist > s.betrag + .004 || s.fertig ? ' · ' + abw(z.ist, s.betrag) : ''}</div>${z.angebot !== null ? `<div class="t2 w">${z.beauftragt ? 'beauftragt' : 'günstigstes Angebot'} ${eur(z.angebot)} · ${abw(z.angebot, s.betrag)}</div>` : ''}${s.fertig ? `<div class="t3">${tag(['abgeschlossen','t-ok'])}</div>` : ''}</div><div class="amt">${eur(s.betrag)}<div class="xs mut" style="font-weight:400">geschätzt</div></div></div>`).join('')}</div>` : leer('Leg eine Schätzung an, zum Beispiel „Bad Material“ mit 2.000 €. Danach markierst du die passenden Rechnungen, etwa alle Baumarkt-Einkäufe. Die App addiert sie und vergleicht sie mit deiner Schätzung.', knopf('schaetzNeu','Schätzung anlegen','pri'))}</div>`;
}
A.schaetzung = el => zeigeSchaetzung(el.dataset.id);
function zeigeSchaetzung(id){ openModal({ render: () => { const s = byId('schaetzungen', id); if(!s) return { title:'', body:'' }; const z = schaetzZahlen(s), zeile = (n, b, v = '') => `<div class="row jb" style="align-items:flex-start"><span class="mut small">${n}</span><span class="r"><b>${b}</b>${v ? `<div class="small">${v}</div>` : ''}</span></div>`;
  return { title:'#' + esc(s.name), body:`<div class="stack"><div class="card stack" style="gap:10px">${zeile('Geschätzt', eur(s.betrag))}${z.angebot !== null ? zeile(z.beauftragt ? 'Beauftragt' : 'Günstigstes Angebot', eur(z.angebot), abw(z.angebot, s.betrag)) : ''}${zeile('Abgerechnet', eur(z.ist), abw(z.ist, s.betrag))}${schaetzBar(s, z)}${s.fertig ? tag(['abgeschlossen','t-ok']) : ''}${s.notiz ? `<div class="small mut">${esc(s.notiz)}</div>` : ''}</div>
   <div>${knopf('schaetzZuordnen','Belege markieren','pri',{ id })}</div>
   ${z.as.length ? `<div><div class="sec">Angebote</div><div class="list">${z.as.sort((a, b) => a.betrag - b.betrag).map(a => angebotLi(a)).join('')}</div></div>` : ''}
   ${z.rs.length ? `<div><div class="row jb sec"><span>Rechnungen (${z.rs.length})</span><b>${eur(z.ist)}</b></div><div class="list">${z.rs.sort(nachDatum).map(r => rechnungZeile(r, z.teile.get(r))).join('')}</div></div>` : '<p class="small mut" style="margin:0">Noch keine Rechnung markiert.</p>'}</div>`,
   foot: knopf('schaetzWeg','Löschen','',{ id }) + knopf('schaetzEdit','Bearbeiten','',{ id }) }; } }); }
const schaetzForm = f => openModal({ onClose:formZu, render: () => ({ title: F.id ? 'Schätzung bearbeiten' : 'Schätzung anlegen', body:`<div class="card stack"><div class="fields">${feld('Name (wird zum Tag)','name',{ ph:'z. B. Bad Material' })}${geld('Geschätzte Kosten, brutto','betragT')}${feld('Notiz','notiz',{ area:1 })}</div>${haken('Abgeschlossen, es kommt nichts mehr dazu','fertig')}</div>`, foot: knopf('schaetzSichern','Speichern','pri',{ einmal:'' }) }) }, f);
A.schaetzNeu = () => schaetzForm({});
A.schaetzEdit = el => { const s = byId('schaetzungen', el.dataset.id); schaetzForm({ ...s, betragT:fmt(s.betrag) }); };
A.schaetzSichern = async () => { const name = (F.name || '').trim().replace(/^#\s*/, ''); if(!name) throw new Error('Bitte einen Namen eingeben.'); if(D.schaetzungen.some(s => s.id !== F.id && s.name.toLowerCase() === name.toLowerCase())) throw new Error('Eine Schätzung mit diesem Namen gibt es schon.');
  const betrag = zahl(F.betragT, 'Schätzung'); if(betrag <= 0) throw new Error('Bitte die geschätzten Kosten eingeben.'); const { betragT, ...o } = F, neu = !F.id, s = await save('schaetzungen', { ...o, name, betrag, fertig:!!F.fertig }, 'Schätzung gespeichert'); await closeModal(true); rerender(); if(neu) zeigeSchaetzung(s.id); };
A.schaetzWeg = async el => { const id = el.dataset.id; if(!confirm('Schätzung löschen? Rechnungen und Angebote bleiben erhalten, nur das Tag wird entfernt.')) return; for(const c of ['rechnungen','angebote']) for(const o of D[c]) if(o.schaetzungId === id || o.tagTeile?.some(t => t.id === id)){ if(o.schaetzungId === id) o.schaetzungId = ''; o.tagTeile = (o.tagTeile || []).filter(t => t.id !== id); await save(c, o); } await remove('schaetzungen', id, 'Schätzung gelöscht'); await closeModal(true); rerender(); };

/* ---------- mehrere Belege auf einmal markieren, bei Rechnungen mit Teilbetrag ---------- */
const eigeneTeile = r => tagAnteile(r).filter(t => !t.geerbt);
const andereTeile = (r, sid) => eigeneTeile(r).filter(t => t.s.id !== sid);
const freiFuer = (r, sid) => r2(zahlbetrag(r) - sum(andereTeile(r, sid), t => t.betrag));
function zuordnenTreffer(){ const q = (F.q || '').toLowerCase().trim(), t = (...x) => !q || x.join(' ').toLowerCase().includes(q);
  return [...D.rechnungen.filter(r => t(firmaName(r.firmaId), r.rnr, r.beschreibung, fmt(zahlbetrag(r)), dDE(r.datum), tagText(r))).sort(nachDatum).map(o => ({ k:'r_' + o.id, o, b:zahlbetrag(o), art:'Rechnung' })),
    ...D.angebote.filter(a => a.status !== 'abgelehnt' && t(firmaName(a.firmaId), a.anr, a.beschreibung, fmt(a.betrag), dDE(a.datum))).sort(nachDatum).map(o => ({ k:'a_' + o.id, o, b:o.betrag, art:'Angebot' }))]; }
function hake(x, an){ F.an[x.k] = an; if(an && x.art === 'Rechnung' && !F.be[x.k]){ const f = freiFuer(x.o, F.sid); F.be[x.k] = fmt(Math.abs(f) > .004 ? f : x.b); } if(!an) delete F.be[x.k]; }
function zuordnenListe(){ const L = zuordnenTreffer(); return L.length ? `<div class="list">${L.map(({ k, o, b, art }) => { const re = art === 'Rechnung', and = re ? andereTeile(o, F.sid) : [], erbt = re && tagAnteile(o).find(t => t.geerbt), alt = !re && o.schaetzungId !== F.sid && byId('schaetzungen', o.schaetzungId);
  return `<div class="li" style="cursor:default"><input type="checkbox" aria-label="${esc(firmaName(o.firmaId))} ${eur(b)} markieren" data-f="an.${k}" data-live="zuhaken" ${F.an[k] ? 'checked' : ''}><div class="main"><div class="t1">${esc(firmaName(o.firmaId))}</div><div class="t2 w">${art} · ${dDE(o.datum)}${o.beschreibung ? ' · ' + esc(o.beschreibung) : ''}</div>${and.length ? `<div class="t2 w">schon ${and.map(t => `#${esc(t.s.name)} ${eur(t.betrag)}`).join(', ')}</div>` : ''}${erbt && !F.an[k] ? `<div class="t2 w">zählt über das Angebot zu #${esc(erbt.s.name)}</div>` : ''}${alt ? `<div class="t2 w">bisher #${esc(alt.name)}</div>` : ''}</div>${re && F.an[k] ? `<div class="r" style="flex:none"><input style="width:112px;text-align:right" inputmode="decimal" aria-label="Anteil in Euro" data-f="be.${k}" data-live="zusumme" value="${esc(F.be[k] || '')}"><div class="xs mut">von ${eur(b)}</div></div>` : `<div class="amt">${eur(b)}</div>`}</div>`; }).join('')}</div>` : leer('Nichts gefunden.'); }
const zuSumme = () => { const R = D.rechnungen.filter(r => F.an['r_' + r.id]), n = D.angebote.filter(a => F.an['a_' + a.id]).length; return `<span class="small">${R.length} ${R.length === 1 ? 'Rechnung' : 'Rechnungen'}${n ? `, ${n} ${n === 1 ? 'Angebot' : 'Angebote'}` : ''} markiert</span><b>${eur(sum(R, r => zahl0(F.be['r_' + r.id])))}</b>`; };
LIVE.zusumme = () => { document.getElementById('zusumme').innerHTML = zuSumme(); };
LIVE.zuliste = () => { document.getElementById('zuliste').innerHTML = zuordnenListe(); };
LIVE.zuhaken = () => { for(const x of zuordnenTreffer()) if(!!F.an[x.k] !== (x.k in F.be) && x.art === 'Rechnung') hake(x, !!F.an[x.k]); LIVE.zuliste(); LIVE.zusumme(); };
A.schaetzZuordnen = el => { const sid = el.dataset.id, an = {}, be = {}; for(const r of D.rechnungen){ const t = eigeneTeile(r).find(t => t.s.id === sid); if(t){ an['r_' + r.id] = true; be['r_' + r.id] = fmt(t.betrag); } } for(const a of D.angebote) if(a.schaetzungId === sid) an['a_' + a.id] = true;
  openModal({ render: () => ({ title:'Markieren für #' + esc(byId('schaetzungen', sid).name), body:`<div class="stack"><input type="search" placeholder="z. B. Obi" aria-label="Belege suchen" data-f="q" data-live="zuliste" value="${esc(F.q || '')}"><div class="row wrap">${knopf('zuAlle','Alle angezeigten markieren','sm',{ v:'1' })}${knopf('zuAlle','Keine','sm',{ v:'' })}</div><div class="card row jb" id="zusumme">${zuSumme()}</div><p class="small mut" style="margin:0">Gehört nur ein Teil dazu, ändere den Betrag in der Zeile.</p><div id="zuliste">${zuordnenListe()}</div></div>`, foot: knopf('zuSichern','Speichern','pri',{ einmal:'' }) }) }, { sid, an, be }); };
/* „Alle“ lässt Rechnungen aus, die schon vollständig zu anderen Tags gehören */
A.zuAlle = el => { for(const x of zuordnenTreffer()) if(!el.dataset.v) hake(x, false); else if(!F.an[x.k] && (x.art === 'Angebot' ? !byId('schaetzungen', x.o.schaetzungId) : Math.abs(freiFuer(x.o, F.sid)) > .004)) hake(x, true); LIVE.zuliste(); LIVE.zusumme(); };
A.zuSichern = async () => { const neu = [];
  for(const r of D.rechnungen){ const k = 'r_' + r.id, ges = zahlbetrag(r), eig = eigeneTeile(r), alt = eig.find(t => t.s.id === F.sid)?.betrag || 0, b = F.an[k] ? zahl(F.be[k], firmaName(r.firmaId)) : 0; if(Math.abs(b - alt) < .005) continue;
    if(b * ges < 0 || Math.abs(b) > Math.abs(ges) + .004) throw new Error(`${firmaName(r.firmaId)}: höchstens ${eur(ges)} möglich.`);
    /* passt der Anteil nicht neben die anderen Tags, geben diese anteilig ab */
    const and = andereTeile(r, F.sid), sa = sum(and, t => t.betrag), platz = r2(ges - b), q = Math.abs(sa) > Math.abs(platz) + .004 ? platz / sa : 1, L = and.map(t => ({ id:t.s.id, betrag:r2(t.betrag * q) })); if(q !== 1 && L.length) L.at(-1).betrag = r2(platz - sum(L.slice(0, -1), t => t.betrag));
    neu.push([r, tagFelder([...L, { id:F.sid, betrag:b }], ges)]); }
  for(const [r, f] of neu){ Object.assign(r, f); await save('rechnungen', r); }
  let n = neu.length; for(const a of D.angebote){ const soll = !!F.an['a_' + a.id]; if(soll === (a.schaetzungId === F.sid)) continue; a.schaetzungId = soll ? F.sid : ''; await save('angebote', a); n++; }
  if(n) await logIt(`${n} Belege markiert`, 'schaetzungen', F.sid); await closeModal(true); toast('Gespeichert'); rerender(); };
