/* G-movie service worker — own scope (/study-plan/gmovie/) and own cache prefix. */
const VERSION = "1.0.3";
const PREFIX = "gmovie-app-";
const CACHE = PREFIX + VERSION;
const CORE = ["./", "index.html", "styles.css", "data.js", "prompts.js", "app.js", "manifest.webmanifest",
  "fonts/Sarabun-Bold.ttf", "fonts/Sarabun-ExtraBold.ttf", "fonts/Prompt-Bold.ttf",
  "icons/favicon.png", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (let i = 0; i < CORE.length; i += 6) {
      await Promise.all(CORE.slice(i, i + 6).map(async (u) => {
        const abs = new URL(u, self.registration.scope).href;
        try { const r = await fetch(abs, { cache: "reload" }); if (r.ok) await c.put(abs, r); } catch (err) {}
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function networkFirst(req) {
  const c = await caches.open(CACHE);
  try {
    const r = await fetch(req);
    if (r && r.ok && r.type === "basic") {
      c.put(req, r.clone());
      const u = new URL(req.url);
      if (u.pathname.endsWith("/gmovie/")) c.put(new URL("index.html", self.registration.scope).href, r.clone());
    }
    return r;
  } catch (err) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === "navigate") { const idx = await c.match(new URL("index.html", self.registration.scope).href); if (idx) return idx; }
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin !== location.origin || !u.pathname.includes("/gmovie/")) return;
  e.respondWith(networkFirst(req));
});
