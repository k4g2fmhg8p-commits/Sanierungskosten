/* =====================================================================
   Dokument-Scanner: Foto aufnehmen, Papierränder erkennen, Ecken von Hand
   nachziehen, perspektivisch begradigen, als „Scan“ aufhellen und alle
   Seiten zu EINER PDF zusammenfassen. Läuft ganz im Browser.
   ===================================================================== */
const SCAN_MAX = 3000, SCAN_AUS = 2200;     // Arbeitsgröße der Quelle / längste Seite des Ergebnisses
const SC = { seiten:[] };                   // Seiten des laufenden Scans: { blob, url, w, h }

A.scanStart = async () => { await closeModal(true); SC.seiten.forEach(s => URL.revokeObjectURL(s.url)); SC.seiten = []; await scanFoto(); };
async function scanFoto(){
  const [f] = await pickFiles('image/*', false, true); if(!f){ if(SC.seiten.length) scanListe(); return; }
  toast('Bild wird vorbereitet …', 20000);
  let bmp; try { bmp = await createImageBitmap(f, { imageOrientation:'from-image' }); } catch(_){ bmp = await createImageBitmap(f); }
  const k = Math.min(1, SCAN_MAX / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  document.getElementById('toast').style.display = 'none'; scanEditor(c);
}

/* ---------- Ränder erkennen ---------- */
/* Verkleinern, Graustufen, Otsu-Schwelle, größte helle Fläche = Papier, deren äußerste Punkte = Ecken.
   Ergebnis in Anteilen 0..1: [oben links, oben rechts, unten rechts, unten links]. */
function scanEcken(src){
  const k = 360 / Math.max(src.width, src.height), w = Math.max(8, Math.round(src.width * k)), h = Math.max(8, Math.round(src.height * k)), c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently:true }); x.filter = 'blur(2px)'; x.drawImage(src, 0, 0, w, h); const px = x.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h), hist = new Array(256).fill(0);
  for(let i = 0; i < w * h; i++){ const v = (px[i*4] * 299 + px[i*4+1] * 587 + px[i*4+2] * 114) / 1000 | 0; g[i] = v; hist[v]++; }
  let sumAll = 0; for(let i = 0; i < 256; i++) sumAll += i * hist[i]; let wB = 0, sB = 0, best = 0, th = 128;
  for(let t = 0; t < 256; t++){ wB += hist[t]; if(!wB) continue; const wF = w * h - wB; if(!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sumAll - sB) / wF, v = wB * wF * (mB - mF) ** 2; if(v > best){ best = v; th = t; } }
  const lab = new Int32Array(w * h).fill(-1); let bestN = 0, bestId = -1; const st = [];
  for(let s = 0; s < w * h; s++){ if(g[s] <= th || lab[s] >= 0) continue; let n = 0; lab[s] = s; st.push(s);
    while(st.length){ const p = st.pop(); n++; const px0 = p % w, py0 = p / w | 0; for(const q of [px0 > 0 ? p - 1 : -1, px0 < w - 1 ? p + 1 : -1, py0 > 0 ? p - w : -1, py0 < h - 1 ? p + w : -1]) if(q >= 0 && lab[q] < 0 && g[q] > th){ lab[q] = s; st.push(q); } }
    if(n > bestN){ bestN = n; bestId = s; } }
  const voll = [[0, 0], [1, 0], [1, 1], [0, 1]];
  if(bestN < w * h * .15 || bestN > w * h * .97) return { ecken:voll, erkannt:false };
  let tl = [1e9, 0, 0], tr = [-1e9, 0, 0], br = [-1e9, 0, 0], bl = [1e9, 0, 0];
  for(let p = 0; p < w * h; p++) if(lab[p] === bestId){ const X = p % w, Y = p / w | 0;
    if(X + Y < tl[0]) tl = [X + Y, X, Y]; if(X + Y > br[0]) br = [X + Y, X, Y]; if(X - Y > tr[0]) tr = [X - Y, X, Y]; if(X - Y < bl[0]) bl = [X - Y, X, Y]; }
  const e = [tl, tr, br, bl].map(([, X, Y]) => [X / (w - 1), Y / (h - 1)]);
  return flaeche(e) < .12 ? { ecken:voll, erkannt:false } : { ecken:e, erkannt:true };
}
const flaeche = e => Math.abs(e.reduce((s, [x, y], i) => { const [x2, y2] = e[(i + 1) % 4]; return s + x * y2 - x2 * y; }, 0)) / 2;

/* ---------- Begradigen ---------- */
/* Wahres Seitenverhältnis aus der Perspektive schätzen (Zhang & He, Whiteboard-Scanning), Bildmitte als Hauptpunkt.
   Liegt es nahe an DIN A4, wird genau A4 genommen. null = Schätzung nicht möglich, dann gelten die Kantenlängen. */
function seitenverhaeltnis(P, w, h){
  const m = [P[0], P[1], P[3], P[2]].map(([x, y]) => [x - w / 2, y - h / 2, 1]), X = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]], S = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const k2 = S(X(m[0], m[3]), m[2]) / S(X(m[1], m[3]), m[2]), k3 = S(X(m[0], m[3]), m[1]) / S(X(m[2], m[3]), m[1]);
  const n2 = m[1].map((v, i) => k2 * v - m[0][i]), n3 = m[2].map((v, i) => k3 * v - m[0][i]), f2 = -(n2[0]*n3[0] + n2[1]*n3[1]) / (n2[2] * n3[2]);
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), roh = Math.max(d(P[0], P[1]), d(P[3], P[2])) / Math.max(d(P[0], P[3]), d(P[1], P[2]));
  let q = roh; if(isFinite(f2) && f2 > 0 && Math.abs(n2[2] - 1) + Math.abs(n3[2] - 1) > .02){ const r = Math.sqrt((n2[0]**2 + n2[1]**2) / f2 + n2[2]**2) / Math.sqrt((n3[0]**2 + n3[1]**2) / f2 + n3[2]**2); if(isFinite(r) && r > roh / 2 && r < roh * 2) q = r; }
  for(const a4 of [Math.SQRT1_2, Math.SQRT2]) if(Math.abs(q / a4 - 1) < .07) return a4;
  return q === roh ? null : q;
}
function homographie(von, nach){        // löst die 8 Unbekannten für 4 Punktpaare
  const A = [], b = []; for(let i = 0; i < 4; i++){ const [x, y] = von[i], [u, v] = nach[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); }
  for(let c = 0; c < 8; c++){ let p = c; for(let r = c + 1; r < 8; r++) if(Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for(let r = 0; r < 8; r++) if(r !== c){ const f = A[r][c] / A[c][c]; for(let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
  return [...b.map((v, i) => v / A[i][i]), 1];
}
function scanBegradigen(src, ecken, modus){
  const P = ecken.map(([x, y]) => [x * (src.width - 1), y * (src.height - 1)]), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = Math.max(d(P[0], P[1]), d(P[3], P[2])), H = Math.max(d(P[0], P[3]), d(P[1], P[2])); const q = seitenverhaeltnis(P, src.width, src.height); if(q) H = W / q; const k = Math.min(1, SCAN_AUS / Math.max(W, H)); W = Math.max(50, Math.round(W * k)); H = Math.max(50, Math.round(H * k));
  const m = homographie([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], P), sd = src.getContext('2d', { willReadFrequently:true }).getImageData(0, 0, src.width, src.height).data, sw = src.width, sh = src.height;
  const out = document.createElement('canvas'); out.width = W; out.height = H; const ox = out.getContext('2d'), img = ox.createImageData(W, H), o = img.data;
  for(let y = 0; y < H; y++){ for(let x = 0; x < W; x++){ const z = m[6] * x + m[7] * y + 1, u = Math.min(sw - 1.001, Math.max(0, (m[0] * x + m[1] * y + m[2]) / z)), v = Math.min(sh - 1.001, Math.max(0, (m[3] * x + m[4] * y + m[5]) / z));
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, j = (y * W + x) * 4;
    for(let c = 0; c < 3; c++) o[j + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy; o[j + 3] = 255; } }
  ox.putImageData(img, 0, 0); if(modus !== 'farbe') scanAufhellen(out, modus); return out;
}
/* „Scan“: ungleichmäßige Beleuchtung herausrechnen, Papier weiß, Schrift dunkel. „grau“ ebenso, aber ohne Farbe. */
function scanAufhellen(c, modus){
  const W = c.width, H = c.height, x = c.getContext('2d', { willReadFrequently:true }), bw = Math.max(4, W >> 4), bh = Math.max(4, H >> 4), b = document.createElement('canvas'); b.width = bw; b.height = bh;
  const bx = b.getContext('2d', { willReadFrequently:true }); bx.filter = 'blur(3px)'; bx.drawImage(c, 0, 0, bw, bh);
  const big = document.createElement('canvas'); big.width = W; big.height = H; const gx = big.getContext('2d', { willReadFrequently:true }); gx.imageSmoothingQuality = 'high'; gx.drawImage(b, 0, 0, W, H);
  const bg = gx.getImageData(0, 0, W, H).data, img = x.getImageData(0, 0, W, H), d = img.data;
  for(let i = 0; i < d.length; i += 4){ const hell = (bg[i] + bg[i+1] + bg[i+2]) / 3 + 1;
    if(modus === 'grau'){ const v = (d[i] * .299 + d[i+1] * .587 + d[i+2] * .114) / hell; const t = Math.min(255, Math.max(0, (v - .18) / .74 * 255)); d[i] = d[i+1] = d[i+2] = t; }
    else for(let k = 0; k < 3; k++){ const v = d[i+k] / hell; d[i+k] = Math.min(255, Math.max(0, (v - .12) / .8 * 255)); } }
  x.putImageData(img, 0, 0);
}

/* ---------- Ecken nachziehen ---------- */
function scanEditor(src){
  const e = scanEcken(src);
  openModal({ scan:true, render: () => ({ title:`Seite ${SC.seiten.length + 1}: Ränder prüfen`, body:`<div class="stack">
    <p class="small mut" style="margin:0">${F.erkannt ? 'Ränder erkannt. Zieh die Ecken nach, falls etwas abgeschnitten ist.' : 'Ränder nicht sicher erkannt. Zieh die vier Ecken auf die Ecken des Belegs.'}</p>
    <div class="scbox" id="scbox"><canvas id="scv"></canvas><svg id="scs"></svg></div>
    <div class="row wrap">${knopf('scanDrehen','Drehen','sm')}${knopf('scanGanz','Ganzes Bild','sm')}${knopf('scanAuto','Ränder neu erkennen','sm')}</div>
    <div class="field"><span>Darstellung</span><div class="seg">${[['scan','Scan'],['grau','Schwarzweiß'],['farbe','Farbe']].map(([v, l]) => `<button type="button" class="${F.modus === v ? 'on' : ''}" data-a="scanModus" data-v="${v}">${l}</button>`).join('')}</div></div></div>`,
    foot: knopf('scanVerwerfen','Neu aufnehmen') + knopf('scanOk','Seite übernehmen','pri',{ einmal:'' }) }) }, { src, ecken:e.ecken, erkannt:e.erkannt, modus:syncMeta().scanModus || 'scan' });
  requestAnimationFrame(scanZeichnen);
}
const scanBild = () => { const c = document.getElementById('scv'), box = document.getElementById('scbox'); return { c, box, w:c?.clientWidth || 0, h:c?.clientHeight || 0 }; };
function scanZeichnen(){
  const { c } = scanBild(); if(!c || !F.src) return; const s = F.src, box = document.getElementById('scbox'), maxW = box.clientWidth, maxH = Math.min(innerHeight * .55, 640), k = Math.min(maxW / s.width, maxH / s.height);
  c.width = Math.round(s.width * k * (devicePixelRatio || 1)); c.height = Math.round(s.height * k * (devicePixelRatio || 1)); c.style.width = Math.round(s.width * k) + 'px'; c.style.height = Math.round(s.height * k) + 'px';
  c.getContext('2d').drawImage(s, 0, 0, c.width, c.height); scanRahmen();
}
function scanRahmen(){
  const { c } = scanBild(), svg = document.getElementById('scs'); if(!c || !svg) return; const w = c.clientWidth, h = c.clientHeight, P = F.ecken.map(([x, y]) => [x * w, y * h]);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.style.width = w + 'px'; svg.style.height = h + 'px';
  svg.innerHTML = `<path d="M0 0H${w}V${h}H0Z M${P.map(p => p.join(' ')).join(' L')}Z" fill="rgba(0,0,0,.45)" fill-rule="evenodd"/><polygon points="${P.map(p => p.join(',')).join(' ')}" fill="none" stroke="#14B8C0" stroke-width="2.5"/>` +
    P.map(([x, y], i) => `<g data-ecke="${i}" style="cursor:grab;touch-action:none"><circle cx="${x}" cy="${y}" r="26" fill="transparent"/><circle cx="${x}" cy="${y}" r="11" fill="rgba(20,184,192,.35)" stroke="#fff" stroke-width="2.5"/></g>`).join('');
}
let scanZug = null;
document.addEventListener('pointerdown', e => { const g = e.target.closest?.('#scs [data-ecke]'); if(!g || !M?.scan) return; e.preventDefault(); scanZug = { i:+g.dataset.ecke, id:e.pointerId }; document.getElementById('scs').setPointerCapture?.(e.pointerId); });
document.addEventListener('pointermove', e => { if(!scanZug || e.pointerId !== scanZug.id) return; e.preventDefault(); const r = document.getElementById('scv')?.getBoundingClientRect(); if(!r) return; F.ecken[scanZug.i] = [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; scanRahmen(); }, { passive:false });
document.addEventListener('pointerup', () => { scanZug = null; }); document.addEventListener('pointercancel', () => { scanZug = null; });
window.addEventListener('resize', () => { if(M?.scan) scanZeichnen(); });
A.scanGanz = () => { F.ecken = [[0, 0], [1, 0], [1, 1], [0, 1]]; scanRahmen(); };
A.scanAuto = () => { const e = scanEcken(F.src); F.ecken = e.ecken; F.erkannt = e.erkannt; drawModal(); scanZeichnen(); };
A.scanModus = el => { F.modus = el.dataset.v; setSyncMeta({ ...syncMeta(), scanModus:F.modus }); drawModal(); scanZeichnen(); };
A.scanDrehen = () => { const s = F.src, c = document.createElement('canvas'); c.width = s.height; c.height = s.width; const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(s, 0, 0); F.src = c; F.ecken = F.ecken.map(([X, Y]) => [1 - Y, X]); F.ecken = [F.ecken[3], F.ecken[0], F.ecken[1], F.ecken[2]]; scanZeichnen(); };
A.scanVerwerfen = async () => { await closeModal(true); await scanFoto(); };
A.scanOk = async () => {
  if(flaeche(F.ecken) < .02) throw new Error('Der markierte Bereich ist zu klein.');
  toast('Seite wird begradigt …', 20000); await new Promise(r => setTimeout(r, 30));
  const out = scanBegradigen(F.src, F.ecken, F.modus), blob = await new Promise(r => out.toBlob(r, 'image/jpeg', .85));
  SC.seiten.push({ blob, url:URL.createObjectURL(blob), w:out.width, h:out.height }); document.getElementById('toast').style.display = 'none';
  await closeModal(true); scanListe();
};

/* ---------- Seitenübersicht und Abschluss ---------- */
function scanListe(){
  openModal({ onClose: async () => !SC.seiten.length || confirm('Scan verwerfen?'), render: () => ({ title:`Scan: ${SC.seiten.length} ${SC.seiten.length === 1 ? 'Seite' : 'Seiten'}`, body:`<div class="stack"><div class="scseiten">${SC.seiten.map((s, i) => `<div class="scseite"><img src="${s.url}" alt="Seite ${i + 1}"><div class="row jb"><span class="small">Seite ${i + 1}</span><span class="row" style="gap:4px">${i ? knopf('scanHoch','↑','sm',{ i }) : ''}${knopf('scanWeg','✕','sm',{ i })}</span></div></div>`).join('')}</div>
    <p class="small mut" style="margin:0">Alle Seiten werden zu einer PDF zusammengefasst und dann wie ein hochgeladener Beleg gelesen.</p></div>`,
    foot: knopf('scanMehr', ic('cam', 18) + 'Weitere Seite') + (SC.seiten.length ? knopf('scanFertig','Fertig','pri',{ einmal:'' }) : '') }) });
}
A.scanMehr = async () => { await closeModal(true); await scanFoto(); };
A.scanWeg = el => { const [s] = SC.seiten.splice(+el.dataset.i, 1); URL.revokeObjectURL(s.url); drawModal(); };
A.scanHoch = el => { const i = +el.dataset.i; [SC.seiten[i - 1], SC.seiten[i]] = [SC.seiten[i], SC.seiten[i - 1]]; drawModal(); };
async function scanPdf(seiten){
  const doc = await PDFLib.PDFDocument.create(); doc.setTitle('Scan'); doc.setCreator('Sanierungskosten');
  for(const s of seiten){ const img = await doc.embedJpg(await s.blob.arrayBuffer()), b = 595.28, h = b * s.h / s.w, p = doc.addPage([b, h]); p.drawImage(img, { x:0, y:0, width:b, height:h }); }
  const d = new Date(), n = `Scan_${today()}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.pdf`;
  return new File([await doc.save()], n, { type:'application/pdf' });
}
A.scanFertig = async () => { toast('PDF wird erstellt …', 20000); const f = await scanPdf(SC.seiten); SC.seiten.forEach(s => URL.revokeObjectURL(s.url)); SC.seiten = []; await closeModal(true); await eingangNeu([[f]]); };
