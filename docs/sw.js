const V = 'lj-51aad06253', FILES = ["./","app.js","credits.html","fonts/sofia-sans-extra-condensed-latin-800-normal.woff2","fonts/sofia-sans-extra-condensed-latin-ext-800-normal.woff2","fonts/sofia-sans-latin-400-normal.woff2","fonts/sofia-sans-latin-600-normal.woff2","fonts/sofia-sans-latin-ext-400-normal.woff2","fonts/sofia-sans-latin-ext-600-normal.woff2","icon-180.png","icon-192.png","icon-512.png","icon-mask.png","index.html","manifest.webmanifest","models/guns/pistol.glb","models/guns/shotgun.glb","models/guns/smg.glb","models/guns/sniper.glb","models/person.tflite","models/pose.task","models/probe.jpg","sounds/boom.mp3","sounds/cock.mp3","sounds/drone-boom.mp3","sounds/flash.mp3","sounds/heart.mp3","sounds/impact.mp3","sounds/laser.mp3","sounds/metal1.mp3","sounds/metal2.mp3","sounds/pistol1.mp3","sounds/pistol2.mp3","sounds/r-pistol.mp3","sounds/r-shell.mp3","sounds/r-smg.mp3","sounds/r-sniper.mp3","sounds/rack.mp3","sounds/rocket.mp3","sounds/shot.mp3","sounds/shotgun1.mp3","sounds/shotgun2.mp3","sounds/smg1.mp3","sounds/smg2.mp3","sounds/sniper1.mp3","sounds/sniper2.mp3","sounds/switch.mp3","sounds/thud.mp3","style.css","wasm/vision_wasm_internal.js","wasm/vision_wasm_internal.wasm","worker.js"];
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
