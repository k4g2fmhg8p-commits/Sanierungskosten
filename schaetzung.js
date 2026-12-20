/* =====================================================================
   Eigene Schätzungen. Eine Schätzung ist zugleich ein Tag (#Name):
   Rechnungen und Angebote tragen ihn im Feld schaetzungId. Rechnungen zu
   einem markierten Angebot zählen automatisch mit.
   Jede Rechnung hat höchstens EIN Tag, damit nichts doppelt zählt.
   ===================================================================== */
const tagVon = r => byId('schaetzungen', r.schaetzungId) || byId('schaetzungen', byId('angebote', r.angebotId)?.schaetzungId);
const schaetzOpts = () => [['', '– keine –'], ...nameSort(D.schaetzungen).map(s => [s.id, `${s.name} (${eur(s.betrag)})`])];
function schaetzZahlen(s){
  const rs = D.rechnungen.filter(r => tagVon(r)?.id === s.id), as = D.angebote.filter(a => a.schaetzungId === s.id), best = as.filter(a => a.status === 'beauftragt'), off = as.filter(a => a.status === 'offen');
  /* Beauftragte Angebote zählen zusammen (Nachträge). Sonst zum Vergleich das günstigste offene. */
  const angebot = best.length ? sum(best, a => a.betrag) : off.length ? Math.min(...off.map(a => a.betrag)) : null, ist = sum(rs, zahlbetrag);
  return { rs, as, angebot, beauftragt:best.length > 0, ist, offen: s.fertig || best.length ? 0 : Math.max(0, r2(s.betrag - ist)) };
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
   ${z.rs.length ? `<div><div class="row jb sec"><span>Rechnungen (${z.rs.length})</span><b>${eur(z.ist)}</b></div><div class="list">${z.rs.sort(nachDatum).map(rechnungLi).join('')}</div></div>` : '<p class="small mut" style="margin:0">Noch keine Rechnung markiert.</p>'}</div>`,
   foot: knopf('schaetzWeg','Löschen','',{ id }) + knopf('schaetzEdit','Bearbeiten','',{ id }) }; } }); }
const schaetzForm = f => openModal({ onClose:formZu, render: () => ({ title: F.id ? 'Schätzung bearbeiten' : 'Schätzung anlegen', body:`<div class="card stack"><div class="fields">${feld('Name (wird zum Tag)','name',{ ph:'z. B. Bad Material' })}${geld('Geschätzte Kosten, brutto','betragT')}${feld('Notiz','notiz',{ area:1 })}</div>${haken('Abgeschlossen, es kommt nichts mehr dazu','fertig')}</div>`, foot: knopf('schaetzSichern','Speichern','pri',{ einmal:'' }) }) }, f);
A.schaetzNeu = () => schaetzForm({});
A.schaetzEdit = el => { const s = byId('schaetzungen', el.dataset.id); schaetzForm({ ...s, betragT:fmt(s.betrag) }); };
A.schaetzSichern = async () => { const name = (F.name || '').trim().replace(/^#\s*/, ''); if(!name) throw new Error('Bitte einen Namen eingeben.'); if(D.schaetzungen.some(s => s.id !== F.id && s.name.toLowerCase() === name.toLowerCase())) throw new Error('Eine Schätzung mit diesem Namen gibt es schon.');
  const betrag = zahl(F.betragT, 'Schätzung'); if(betrag <= 0) throw new Error('Bitte die geschätzten Kosten eingeben.'); const { betragT, ...o } = F, neu = !F.id, s = await save('schaetzungen', { ...o, name, betrag, fertig:!!F.fertig }, 'Schätzung gespeichert'); await closeModal(true); rerender(); if(neu) zeigeSchaetzung(s.id); };
A.schaetzWeg = async el => { const id = el.dataset.id; if(!confirm('Schätzung löschen? Rechnungen und Angebote bleiben erhalten, nur das Tag wird entfernt.')) return; for(const c of ['rechnungen','angebote']) for(const o of D[c]) if(o.schaetzungId === id){ o.schaetzungId = ''; await save(c, o); } await remove('schaetzungen', id, 'Schätzung gelöscht'); await closeModal(true); rerender(); };

/* ---------- mehrere Belege auf einmal markieren ---------- */
function zuordnenTreffer(){ const q = (F.q || '').toLowerCase().trim(), t = (...x) => !q || x.join(' ').toLowerCase().includes(q);
  return [...D.rechnungen.filter(r => t(firmaName(r.firmaId), r.rnr, r.beschreibung, fmt(zahlbetrag(r)), dDE(r.datum))).sort(nachDatum).map(o => ({ k:'r_' + o.id, o, b:zahlbetrag(o), art:'Rechnung', auto: !byId('schaetzungen', o.schaetzungId) && tagVon(o) })),
    ...D.angebote.filter(a => a.status !== 'abgelehnt' && t(firmaName(a.firmaId), a.anr, a.beschreibung, fmt(a.betrag), dDE(a.datum))).sort(nachDatum).map(o => ({ k:'a_' + o.id, o, b:o.betrag, art:'Angebot' }))]; }
function zuordnenListe(){ const L = zuordnenTreffer(); return L.length ? `<div class="list">${L.map(({ k, o, b, art, auto }) => { const alt = byId('schaetzungen', o.schaetzungId); return `<label class="li" ${auto ? 'style="cursor:default"' : ''}>${auto ? `<span class="dot" style="--c:${WEGE.bank.f}"></span>` : `<input type="checkbox" data-f="an.${k}" data-live="zusumme" ${F.an[k] ? 'checked' : ''}>`}<div class="main"><div class="t1">${esc(firmaName(o.firmaId))}</div><div class="t2 w">${art} · ${dDE(o.datum)}${o.beschreibung ? ' · ' + esc(o.beschreibung) : ''}</div>${auto ? `<div class="t2 w">zählt über das Angebot zu #${esc(auto.name)}</div>` : alt && alt.id !== F.sid ? `<div class="t2 w">bisher #${esc(alt.name)}</div>` : ''}</div><div class="amt">${eur(b)}</div></label>`; }).join('')}</div>` : leer('Nichts gefunden.'); }
const zuSumme = () => { const R = D.rechnungen.filter(r => F.an['r_' + r.id]), n = D.angebote.filter(a => F.an['a_' + a.id]).length; return `<span class="small">${R.length} ${R.length === 1 ? 'Rechnung' : 'Rechnungen'}${n ? `, ${n} ${n === 1 ? 'Angebot' : 'Angebote'}` : ''} markiert</span><b>${eur(sum(R, zahlbetrag))}</b>`; };
LIVE.zusumme = () => { document.getElementById('zusumme').innerHTML = zuSumme(); };
LIVE.zuliste = () => { document.getElementById('zuliste').innerHTML = zuordnenListe(); };
A.schaetzZuordnen = el => { const sid = el.dataset.id, an = {}; for(const r of D.rechnungen) if(r.schaetzungId === sid) an['r_' + r.id] = true; for(const a of D.angebote) if(a.schaetzungId === sid) an['a_' + a.id] = true;
  openModal({ render: () => ({ title:'Markieren für #' + esc(byId('schaetzungen', sid).name), body:`<div class="stack"><input type="search" placeholder="z. B. Obi" aria-label="Belege suchen" data-f="q" data-live="zuliste" value="${esc(F.q || '')}"><div class="row wrap">${knopf('zuAlle','Alle angezeigten markieren','sm',{ v:'1' })}${knopf('zuAlle','Keine','sm',{ v:'' })}</div><div class="card row jb" id="zusumme">${zuSumme()}</div><div id="zuliste">${zuordnenListe()}</div></div>`, foot: knopf('zuSichern','Speichern','pri',{ einmal:'' }) }) }, { sid, an }); };
A.zuAlle = el => { for(const x of zuordnenTreffer()) if(!x.auto) F.an[x.k] = !!el.dataset.v; LIVE.zuliste(); LIVE.zusumme(); };
A.zuSichern = async () => { let n = 0; for(const [c, p] of [['rechnungen','r_'],['angebote','a_']]) for(const o of D[c]){ const soll = !!F.an[p + o.id], ist = o.schaetzungId === F.sid; if(soll === ist) continue; o.schaetzungId = soll ? F.sid : ''; await save(c, o); n++; } if(n) await logIt(`${n} Belege markiert`, 'schaetzungen', F.sid); await closeModal(true); toast('Gespeichert'); rerender(); };
