/* =====================================================================
   PDF: Gesamtausdruck und Aufstellung zum Auszahlungsauftrag
   ===================================================================== */
async function pdfBau(titel){
  const { PDFDocument, StandardFonts, rgb } = PDFLib, doc = await PDFDocument.create(); doc.setTitle(pdfSafe(titel)); doc.setCreator('Sanierungskosten');
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), W = 595.28, H = 841.89, R = 40, grau = rgb(.36,.39,.43), pri = rgb(.06,.37,.39), hell = rgb(.95,.96,.97);
  let pg = null, y = 0;
  const b = { doc, get y(){ return y; },
    fit(s, g, f, max){ s = pdfSafe(s); if(f.widthOfTextAtSize(s, g) <= max) return s; while(s.length > 1 && f.widthOfTextAtSize(s + '…', g) > max) s = s.slice(0, -1); return s + '…'; },
    txt(p, s, x, yy, g = 10, f = font, c = rgb(0,0,0)){ p.drawText(pdfSafe(s), { x, y:yy, size:g, font:f, color:c }); },
    seite(){ pg = doc.addPage([W, H]); y = H - 50; return pg; }, platz(h){ if(!pg || y - h < 50) b.seite(); },
    h1(s){ b.platz(40); b.txt(pg, s, R, y - 18, 20, bold, pri); y -= 34; }, h2(s){ b.platz(60); y -= 12; b.txt(pg, s, R, y - 12, 13, bold, pri); y -= 24; },
    p(s, g = 10, c = grau){ for(const z of String(s).split('\n')){ let line = ''; for(const w of z.split(' ')){ if(font.widthOfTextAtSize(pdfSafe(line + w), g) > W - 2*R){ b.platz(g + 4); b.txt(pg, line, R, y - g, g, font, c); y -= g + 4; line = ''; } line += w + ' '; } b.platz(g + 4); b.txt(pg, line, R, y - g, g, font, c); y -= g + 4; } },
    /* spalten: [Titel, Breitenanteil, rechtsbündig] */
    tab(sp, zeilen, summe){ const ges = sp.reduce((s, c) => s + c[1], 0), br = sp.map(c => c[1] / ges * (W - 2*R));
      const zeile = (z, f, bg) => { if(bg) pg.drawRectangle({ x:R, y:y - 16, width:W - 2*R, height:16, color:bg }); let x = R; z.forEach((v, i) => { const t = b.fit(v ?? '', 8.5, f, br[i] - 6); b.txt(pg, t, sp[i][2] ? x + br[i] - 3 - f.widthOfTextAtSize(t, 8.5) : x + 3, y - 11, 8.5, f); x += br[i]; }); y -= 16; };
      const kopf = () => zeile(sp.map(c => c[0]), bold, hell); b.platz(40); kopf(); for(const z of zeilen){ if(y - 16 < 50){ b.seite(); kopf(); } zeile(z, font); pg.drawLine({ start:{ x:R, y }, end:{ x:W - R, y }, thickness:.4, color:rgb(.87,.88,.9) }); } if(!zeilen.length){ b.txt(pg, 'keine Einträge', R + 3, y - 11, 8.5, font, grau); y -= 16; } if(summe){ b.platz(18); zeile(summe, bold, hell); } y -= 8; },
    async belege(kopf, sub, dateien){ for(const [i, d] of (dateien || []).entries()){ const teil = dateien.length > 1 ? ` · Datei ${i + 1}/${dateien.length}` : '';
      const band = (p, s) => { p.drawRectangle({ x:0, y:H - 46, width:W, height:46, color:hell }); p.drawRectangle({ x:0, y:H - 46, width:6, height:46, color:pri }); b.txt(p, b.fit(kopf, 13, bold, W - 60), 24, H - 21, 13, bold); b.txt(p, b.fit(sub + teil + s, 8.5, font, W - 60), 24, H - 36, 8.5, font, grau); };
      const pass = (w, h) => { const s = Math.min((W - 40) / w, (H - 86) / h); return { x:(W - w*s)/2, y:H - 56 - h*s, width:w*s, height:h*s }; };
      try { const f = await store.getFile(d.fileId); if(!f) throw new Error('Datei fehlt');
        if(/pdf/.test(f.type)){ const src = await PDFDocument.load(f.data, { ignoreEncryption:true }); if(src.isEncrypted) throw new Error('Die PDF-Datei ist geschützt und kann nicht eingebunden werden.'); const n = src.getPageCount(), em = await doc.embedPdf(src, src.getPageIndices()); em.forEach((e, k) => { const p = doc.addPage([W, H]); band(p, n > 1 ? ` · Seite ${k + 1}/${n}` : ''); p.drawPage(e, pass(e.width, e.height)); }); }
        else { const img = /png/.test(f.type) ? await doc.embedPng(f.data) : await doc.embedJpg(f.data), p = doc.addPage([W, H]); band(p, ''); p.drawImage(img, pass(img.width, img.height)); }
      } catch(e){ const p = doc.addPage([W, H]); band(p, ''); b.txt(p, 'Beleg konnte nicht eingebunden werden: ' + d.name, 40, H - 90, 11, bold); b.txt(p, b.fit(e.message, 9, font, W - 80), 40, H - 108, 9, font, grau); } pg = null; } },
    async fertig(name){ const P = doc.getPages(); P.forEach((p, i) => { const s = `${pdfSafe(titel)} · Seite ${i + 1} von ${P.length}`; p.drawText(s, { x:W - R - font.widthOfTextAtSize(s, 7.5), y:18, size:7.5, font, color:grau }); }); return new File([await doc.save()], name, { type:'application/pdf' }); } };
  b.seite(); return b;
}
async function auftragPdf(a){
  const b = await pdfBau(`Auszahlungsauftrag ${a.nr}`), U = ueberweisungen(a); b.h1(`Auszahlungsauftrag ${a.nr}`);
  b.p([SET.absender, SET.adresse && 'Objekt: ' + SET.adresse, SET.bank && 'Bank: ' + SET.bank, SET.darlehen && 'Darlehen: ' + SET.darlehen, 'Datum: ' + dDE(a.datum)].filter(Boolean).join('\n')); if(a.notiz) b.p(a.notiz);
  b.h2('Überweisungen'); b.tab([['Empfänger',40],['IBAN',38],['Betrag',18,1]], U.map(g => [g.name, g.iban ? ibanFmt(g.iban) : g.ref ? 'wie bei der Bank hinterlegt' : 'bitte ergänzen', eur(g.betrag)]), ['Gesamt','',eur(auftragSumme(a))]);
  for(const g of U){ b.h2(g.ref ? `${REF}: ${eur(g.betrag)}` : `${g.name}: ${eur(g.betrag)}`); b.p(g.ref ? `Diese Rechnungen habe ich bereits bezahlt.${g.pos.every(x => x.z?.dateien?.length) ? ' Die Zahlungsnachweise liegen bei.' : ''}${g.iban ? '\nIBAN ' + ibanFmt(g.iban) : ''}` : g.iban ? 'IBAN ' + ibanFmt(g.iban) : 'IBAN bitte ergänzen'); 
    b.tab(g.ref ? [['Firma',30],['Rechnung',18],['vom',13],['Bezahlt am',13],['Rechnungsbetrag',18,1],['Auszahlung',16,1]] : [['Rechnung',34],['vom',16],['Rechnungsbetrag',24,1],['Auszahlung',20,1]], g.pos.map(({ p, r, f, z }) => g.ref ? [f?.name, r.rnr || r.nr, dDE(r.datum), dDE(z?.datum), eur(zahlbetrag(r)), eur(p.betrag)] : [(g.namen.size > 1 ? f?.name + ' · ' : '') + (r.rnr || r.nr), dDE(r.datum), eur(zahlbetrag(r)), eur(p.betrag)]), g.ref ? ['Summe','','','','',eur(g.betrag)] : ['Summe','','',eur(g.betrag)]); }
  /* Anlagen: jede Rechnung einmal, direkt dahinter der Zahlungsnachweis */
  const drin = new Set();
  for(const g of U) for(const { p, r, f, z } of g.pos){ const k = `${f?.name || ''} · Rechnung ${r.rnr || r.nr}`, ziel = g.ref ? REF : 'IBAN ' + ibanFmt(g.iban); if(!drin.has(r.id)){ drin.add(r.id); await b.belege(k, `${a.nr} · Auszahlung ${eur(p.betrag)} · ${ziel}`, r.dateien); } if(z) await b.belege(k, `${a.nr} · Nachweis der Zahlung vom ${dDE(z.datum)} über ${eur(z.betrag)} · ${REF}`, z.dateien); }
  return b.fertig(`Auszahlungsauftrag_${a.nr}.pdf`);
}
A.auftragPdf = async el => { const a = byId('auftraege', el.dataset.id), x = auftragFehlt(a); if(x.length && !confirm(`Es fehlt noch:\n- ${x.join('\n- ')}\n\nPDF trotzdem erstellen?`)) return; toast('PDF wird erstellt …', 20000); const f = await auftragPdf(a); toast('PDF ist fertig'); zeigeFertig(f); };
/* eigener Tipp nötig, weil iPhone und iPad das Teilen-Menü nur direkt nach einem Tippen öffnen */
function zeigeFertig(f){ openModal({ render: () => ({ title:'PDF ist fertig', body:`<div class="card row jb"><b>${esc(f.name)}</b><span class="mut small">${groesse(f.size)}</span></div>`, foot: knopf('pdfTeilen','Teilen / Laden','pri') }) }, { f }); }
A.pdfTeilen = () => teilen([F.f]);
const groesse = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB';

async function gesamtPdf(mitBelegen = true){
  const b = await pdfBau(`${SET.projekt} – Gesamtausdruck`), f = finanz(), P = foerderplan(), e2 = n => eur(n); b.h1(SET.projekt); b.p(`Gesamtausdruck vom ${zeit(nowIso())}${SET.adresse ? '\n' + SET.adresse : ''}`);
  b.h2('Überblick'); b.tab([['',60],['Betrag',40,1]], [['Bisher bezahlt', e2(f.gesamt)], ['davon Kredit (von der Bank gezahlt oder erstattet)', e2(f.fk)], ['davon Eigenkapital', e2(f.ek)], ['davon Eigenkapital vorgestreckt, noch nicht erstattet', e2(f.vor)], ['Offene Rechnungen', e2(sum(D.rechnungen, offenVon))], ['Beauftragt', e2(sum(D.angebote.filter(a => a.status === 'beauftragt'), a => a.betrag))], ...(SET.budget ? [['Budget', e2(SET.budget)]] : []), ...(SET.kredit ? [['Kreditsumme', e2(SET.kredit)]] : []), ['Förderung, höchstens möglich', e2(P.summe)], ['Förderung erhalten', e2(fErhalten())]]);
  b.h2('Firmen'); const Z = nameSort(D.firmen).map(x => [x, firmaZahlen(x.id)]), s = k => e2(sum(Z, z => z[1][k])); b.tab([['Firma',26],['Angebote',15,1],['Abgerechnet',15,1],['Bezahlt',15,1],['Offen',14,1],['Kredit',14,1],['EK',14,1],['EK vorgestr.',14,1]], Z.map(([x, z]) => [x.name, e2(z.angebot), e2(z.berechnet), e2(z.gesamt), e2(z.offen), e2(z.fk), e2(z.ek), e2(z.vor)]), ['Gesamt', s('angebot'), s('berechnet'), s('gesamt'), s('offen'), s('fk'), s('ek'), s('vor')]);
  b.tab([['Firma',26],['Ansprechpartner',18],['Telefon',16],['E-Mail',24],['Adresse',28]], nameSort(D.firmen).map(x => [x.name, x.ansprech, x.telefon, x.email, [x.strasse, x.plz, x.ort].filter(Boolean).join(' ')]));
  const R = [...D.rechnungen].sort((a, c) => -nachDatum(a, c)); b.h2('Rechnungen'); b.tab([['Intern',9],['Firma',24],['Nummer',15],['Datum',12],['Beschreibung',24],['Betrag',14,1],['Offen',13,1]], R.map(r => [r.nr, firmaName(r.firmaId), r.rnr, dDE(r.datum), r.beschreibung, e2(zahlbetrag(r)), e2(offenVon(r))]), ['Summe','','','','',e2(sum(R, zahlbetrag)),e2(sum(R, offenVon))]);
  const ZZ = [...D.zahlungen].sort((a, c) => -nachDatum(a, c)); b.h2('Zahlungen'); b.tab([['Nr.',9],['Datum',12],['Firma',28],['Rechnung',16],['Bezahlt über',30],['Betrag',15,1]], ZZ.map(z => { const r = byId('rechnungen', z.rechnungId); return [z.nr, dDE(z.datum), firmaName(r?.firmaId), r?.rnr || r?.nr, (z.eigen ? `EK ${fmt(z.eigen)} / vorgestr. ${fmt(vorTeil(z))}` : WEGE[z.weg]?.n) + (z.weg === 'vorgestreckt' && erstattet(z) >= vorTeil(z) - .004 ? ' (erstattet)' : ''), e2(z.betrag)]; }), ['Summe','','','','',e2(sum(ZZ, z => z.betrag))]);
  b.h2('Auszahlungsaufträge'); b.tab([['Nr.',12],['Datum',14],['Status',16],['Eingereicht',14],['Ausgezahlt',14],['Positionen',12,1],['Betrag',16,1]], D.auftraege.map(a => [a.nr, dDE(a.datum), AZSTATUS[a.status][0], dDE(a.eingereichtAm), dDE(a.ausgezahltAm), String(a.positionen.length), e2(auftragSumme(a))]));
  b.h2('Angebote'); b.tab([['Nr.',9],['Firma',26],['Datum',12],['Beschreibung',26],['Status',14],['Betrag',15,1]], D.angebote.map(a => [a.nr, firmaName(a.firmaId), dDE(a.datum), a.beschreibung, ASTATUS[a.status][0], e2(a.betrag)]));
  if(D.schaetzungen.length){ b.h2('Eigene Schätzungen'); b.tab([['Name',34],['Geschätzt',16,1],['Angebot',16,1],['Abgerechnet',16,1],['Abweichung',16,1]], nameSort(D.schaetzungen).map(x => { const z = schaetzZahlen(x); return [x.name, e2(x.betrag), z.angebot === null ? '' : e2(z.angebot), e2(z.ist), e2(z.ist - x.betrag)]; })); }
  b.h2('Förderung'); b.tab([['Firma',24],['Programm',20],['Jahr',8],['Kosten',15,1],['Höchstens',15,1],['Stand',20]], D.foerderungen.flatMap(x => x.teile.map((t, i) => [firmaName(x.firmaId), PROG[x.programm].l, String(t.jahr), e2(t.kosten), e2(P.vonTeil(x, i)), fStatus(x, t)[0]])));
  if(D.massnahmen.length){ b.h2('Sanierungsfahrplan'); b.tab([['Paket',8],['Maßnahme',34],['iSFP',15,1],['Beauftragt',15,1],['Bezahlt',15,1],['Status',11]], D.massnahmen.map(m => { const z = massnahmeZahlen(m); return [m.paket || '', m.name, e2(m.kosten), e2(z.auftrag), e2(z.bezahlt), MSTATUS[m.status]].map(String); })); }
  b.h2('Offene Punkte'); b.tab([['Was',44],['Details',56]], offenePunkte().map(p => [p.titel, p.sub]));
  b.h2('Zeitstrahl'); b.tab([['Datum',12],['Ereignis',44],['Details',44]], zeitstrahl().map(e => [dDE(e.datum), e.t, e.sub]));
  if(mitBelegen){ for(const r of R){ await b.belege(`${r.nr} · ${firmaName(r.firmaId)}`, `Rechnung ${r.rnr || ''} vom ${dDE(r.datum)} · ${e2(r.betrag)}`, r.dateien); for(const z of zahlungenVon(r)) await b.belege(`${r.nr} / ${z.nr} · ${firmaName(r.firmaId)}`, `Zahlungsbeleg vom ${dDE(z.datum)} · ${e2(z.betrag)}`, z.dateien); } for(const a of D.angebote) await b.belege(`${a.nr} · ${firmaName(a.firmaId)}`, `Angebot vom ${dDE(a.datum)} · ${e2(a.betrag)}`, a.dateien); for(const e of D.ereignisse) await b.belege(e.titel, `Ereignis vom ${dDE(e.datum)}`, e.dateien); await b.belege('Sanierungsfahrplan', dDE(SET.isfp?.datum), SET.isfp?.dateien); }
  return b.fertig(`Sanierung_Gesamtausdruck.pdf`);
}
A.gesamtPdf = async () => { toast('Gesamtausdruck wird erstellt …', 30000); const f = await gesamtPdf(true); toast('Fertig'); zeigeFertig(f); };
