/* =====================================================================
   Fachlogik
   Geldfluss einer Zahlung (Feld "weg"):
     ek            – aus Eigenkapital bezahlt, bleibt Eigenkapital
     vorgestreckt  – aus Eigenkapital bezahlt, die Bank soll es erstatten
     bank          – die Bank zahlt direkt an die Firma
   Ein Auszahlungsauftrag enthält Positionen {art, zahlungId|rechnungId, betrag}.
   Wird er als ausgezahlt markiert, gelten vorgestreckte Beträge als Fremdkapital,
   und für direkte Bankzahlungen wird automatisch eine Zahlung gebucht.
   ===================================================================== */
const WEGE = {
  ek:{ n:'Eigenkapital', k:'EK', c:'t-ek', f:'#4A66B0', h:'Ich zahle selbst, keine Erstattung durch die Bank.' },
  vorgestreckt:{ n:'Aus EK vorgestreckt', k:'EK vorgestreckt', c:'t-vor', f:'#D98A2B', h:'Ich zahle zuerst selbst und hole mir das Geld per Auszahlungsauftrag zurück.' },
  bank:{ n:'Bank zahlt direkt', k:'Bank direkt', c:'t-bank', f:'#0F7C82', h:'Die Bank überweist über einen Auszahlungsauftrag direkt an die Firma.' }
};
/* Aufgeteilte Rechnung: r.weg = 'geteilt' und r.anteile = {ek, vorgestreckt, bank} in Euro.
   Aufgeteilte Zahlung: z.weg = 'vorgestreckt', z.eigen = der Teil, der endgültig Eigenkapital bleibt. */
const GETEILT = { n:'Aufteilen', h:'Du legst für jeden Teil den Betrag fest.' };
const RARTEN = { rechnung:'Rechnung', abschlag:'Abschlagsrechnung', schluss:'Schlussrechnung', kauf:'Kaufbeleg', gutschrift:'Gutschrift' };
const ASTATUS = { offen:['offen','t-warn'], beauftragt:['beauftragt','t-ok'], abgelehnt:['abgesagt','t-gray'] };
const AZSTATUS = { entwurf:['Entwurf','t-gray'], eingereicht:['eingereicht','t-warn'], ausgezahlt:['ausgezahlt','t-ok'] };
const MKAT = { huelle:'Gebäudehülle (Dach, Fassade, Fenster …)', anlage:'Anlagentechnik (z. B. Lüftung)', heizung:'Heizung', sonst:'Sonstiges / nicht energetisch' };
const MSTATUS = { geplant:'geplant', laufend:'läuft', fertig:'fertig' };

const sum = (a, f) => r2(a.reduce((s, x) => s + (Number(f(x)) || 0), 0));
const plusTage = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const tageBis = iso => Math.round((new Date(iso + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);
const nachDatum = (a, b) => (b.datum || '').localeCompare(a.datum || '') || (b.createdAt || '').localeCompare(a.createdAt || '');
function naechsteNr(coll, pre){ let m = 0; for(const o of D[coll]){ const x = /(\d+)$/.exec(o.nr || ''); if(x) m = Math.max(m, +x[1]); } return pre + '-' + String(m + 1).padStart(3, '0'); }
const firmaName = id => byId('firmen', id)?.name || '(ohne Firma)';

/* Rechnungen */
const zahlbetrag = r => r2((r.betrag || 0) - (r.abzug || 0));
const zahlungenVon = r => D.zahlungen.filter(z => z.rechnungId === r.id);
const bezahltVon = r => sum(zahlungenVon(r), z => z.betrag);
const offenVon = r => r2(zahlbetrag(r) - bezahltVon(r));
const istBezahlt = r => Math.abs(offenVon(r)) < 0.005;

const vorTeil = z => z.weg === 'vorgestreckt' ? r2(z.betrag - (z.eigen || 0)) : 0;
const anteil = (r, w) => r.weg === 'geteilt' ? r.anteile?.[w] || 0 : 0;
const selbstGezahlt = r => sum(zahlungenVon(r).filter(z => z.weg !== 'bank'), z => z.betrag);
const bankGezahlt = r => sum(zahlungenVon(r).filter(z => z.weg === 'bank'), z => z.betrag);
/* Wie viel vom offenen Betrag soll die Bank direkt zahlen, wie viel zahle ich selbst? */
const bankOffen = r => r.weg === 'bank' ? offenVon(r) : r.weg === 'geteilt' ? Math.max(0, Math.min(offenVon(r), r2(anteil(r, 'bank') - bankGezahlt(r)))) : 0;
const selbstOffen = r => r2(offenVon(r) - bankOffen(r));
/* Anteil einer Rechnung an einem Bezahlweg: {betrag, offen}. Geteilt: laut Aufteilung, sonst gezahlte Teile plus offener Rest. */
function wegAnteil(r, w){
  const gez = sum(zahlungenVon(r), z => w === 'bank' ? (z.weg === 'bank' ? z.betrag : 0) : w === 'vorgestreckt' ? vorTeil(z) : z.weg === 'bank' ? 0 : z.betrag - vorTeil(z));
  if(r.weg === 'geteilt') return { betrag:anteil(r, w), offen:w === 'bank' ? bankOffen(r) : Math.max(0, r2(anteil(r, w) - gez)) };
  const offen = r.weg === w ? offenVon(r) : 0; return { betrag:r2(gez + offen), offen };
}
/* Zahlungen, die an einem Auszahlungsauftrag hängen, dürfen nicht still umgebucht werden */
const zahlungFest = z => !!z.auftragId || inAuftragZ(z) > 0;
/* Rechnung und eingetragene Zahlungen nennen verschiedene Bezahlwege */
const wegKonflikt = r => !!r.weg && r.weg !== 'geteilt' && zahlungenVon(r).some(z => z.weg !== r.weg || z.eigen);
/* Vorschlag für eine eigene Zahlung: zuerst der Teil, den die Bank erstattet, der Rest bleibt Eigenkapital */
function teileZahlung(r, betrag){ if(r.weg !== 'geteilt') return { weg:r.weg || '', eigen:0 }; const rest = Math.max(0, r2(anteil(r, 'vorgestreckt') - sum(zahlungenVon(r), vorTeil))), v = Math.min(betrag, rest); return v > .004 ? { weg:'vorgestreckt', eigen:r2(betrag - v) } : { weg:'ek', eigen:0 }; }

/* Auszahlungsaufträge */
function positionen(filter){ const out = []; for(const a of D.auftraege) for(const p of a.positionen || []) if(!filter || filter(p, a)) out.push({ ...p, auftrag:a }); return out; }
const erstattet = z => sum(positionen((p, a) => p.zahlungId === z.id && a.status === 'ausgezahlt'), p => p.betrag);
const inAuftragZ = (z, ohne) => sum(positionen((p, a) => p.zahlungId === z.id && a.id !== ohne), p => p.betrag);
const inAuftragR = (r, ohne) => sum(positionen((p, a) => p.art === 'bank' && p.rechnungId === r.id && a.status !== 'ausgezahlt' && a.id !== ohne), p => p.betrag);
function kandidaten(ohne){
  const out = [];
  for(const z of D.zahlungen) if(z.weg === 'vorgestreckt'){ const rest = r2(vorTeil(z) - inAuftragZ(z, ohne)); if(rest > 0.004) out.push({ art:'vorgestreckt', zahlungId:z.id, rechnungId:z.rechnungId, betrag:rest }); }
  for(const r of D.rechnungen) if(r.weg === 'bank' || r.weg === 'geteilt'){ const rest = r2(bankOffen(r) - inAuftragR(r, ohne)); if(rest > 0.004) out.push({ art:'bank', rechnungId:r.id, betrag:rest }); }
  return out;
}
const auftragSumme = a => sum(a.positionen || [], p => p.betrag);
/* Hinweis je Rechnung: muss noch etwas in einen Auszahlungsauftrag? */
function auszahlungTags(r){
  const t = [], k = sum(kandidaten().filter(p => p.rechnungId === r.id), p => p.betrag);
  if(k) t.push([`in Auszahlungsauftrag aufnehmen: ${eur(k)}`, 't-bad']);
  const seen = new Set();
  for(const p of positionen(p => p.rechnungId === r.id)) if(!seen.has(p.auftrag.id)){ seen.add(p.auftrag.id); t.push([`${p.auftrag.nr} ${AZSTATUS[p.auftrag.status][0]}`, AZSTATUS[p.auftrag.status][1]]); }
  return t;
}

/* Finanzierung: was ist Eigenkapital, was Fremdkapital? */
function finanz(zahlungen = D.zahlungen){
  const f = { ek:0, vor:0, erst:0, bank:0 };
  for(const z of zahlungen){
    if(z.weg === 'bank') f.bank += z.betrag;
    else if(z.weg === 'vorgestreckt'){ const e = erstattet(z); f.erst += e; f.vor += vorTeil(z) - e; f.ek += z.eigen || 0; }
    else f.ek += z.betrag;
  }
  for(const k in f) f[k] = r2(f[k]);
  f.fk = r2(f.bank + f.erst); f.ekGesamt = r2(f.ek + f.vor); f.gesamt = r2(f.fk + f.ekGesamt); return f;
}
function firmaZahlen(id){
  const rs = D.rechnungen.filter(r => r.firmaId === id), ids = new Set(rs.map(r => r.id));
  const f = finanz(D.zahlungen.filter(z => ids.has(z.rechnungId)));
  return { ...f, rs, berechnet: sum(rs, zahlbetrag), offen: sum(rs, offenVon), auftrag: sum(D.angebote.filter(a => a.firmaId === id && a.status === 'beauftragt'), a => a.betrag),
    /* alle Angebote außer den abgesagten */
    angebot: sum(D.angebote.filter(a => a.firmaId === id && a.status !== 'abgelehnt'), a => a.betrag) };
}
const abgerechnet = a => sum(D.rechnungen.filter(r => r.angebotId === a.id), r => r.betrag);
function massnahmeZahlen(m){
  const rs = D.rechnungen.filter(r => r.massnahmeId === m.id), as = D.angebote.filter(a => a.massnahmeId === m.id);
  return { rs, as, berechnet: sum(rs, zahlbetrag), bezahlt: sum(rs, bezahltVon), auftrag: sum(as.filter(a => a.status === 'beauftragt'), a => a.betrag) };
}
/* Firmen wiederfinden */
const normName = s => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').replace(/\b(gmbh|co|kg|ohg|ag|ev|ug|haftungsbeschränkt|inh|inhaber|und|gbr|mbh)\b/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const normIban = s => String(s || '').replace(/\s/g, '').toUpperCase();
function findeFirma(x){
  if(!x) return null; const iban = normIban(x.iban), mail = String(x.email || '').toLowerCase().trim(), n = normName(x.name).trim();
  return D.firmen.find(f => n && normName(f.name).trim() === n) || D.firmen.find(f => iban.length > 14 && normIban(f.iban) === iban) || D.firmen.find(f => mail && String(f.email || '').toLowerCase() === mail)
    || D.firmen.find(f => { const a = normName(f.name), b = ' ' + n + ' '; return n.length > 4 && a.trim().length > 4 && (a.includes(b) || b.includes(a)); }) || null;
}

/* Automatische Hinweise, die man von Hand abhaken darf. Alles andere (Rechnung bezahlen, Auftrag einreichen …)
   verschwindet von selbst, sobald es erledigt ist. Der Schlüssel enthält den Titel samt Betrag:
   Ändert sich der Betrag, erscheint der Hinweis wieder. */
const ABHAKBAR = /über Angebot abgerechnet|über Schätzung|beleg fehlt|Zu viel bezahlt|Bescheinigung für|Nachweise für|Förderfrist|-Antrag \d{4} stellen/;
const punktKey = p => [p.a, p.id, p.titel].join('|');
const abgehakt = p => !!SET?.abgehakt?.[punktKey(p)];
const ueberAngebotOk = a => Object.keys(SET?.abgehakt || {}).includes(['angebot', a.id, `${eur(r2(abgerechnet(a) - a.betrag))} über Angebot abgerechnet`].join('|'));

/* Überweisungen eines Auszahlungsauftrags, zusammengefasst je IBAN.
   Vorgestreckte Beträge gehen aufs Referenzkonto, alles andere an die IBAN der Firma. */
const REF = 'Überweisen auf Referenzkonto';
const ibanFmt = s => normIban(s).replace(/(.{4})(?=.)/g, '$1 ');
function ibanOk(s){ const x = normIban(s); if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(x) || (x.startsWith('DE') && x.length !== 22)) return false; let r = 0; for(const c of x.slice(4) + x.slice(0, 4)) for(const z of String(parseInt(c, 36))) r = (r * 10 + +z) % 97; return r === 1; }
function ueberweisungen(a){
  const G = new Map();
  for(const p of a.positionen || []){ const r = byId('rechnungen', p.rechnungId), f = byId('firmen', r?.firmaId), ref = p.art === 'vorgestreckt', iban = normIban(ref ? SET.refIban : f?.iban), key = ref ? 'ref' : iban || 'ohne' + f?.id;
    if(!G.has(key)) G.set(key, { ref, iban, namen:new Set(), firmaId:f?.id, pos:[], betrag:0 });
    const g = G.get(key); g.namen.add(ref ? REF : f?.name || '(ohne Firma)'); g.pos.push({ p, r, f, z:byId('zahlungen', p.zahlungId) }); g.betrag = r2(g.betrag + p.betrag); }
  return [...G.values()].map(g => ({ ...g, name:[...g.namen].join(', ') })).sort((x, y) => x.ref - y.ref || x.name.localeCompare(y.name, 'de'));
}
/* Was fehlt, damit die Unterlagen für die Bank vollständig sind? */
function auftragFehlt(a){ const X = []; for(const g of ueberweisungen(a)){ if(!g.ref && !g.iban) X.push(`IBAN von ${g.name}`); else if(!g.ref && !ibanOk(g.iban)) X.push(`gültige IBAN von ${g.name} (Prüfziffer stimmt nicht)`); for(const { r, f, z } of g.pos){ const n = `${f?.name || ''}${r?.rnr ? ', Nr. ' + r.rnr : ''}`; if(!r?.dateien?.length) X.push(`Rechnung ${n}`); if(z && !z.dateien?.length) X.push(`Zahlungsnachweis ${n}`); } } return [...new Set(X)]; }

/* Offene Punkte: automatisch aus den Daten + eigene Einträge */
function offenePunkte(){
  const P = [], add = (lvl, titel, sub, a, id, datum, mail) => P.push({ lvl, titel, sub, a, id, datum: datum || '', mail });
  for(const e of D.eingang) add('warn', 'Beleg noch nicht übernommen', (e.dateien || []).map(d => d.name).join(', '), 'eingang', e.id, '');
  for(const r of D.rechnungen){
    const o = offenVon(r), n = firmaName(r.firmaId) + (r.rnr ? ' · Nr. ' + r.rnr : '');
    if(o > 0.004){
      const t = r.faellig ? tageBis(r.faellig) : null;
      const skonto = r.skontoBis && tageBis(r.skontoBis) >= 0 && r.skontoProzent;
      if(t !== null && t < 0) add('bad', `Rechnung überfällig: ${eur(o)}`, `${n} · fällig seit ${dDE(r.faellig)}`, 'rechnung', r.id, r.faellig);
      else add('warn', `Rechnung bezahlen: ${eur(o)}`, n + (r.weg === 'geteilt' && bankOffen(r) ? ` · du ${eur(selbstOffen(r))}, Bank ${eur(bankOffen(r))}` : '') + (r.faellig ? ` · fällig ${dDE(r.faellig)}` : '') + (skonto ? ` · ${fmt(r.skontoProzent)} % Skonto bis ${dDE(r.skontoBis)}` : ''), 'rechnung', r.id, skonto ? r.skontoBis : r.faellig);
      if(!r.weg) add('warn', 'Festlegen, wie bezahlt wird (EK oder Bank)', n, 'rechnung', r.id, '');
    } else if(o < -0.004) add('warn', r.art === 'gutschrift' ? `Gutschrift noch nicht erhalten: ${eur(-o)}` : `Zu viel bezahlt: ${eur(-o)}`, n, 'rechnung', r.id, r.faellig);
    if(wegKonflikt(r)) add('warn', 'Bezahlweg prüfen: Rechnung und Zahlung passen nicht zusammen', n, 'rechnung', r.id, '');
    if(!r.dateien?.length) add('info', 'Rechnungsbeleg fehlt', n, 'rechnung', r.id, '', { typ:'rechnung', firmaId:r.firmaId, rechnungId:r.id });
    for(const z of zahlungenVon(r)) if(z.weg !== 'bank' && !z.dateien?.length && !z.keinBeleg) add('info', `Zahlungsbeleg fehlt: ${eur(z.betrag)}`, `${n} · gezahlt ${dDE(z.datum)}`, 'zahlung', z.id, '');
  }
  const k = kandidaten(); if(k.length) add('warn', `In Auszahlungsauftrag aufnehmen: ${eur(sum(k, p => p.betrag))}`, `${k.length} ${k.length === 1 ? 'Position' : 'Positionen'} warten`, 'auftragNeu', '', '');
  for(const a of D.auftraege){
    if(a.status === 'entwurf') add('warn', `${a.nr} bei der Bank einreichen: ${eur(auftragSumme(a))}`, 'Auszahlungsauftrag ist noch ein Entwurf', 'auftrag', a.id, '');
    if(a.status === 'eingereicht') add(tageBis(a.eingereichtAm) < -14 ? 'bad' : 'info', `Auf Auszahlung warten: ${eur(auftragSumme(a))}`, `${a.nr} · eingereicht ${dDE(a.eingereichtAm)}`, 'auftrag', a.id, '');
  }
  for(const a of D.angebote){
    if(a.status === 'offen'){ const t = a.gueltigBis ? tageBis(a.gueltigBis) : null; add(t !== null && t < 0 ? 'bad' : 'warn', t !== null && t < 0 ? 'Angebot abgelaufen' : 'Über Angebot entscheiden', `${firmaName(a.firmaId)} · ${eur(a.betrag)}${a.gueltigBis ? ' · gültig bis ' + dDE(a.gueltigBis) : ''}`, 'angebot', a.id, a.gueltigBis, { typ:'angebot', firmaId:a.firmaId, angebotId:a.id }); }
    if(a.status === 'beauftragt'){ const d = r2(abgerechnet(a) - a.betrag); if(d > 0.5) add('warn', `${eur(d)} über Angebot abgerechnet`, `${firmaName(a.firmaId)} · Angebot ${eur(a.betrag)}`, 'angebot', a.id, ''); }
  }
  for(const f of D.foerderungen) for(const t of f.teile){ const n = `${firmaName(f.firmaId)} · ${f.name || FKAT[f.kat]}`;
    if(f.programm !== 'steuer' && !t.beantragt && !t.ausgezahlt){ const auftrag = D.angebote.some(a => a.firmaId === f.firmaId && a.status === 'beauftragt'); add(auftrag ? 'bad' : 'warn', `${PROG[f.programm].n}-Antrag ${t.jahr} stellen`, n + (auftrag ? ' · schon beauftragt: Hängt der Vertrag an der Förderzusage?' : ' · vor Beginn der Arbeiten'), 'foerder', f.id, t.jahr > +today().slice(0,4) ? t.jahr + '-01-01' : today()); }
    if(t.frist && !t.ausgezahlt && tageBis(t.frist) <= 90) add(tageBis(t.frist) < 0 ? 'bad' : 'warn', 'Förderfrist beachten', `${n} · ${dDE(t.frist)}`, 'foerder', f.id, t.frist);
    if(!t.nachweis && !t.ausgezahlt && D.rechnungen.some(r => r.firmaId === f.firmaId && (r.art === 'schluss' || r.art === 'rechnung'))) add('info', f.programm === 'steuer' ? 'Bescheinigung für den Steuerbonus anfordern' : 'Nachweise für die Förderung anfordern', n, 'foerder', f.id, '', { typ:'nachweis', firmaId:f.firmaId }); }
  for(const s of D.schaetzungen){ const z = schaetzZahlen(s), d = r2(z.ist - s.betrag); if(d > .5 && !z.beauftragt) add('warn', `${eur(d)} über Schätzung`, `#${s.name} · geschätzt ${eur(s.betrag)}`, 'schaetzung', s.id, ''); }
  for(const p of D.punkte) if(!p.erledigtAm) P.push({ lvl: p.faellig && tageBis(p.faellig) < 0 ? 'bad' : 'warn', titel:p.titel, sub:[p.firmaId && firmaName(p.firmaId), p.faellig && 'bis ' + dDE(p.faellig), p.notiz].filter(Boolean).join(' · '), a:'punkt', id:p.id, datum:p.faellig || '', eigen:true, mail:p.firmaId ? { typ:'frei', firmaId:p.firmaId, punkt:p.titel } : null });
  const w = { bad:0, warn:1, info:2 };
  for(const p of P) p.hakbar = !p.eigen && ABHAKBAR.test(p.titel);
  return P.filter(p => !(p.hakbar && abgehakt(p))).sort((a, b) => w[a.lvl] - w[b.lvl] || (a.datum || '9').localeCompare(b.datum || '9'));
}

/* Zeitstrahl */
const ZTYP = { angebot:['Angebote','#6B5BA8'], rechnung:['Rechnungen','#2F5FA7'], zahlung:['Zahlungen','#1F7A6D'], auszahlung:['Bank','#0F7C82'], foerder:['Förderung','#8A5A9E'], bau:['Baufortschritt','#B3661E'], sonst:['Sonstiges','#6B7280'] };
function zeitstrahl(){
  const E = [], add = (datum, typ, t, sub, a, id, firmaId, dateien) => { if(datum) E.push({ datum, typ, t, sub, a, id, firmaId, dateien }); };
  for(const a of D.angebote){ const n = firmaName(a.firmaId); add(a.datum, 'angebot', `Angebot von ${n}`, eur(a.betrag), 'angebot', a.id, a.firmaId); if(a.status === 'beauftragt') add(a.entschiedenAm, 'angebot', `${n} beauftragt`, eur(a.betrag), 'angebot', a.id, a.firmaId); if(a.status === 'abgelehnt') add(a.entschiedenAm, 'angebot', `Angebot von ${n} abgesagt`, eur(a.betrag), 'angebot', a.id, a.firmaId); }
  for(const r of D.rechnungen){ const n = firmaName(r.firmaId); add(r.datum, 'rechnung', `${RARTEN[r.art] || 'Rechnung'} von ${n}`, eur(zahlbetrag(r)) + (r.beschreibung ? ' · ' + r.beschreibung : ''), 'rechnung', r.id, r.firmaId); if(r.faellig && r.faellig >= today() && offenVon(r) > 0.004) add(r.faellig, 'rechnung', `Rechnung von ${n} fällig`, eur(offenVon(r)), 'rechnung', r.id, r.firmaId); }
  for(const z of D.zahlungen){ const r = byId('rechnungen', z.rechnungId); add(z.datum, 'zahlung', `Zahlung an ${firmaName(r?.firmaId)}`, `${eur(z.betrag)} · ${WEGE[z.weg]?.n || ''}${z.eigen ? ` (${eur(vorTeil(z))}), Rest Eigenkapital` : ''}`, 'zahlung', z.id, r?.firmaId); }
  for(const a of D.auftraege){ if(a.status !== 'entwurf') add(a.eingereichtAm, 'auszahlung', `Auszahlungsauftrag ${a.nr} eingereicht`, eur(auftragSumme(a)), 'auftrag', a.id); if(a.status === 'ausgezahlt') add(a.ausgezahltAm, 'auszahlung', `Bank hat ${a.nr} ausgezahlt`, eur(auftragSumme(a)), 'auftrag', a.id); }
  for(const f of D.foerderungen) for(const x of f.teile) for(const [k, t] of [['beantragt','beantragt'],['bewilligt','bewilligt'],['ausgezahlt','erhalten']]) add(x[k], 'foerder', `${PROG[f.programm].l} ${t}`, firmaName(f.firmaId) + (x.betrag && k !== 'beantragt' ? ' · ' + eur(x.betrag) : ''), 'foerder', f.id, f.firmaId);
  for(const p of D.punkte){ if(p.erledigtAm) add(p.erledigtAm, 'sonst', `Erledigt: ${p.titel}`, p.firmaId ? firmaName(p.firmaId) : '', 'punkt', p.id, p.firmaId); else if(p.faellig && p.faellig >= today()) add(p.faellig, 'sonst', `Geplant: ${p.titel}`, p.firmaId ? firmaName(p.firmaId) : '', 'punkt', p.id, p.firmaId); }
  for(const e of D.ereignisse) add(e.datum, e.typ || 'bau', e.titel, [e.firmaId && firmaName(e.firmaId), e.notiz].filter(Boolean).join(' · '), 'ereignis', e.id, e.firmaId, e.dateien);
  return E.sort((a, b) => b.datum.localeCompare(a.datum));
}
