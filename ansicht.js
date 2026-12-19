/* =====================================================================
   Belegansicht: zeigt Bilder und ALLE Seiten einer PDF (Safari zeigt in
   eingebetteten PDFs nur die erste). Die Leiste sitzt unten, weil iPadOS
   den Bereich hinter der Statusleiste unscharf zeichnet.
   ===================================================================== */
let pdfjs = null, VW = null;
async function ladePdfjs(){ if(!pdfjs){ const m = await import('./lib/pdfjs/pdf.js'); m.GlobalWorkerOptions.workerSrc = new URL('lib/pdfjs/pdf.worker.js', document.baseURI).href; pdfjs = m; } return pdfjs; }
A.datei = async el => {
  const f = await store.getFile(el.dataset.id); if(!f) throw new Error('Datei nicht gefunden.');
  A.vwZu(); const v = document.getElementById('vw'), bild = /^image/.test(f.type), lauf = VW = { zoom:1, seiten:[] };
  v.innerHTML = `<div class="vb" tabindex="0"><div class="vs">${bild ? `<img src="${await fileUrl(f.id)}" alt="${esc(f.name)}">` : '<div class="vinfo"><span class="spin"></span> Beleg wird geöffnet …</div>'}</div></div>
    <div class="vh"><div class="vn"><span class="vname">${esc(f.name)}</span><span id="vseite"></span></div><div class="vk"><button class="btn sm" data-a="vwZu">Schließen</button><button class="btn sm" data-a="vwZoom" data-v="-1" aria-label="Kleiner">−</button><button class="btn sm" data-a="vwZoom" data-v="1" aria-label="Größer">+</button><span class="f1"></span><button class="btn sm" data-a="vwLaden" data-id="${f.id}">Teilen</button><button class="btn sm" data-a="dateiLoeschen" data-einmal data-id="${f.id}">Löschen</button></div></div>`;
  v.classList.add('open'); const vb = v.querySelector('.vb'), vs = v.querySelector('.vs'); vwBreite();
  if(bild) return;
  try {
    const lib = await ladePdfjs(), pfad = p => new URL('lib/pdfjs/' + p, document.baseURI).href;
    /* Kopie übergeben, weil pdf.js den Speicher an seinen Worker abgibt */
    lauf.task = lib.getDocument({ data:new Uint8Array(f.data.slice(0)), standardFontDataUrl:pfad('fonts/'), wasmUrl:pfad('wasm/'), isEvalSupported:false });
    const doc = await lauf.task.promise; if(VW !== lauf) return;
    const s1 = await doc.getPage(1), v1 = s1.getViewport({ scale:1 }); if(VW !== lauf) return; vs.innerHTML = '';
    for(let n = 1; n <= doc.numPages; n++){ const d = document.createElement('div'); d.className = 'vp'; d.style.aspectRatio = `${v1.width} / ${v1.height}`; d.setAttribute('role', 'img'); d.setAttribute('aria-label', `Seite ${n} von ${doc.numPages}`); vs.append(d); lauf.seiten.push({ n, d, sichtbar:false }); }
    /* nur Seiten in der Nähe zeichnen, sonst reicht der Speicher bei langen Dokumenten nicht */
    lauf.io = new IntersectionObserver(es => { for(const e of es){ const s = lauf.seiten.find(s => s.d === e.target); s.sichtbar = e.isIntersecting; if(s.sichtbar) zeichne(lauf, doc, s); else { s.d.replaceChildren(); s.breite = 0; } } }, { root:vb, rootMargin:'100% 0px' });
    lauf.neu = () => lauf.seiten.filter(s => s.sichtbar).forEach(s => zeichne(lauf, doc, s)); lauf.seiten.forEach(s => lauf.io.observe(s.d));
    const zeige = () => { const m = vb.getBoundingClientRect(), mitte = m.top + m.height / 2, s = lauf.seiten.find(s => s.d.getBoundingClientRect().bottom >= mitte) || lauf.seiten.at(-1), t = document.getElementById('vseite'); if(t) t.textContent = `Seite ${s.n} von ${doc.numPages}`; };
    vb.addEventListener('scroll', zeige, { passive:true }); zeige();
  } catch(e){ if(VW !== lauf) return; console.warn(e); vs.innerHTML = `<div class="vinfo">${e.name === 'PasswordException' ? 'Diese PDF ist mit einem Passwort geschützt.' : 'Diese PDF kann hier nicht angezeigt werden.'} Über „Teilen“ kannst du sie in einer anderen App öffnen.</div>`; }
};
async function zeichne(lauf, doc, s){
  const b = Math.round(s.d.clientWidth); if(!b || s.breite === b) return; s.breite = b;
  try { const p = await doc.getPage(s.n), v0 = p.getViewport({ scale:1 }); s.d.style.aspectRatio = `${v0.width} / ${v0.height}`;
    const px = Math.min(b * Math.max(2, window.devicePixelRatio || 1), Math.sqrt(9e6 * v0.width / v0.height)), vp = p.getViewport({ scale:px / v0.width }), c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    await p.render({ canvas:c, canvasContext:c.getContext('2d'), viewport:vp }).promise;
    if(VW === lauf && s.sichtbar && s.breite === b) s.d.replaceChildren(c);
  } catch(e){ if(VW === lauf) console.warn('Seite', s.n, e); }
}
function vwBreite(){ const vs = document.querySelector('#vw .vs'), vb = vs?.parentElement; if(vs) vs.style.width = Math.round(Math.min(vb.clientWidth - 16, 1000) * VW.zoom) + 'px'; }
A.vwZoom = el => { const vb = document.querySelector('#vw .vb'), rel = (vb.scrollTop + vb.clientHeight / 2) / vb.scrollHeight; VW.zoom = Math.min(3, Math.max(.5, VW.zoom * (el.dataset.v > 0 ? 1.25 : .8))); vwBreite(); vb.scrollTop = rel * vb.scrollHeight - vb.clientHeight / 2; vb.scrollLeft = (vb.scrollWidth - vb.clientWidth) / 2; VW.neu?.(); };
A.vwZu = () => { const v = document.getElementById('vw'); v.classList.remove('open'); v.innerHTML = ''; VW?.io?.disconnect(); VW?.task?.destroy().catch(() => {}); VW = null; };
window.addEventListener('resize', () => { if(VW){ vwBreite(); VW.neu?.(); } });
