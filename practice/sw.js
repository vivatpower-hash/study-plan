/* Practice app service worker. Scope: /study-plan/practice/ only.
   App shell: network-first with cache fallback (offline).
   Tesseract worker/core/Thai model: cache-first, cached on first OCR use.
   This site ships NO exam questions or answer keys; user data lives in IndexedDB. */
const VERSION = 'practice-v1-12080030';
const CACHE = 'practice-app-' + VERSION;
const VENDOR = 'practice-ocr-v1';
const CORE = [
  './', './index.html', './styles.css', './app.js', './db.js', './ink.js', './ocr.js',
  './manifest.webmanifest', './vendor/tesseract/tesseract.min.js',
  './fonts/Sarabun-Regular.ttf', './fonts/Sarabun-Medium.ttf', './fonts/Sarabun-SemiBold.ttf', './fonts/Sarabun-Bold.ttf',
  './icons/favicon.png', './icons/apple-touch-icon.png', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (let i = 0; i < CORE.length; i += 6) {
      await Promise.all(CORE.slice(i, i + 6).map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('practice-app-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  if (url.pathname.includes('/vendor/tesseract/core/') || url.pathname.includes('/vendor/tesseract/lang/') || url.pathname.endsWith('/worker.min.js')) {
    e.respondWith((async () => {
      const c = await caches.open(VENDOR);
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') c.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') { const idx = await c.match('./index.html'); if (idx) return idx; }
      throw err;
    }
  })());
});
