/* Laws app service worker.
   Scope: /study-plan/laws/  — does not handle the plan or notebook apps.
   Network-first for same-origin GET, cache fallback for offline.
*/
const VERSION = "laws-v1-12041319";
const CACHE = 'laws-app-' + VERSION;
const CORE = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./fonts/Sarabun-Regular.ttf",
  "./fonts/Sarabun-Medium.ttf",
  "./fonts/Sarabun-SemiBold.ttf",
  "./fonts/Sarabun-Bold.ttf",
  "./fonts/THSarabunPSK.ttf",
  "./fonts/THSarabunPSK-Bold.ttf",
  "./icons/favicon.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./data/catalog.json",
  "./data/plan_arts.json",
  "./data/vocab.json",
  "./data/summaries/ppp_partnership.json",
  "./data/overviews/ppp_partnership.json",
  "./data/overviews/khwaeng.json",
  "./data/overviews/evidence.json",
  "./data/overviews/const.json",
  "./data/overviews/thammanun.json",
  "./data/overviews/ago.json",
  "./data/overviews/admin1.json",
  "./data/overviews/admin2.json",
  "./data/overviews/tort.json",
  "./data/overviews/youth.json",
  "./data/overviews/consumer.json",
  "./data/overviews/labor.json",
  "./data/overviews/labor_rel.json",
  "./data/overviews/labor_court.json",
  "./data/overviews/ip_court.json",
  "./data/overviews/carriage.json",
  "./data/overviews/multimodal.json",
  "./data/overviews/copyright.json",
  "./data/overviews/trademark.json",
  "./data/overviews/patent.json",
  "./data/overviews/conflict.json",
  "./data/overviews/bankruptcy.json",
  "./data/overviews/bankruptcy_court.json",
  "./data/overviews/revenue.json",
  "./data/overviews/ppp.json",
  "./data/overviews/pvp.json",
  "./data/overviews/pao.json",
  "./data/overviews/pva.json",
  "./data/overviews/ppp_person.json",
  "./data/overviews/ppp_juract.json",
  "./data/overviews/ppp_prescript.json",
  "./data/overviews/ppp_oblig.json",
  "./data/overviews/ppp_contract.json",
  "./data/overviews/ppp_gestio.json",
  "./data/overviews/ppp_tort.json",
  "./data/overviews/ppp_sale.json",
  "./data/overviews/ppp_hire.json",
  "./data/overviews/ppp_hirework.json",
  "./data/overviews/ppp_carriage.json",
  "./data/overviews/ppp_loan.json",
  "./data/overviews/ppp_surety.json",
  "./data/overviews/ppp_warehouse.json",
  "./data/overviews/ppp_agency.json",
  "./data/overviews/ppp_compromise.json",
  "./data/overviews/ppp_gambling.json",
  "./data/overviews/ppp_account.json",
  "./data/overviews/ppp_insurance.json",
  "./data/overviews/ppp_bills.json",
  "./data/overviews/ppp_assoc.json",
  "./data/overviews/ppp_property.json",
  "./data/overviews/ppp_family.json",
  "./data/overviews/ppp_succession.json",
  "./data/books/pao.json",
  "./data/books/pva.json",
  "./data/books/khwaeng.json",
  "./data/books/ppp.json",
  "./data/books/ppp_account.json",
  "./data/books/ppp_agency.json",
  "./data/books/ppp_assoc.json",
  "./data/books/ppp_bills.json",
  "./data/books/ppp_carriage.json",
  "./data/books/ppp_compromise.json",
  "./data/books/ppp_contract.json",
  "./data/books/ppp_family.json",
  "./data/books/ppp_gambling.json",
  "./data/books/ppp_gestio.json",
  "./data/books/ppp_hire.json",
  "./data/books/ppp_hirework.json",
  "./data/books/ppp_insurance.json",
  "./data/books/ppp_juract.json",
  "./data/books/ppp_loan.json",
  "./data/books/ppp_oblig.json",
  "./data/books/ppp_partnership.json",
  "./data/books/ppp_person.json",
  "./data/books/ppp_prescript.json",
  "./data/books/ppp_property.json",
  "./data/books/ppp_sale.json",
  "./data/books/ppp_succession.json",
  "./data/books/ppp_surety.json",
  "./data/books/ppp_tort.json",
  "./data/books/ppp_warehouse.json",
  "./data/books/pvp.json",
  "./data/books/evidence.json",
  "./data/books/const.json",
  "./data/books/thammanun.json",
  "./data/books/ago.json",
  "./data/books/admin1.json",
  "./data/books/admin2.json",
  "./data/books/tort.json",
  "./data/books/youth.json",
  "./data/books/consumer.json",
  "./data/books/labor.json",
  "./data/books/labor_rel.json",
  "./data/books/labor_court.json",
  "./data/books/ip_court.json",
  "./data/books/carriage.json",
  "./data/books/multimodal.json",
  "./data/books/copyright.json",
  "./data/books/trademark.json",
  "./data/books/patent.json",
  "./data/books/conflict.json",
  "./data/books/bankruptcy.json",
  "./data/books/bankruptcy_court.json",
  "./data/books/revenue.json"
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Cache in chunks so one failure does not abort the whole install.
    for (let i = 0; i < CORE.length; i += 6) {
      const slice = CORE.slice(i, i + 6);
      await Promise.all(slice.map(async (url) => {
        try {
          const abs = new URL(url, self.location.href);
          const res = await fetch(abs, { cache: 'reload' });
          if (res && res.ok) await cache.put(abs.href, res);
        } catch (e) {}
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('laws-app-') && k !== CACHE)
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
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      cache.put(req, res.clone());
      const p = new URL(req.url).pathname;
      if (p.endsWith('/laws/') || p.endsWith('/laws') || p.endsWith('/index.html')) {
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
