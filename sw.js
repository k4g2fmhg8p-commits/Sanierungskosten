/* Sanierungskosten – Service Worker
   Lädt die App beim Start aus dem Netz (damit Updates sofort ankommen) und
   fällt ohne Internet auf die zuletzt gespeicherte Version zurück.
   Die Daten liegen NICHT hier, sondern in der Datenbank des Browsers (IndexedDB). */
const CACHE = 'sanierung-v1';
const DATEIEN = ['./', './index.html', './style.css', './core.js', './logik.js', './ki.js', './app.js', './ansicht.js', './foerderung.js', './pdf.js', './sicherung.js', './lib/pdf-lib.js', './lib/jszip.js', './lib/pdfjs/pdf.js', './lib/pdfjs/pdf.worker.js', './lib/pdfjs/fonts/LiberationSans-Regular.ttf', './lib/pdfjs/fonts/LiberationSans-Bold.ttf', './lib/pdfjs/fonts/FoxitFixed.pfb', './lib/pdfjs/fonts/FoxitFixedBold.pfb', './lib/pdfjs/wasm/jbig2.wasm', './lib/pdfjs/wasm/openjpeg.wasm', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if(req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(res => { if(res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
    .catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
});
