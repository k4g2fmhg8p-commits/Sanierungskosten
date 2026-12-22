/* Grundfunktionen: lokaler Speicher (IndexedDB), Formatierung, Dateien – übernommen aus der Vereinskasse */
const COLLS = ['settings','firmen','massnahmen','angebote','rechnungen','zahlungen','auftraege','foerderungen','schaetzungen','punkte','ereignisse','eingang','log'];
class LocalAdapter {
  constructor(name){ this.name = name; }
  open(){
    return new Promise((res, rej) => {
      if(!('indexedDB' in window)) return rej(new Error('Dieser Browser hat keinen lokalen Speicher (IndexedDB).'));
      const to = setTimeout(() => rej(new Error('Der lokale Speicher antwortet nicht.')), 5000);
      let r; try { r = indexedDB.open(this.name, 2); /* bei neuen Bereichen in COLLS hochzählen, vorhandene Daten bleiben erhalten */ } catch(e){ clearTimeout(to); return rej(e); }
      r.onupgradeneeded = () => { const d = r.result; for(const c of [...COLLS,'files']) if(!d.objectStoreNames.contains(c)) d.createObjectStore(c,{keyPath:'id'}); };
      r.onblocked = () => { clearTimeout(to); rej(new Error('Die App ist noch in einem anderen Fenster oder Tab offen. Bitte dort schließen und hier neu laden.')); };
      r.onsuccess = () => { clearTimeout(to); this.db = r.result; this.db.onversionchange = () => this.db.close(); res(); };
      r.onerror = () => { clearTimeout(to); rej(r.error || new Error('Speicher nicht verfügbar')); };
    });
  }
  _t(store, mode, fn){
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode); const rq = fn(t.objectStore(store)); let out;
      if(rq) rq.onsuccess = () => { out = rq.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Speichern abgebrochen'));
    });
  }
  getAll(c){ return this._t(c,'readonly',s=>s.getAll()); }
  put(c,o){ return this._t(c,'readwrite',s=>s.put(o)); }
  del(c,id){ return this._t(c,'readwrite',s=>s.delete(id)); }
  putFile(f){ return this.put('files',f); }
  getFile(id){ return this._t('files','readonly',s=>s.get(id)); }
  allFiles(){ return this.getAll('files'); }
  fileIds(){ return this._t('files','readonly',s=>s.getAllKeys()); }
  delFile(id){ return this.del('files',id); }
  async clear(){ for(const c of [...COLLS,'files']) await this._t(c,'readwrite',s=>s.clear()); }
}

const store = new LocalAdapter('sanierungskosten');
const D = {}; COLLS.forEach(c => D[c] = []);
let SET = null; // Einstellungen (ein Datensatz, id 'main')

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
const nowIso = () => new Date().toISOString();

async function loadAll(){
  await store.open();
  for(const c of COLLS) D[c] = (await store.getAll(c)) || [];
  SET = D.settings.find(s => s.id === 'main') || null;
}
function byId(c, id){ return id ? D[c].find(o => o.id === id) : undefined; }
async function save(c, o, aktion){
  const t = nowIso(); if(!o.id) o.id = uid(); if(!o.createdAt) o.createdAt = t; o.updatedAt = t;
  const i = D[c].findIndex(x => x.id === o.id); if(i < 0) D[c].push(o); else D[c][i] = o;
  await store.put(c, Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_'))));
  if(aktion && c !== 'log') await logIt(aktion, c, o.id);
  if(c !== 'log') globalThis.aenderung?.(c, o.id);
  return o;
}
async function remove(c, id, aktion){
  D[c] = D[c].filter(o => o.id !== id); await store.del(c, id);
  if(aktion) await logIt(aktion, c, id);
  globalThis.aenderung?.(c, id);
}
async function logIt(aktion, coll, objId){
  const e = { id: uid(), ts: nowIso(), aktion, coll, objId };
  D.log.push(e); try { await store.put('log', e); } catch(_){}
}
async function saveSettings(){ SET.id = 'main'; await save('settings', SET); }

/* ---------- Dateien (Belege) ---------- */
async function storeFile(file){
  let blob = file, name = file.name || 'Beleg', type = file.type || '';
  if(/^image\//.test(type) && !/svg/.test(type)){ try { blob = await shrinkImage(file); type = 'image/jpeg'; name = name.replace(/\.[^.]+$/,'') + '.jpg'; } catch(_){ blob = file; } }
  const data = await blob.arrayBuffer();
  const rec = { id: uid(), name, type: type || 'application/octet-stream', size: data.byteLength, data, createdAt: nowIso() };
  await store.putFile(rec);
  return { fileId: rec.id, name: rec.name, type: rec.type, size: rec.size };
}
function shrinkImage(file, max = 2400, q = 0.82){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight; const f = Math.min(1, max / Math.max(w, h)); w = Math.round(w*f); h = Math.round(h*f);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,w,h); x.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url); c.toBlob(b => b ? res(b) : rej(new Error('Bild konnte nicht umgewandelt werden')), 'image/jpeg', q);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Bild nicht lesbar')); };
    img.src = url;
  });
}
const urlCache = new Map();
async function fileUrl(fileId){
  if(urlCache.has(fileId)) return urlCache.get(fileId);
  const f = await store.getFile(fileId); if(!f) return null;
  const u = URL.createObjectURL(new Blob([f.data], { type: f.type })); urlCache.set(fileId, u); return u;
}

const NF = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fmt = n => NF.format(r2(n || 0));
const eur = n => fmt(n) + ' €';
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
function parseNum(s){
  if(typeof s === 'number') return s;
  s = String(s ?? '').trim().replace(/[\s€\u00a0]/g, ''); if(!s) return NaN;
  let neg = false;
  if(/-$/.test(s)){ neg = true; s = s.slice(0,-1); }
  if(/^\(.*\)$/.test(s)){ neg = true; s = s.slice(1,-1); }
  if(s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if(/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s); return isNaN(n) ? NaN : (neg ? -n : n);
}
function today(){ const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
function parseDate(s){
  s = String(s ?? '').trim(); let m;
  if((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/))){ let y = +m[3]; if(y < 100) y += 2000; return y + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0'); }
  if((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
  if((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + m[1].padStart(2,'0') + '-' + m[2].padStart(2,'0');
  return '';
}
const dDE = iso => iso ? iso.slice(8,10) + '.' + iso.slice(5,7) + '.' + iso.slice(0,4) : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function opt(val, label, sel){ return `<option value="${esc(val)}" ${String(val) === String(sel ?? '') ? 'selected' : ''}>${esc(label)}</option>`; }
async function fillThumbs(root = document){
  for(const el of root.querySelectorAll('[data-thumb]')){ const u = await fileUrl(el.dataset.thumb); if(u && /^image/.test(el.dataset.type)) el.style.backgroundImage = `url('${u}')`; }
}
function thumb(fileRef){ return fileRef ? `<div class="thumb" data-thumb="${fileRef.fileId}" data-type="${esc(fileRef.type)}">${/pdf/.test(fileRef.type) ? 'PDF' : ''}</div>` : `<div class="thumb">–</div>`; }

function download(blob, name){
  const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 4000);
}
function safeName(s){ return String(s).normalize('NFC').replace(/[ä]/g,'ae').replace(/[ö]/g,'oe').replace(/[ü]/g,'ue').replace(/[Ä]/g,'Ae').replace(/[Ö]/g,'Oe').replace(/[Ü]/g,'Ue').replace(/ß/g,'ss').normalize('NFKD').replace(/[^\w.\- ]+/g,'').replace(/\s+/g,'_'); }
function printHtml(html){ const p = document.getElementById('print'); p.innerHTML = html; document.body.classList.add('printing'); setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('printing'), 500); }, 50); }
function pickFiles(accept, multiple, kamera){
  return new Promise(res => { const i = document.getElementById('filepick'); i.value = ''; i.accept = accept; i.multiple = !!multiple; if(kamera) i.setAttribute('capture', 'environment'); else i.removeAttribute('capture'); i.onchange = () => res([...i.files]); i.click(); });
}

/* ---------- Ersteinrichtung ---------- */
const csvCell = v => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csvNum = n => (r2(n) || 0).toFixed(2).replace('.', ',');
const pdfSafe = s => String(s ?? '').replace(/[−–—]/g, '-').replace(/[\u2009\u202f\u00a0]/g, ' ').replace(/[^\x20-\x7E\xA0-\xFF€„“”‘’…•]/g, '?');
const zeit = iso => iso ? new Date(iso).toLocaleString('de-DE', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' }) : '–';
