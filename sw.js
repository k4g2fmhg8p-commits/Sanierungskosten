/* Sanierungskosten – Service Worker
   Lädt die App beim Start aus dem Netz und fällt ohne Internet auf die gespeicherte Version zurück.
   Alle Programmdateien tragen dieselbe VERSION (siehe werkzeug/version.py) und werden am
   Zwischenspeicher des Browsers vorbei geladen, damit nie zwei Versionen gemischt laufen.
   Die Daten liegen NICHT hier, sondern in der Datenbank des Browsers (IndexedDB). */
const VERSION = '5f1e44114f';
const CACHE = 'sanierung-' + VERSION;
const PROGRAMM = ['style.css', 'core.js', 'logik.js', 'ki.js', 'app.js', 'ansicht.js', 'schaetzung.js', 'scanner.js', 'foerderung.js', 'pdf.js', 'cloud.js', 'sicherung.js', 'lib/pdf-lib.js', 'lib/jszip.js'].map(d => `./${d}?v=${VERSION}`);
const REST = ['./', './index.html', './lib/pdfjs/pdf.js', './lib/pdfjs/pdf.worker.js', './lib/pdfjs/fonts/LiberationSans-Regular.ttf', './lib/pdfjs/fonts/LiberationSans-Bold.ttf', './lib/pdfjs/fonts/FoxitFixed.pfb', './lib/pdfjs/fonts/FoxitFixedBold.pfb', './lib/pdfjs/wasm/jbig2.wasm', './lib/pdfjs/wasm/openjpeg.wasm', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './img/qr-authenticator-ios.svg', './img/qr-authenticator-android.svg', './img/qr-app.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll([...PROGRAMM, ...REST].map(u => new Request(u, { cache:'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if(req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req.url, { cache:'no-cache' }).then(res => { if(res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req.url, copy)); } return res; })
    .catch(() => caches.match(req.url).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
