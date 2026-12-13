/* Study-plan service worker.
   Scope: /study-plan/  — does NOT handle /study-plan/notebook/, /study-plan/laws/ or /study-plan/practice/ (those apps have their own SW).
   HTML/plan data: network-first, cache fallback (online users get plan updates).
   Cache name is versioned so a new deploy (changed sw.js) drops the old cache.
*/
const VERSION = 'sp-v2-12130810';
const CACHE = 'study-plan-' + VERSION;
const CORE = ['./', './index.html', './icon.png', './manifest.webmanifest', './vendor/fflate.min.js', './vendor/qrcode.js'];

function isNestedApp(url) {
  try {
    const p = new URL(url, self.location.href).pathname;
    return p.includes('/notebook/') || /\/notebook\/?$/.test(p)
        || p.includes('/laws/') || /\/laws\/?$/.test(p)
        || p.includes('/practice/') || /\/practice\/?$/.test(p);
  } catch (e) {
    return false;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('study-plan-') && k !== CACHE)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Let the notebook SW (or the network) handle /notebook/
  if (isNestedApp(url.href)) return;

  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      cache.put(req, res.clone());
      // Also keep the precache keys in sync when index.html is fetched via "/" or similar
      const p = new URL(req.url).pathname;
      if (p.endsWith('/study-plan/') || p.endsWith('/study-plan') || p.endsWith('/index.html') || p.endsWith('/')) {
        cache.put('./index.html', res.clone());
        cache.put('./', res.clone());
      }
    }
    return res;
  } catch (e) {
    const cached =
      (await cache.match(req, { ignoreSearch: true })) ||
      (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')
        ? (await cache.match('./index.html')) || (await cache.match('./'))
        : null);
    if (cached) return cached;
    throw e;
  }
}
