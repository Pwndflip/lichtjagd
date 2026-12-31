const V = 'lj-__V__', FILES = __FILES__;
const BIG = /^(wasm|models)\//; // große Dateien erst beim ersten Laden ablegen
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(FILES.filter((f) => !BIG.test(f)).map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('lj-') && x !== V && x !== 'lj-big1').map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const big = /\/(wasm|models)\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(big ? 'lj-big1' : V), hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit;
    const r = await fetch(e.request); if (r.status === 200) c.put(e.request, r.clone()).catch(() => {}); return r;
  })());
});
