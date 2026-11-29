// Service worker: keeps every file of the app so it opens offline. build.mjs fills in the version and the files.
// FILES: [[path, hash of the content], ...]. An update copies the files whose hash is unchanged from the older
// cache and downloads only the others (the Python runtime, about 13 MB, rarely changes).
const VERSION = "9319952ae75f";
const PREFIX = "bridge-debrief-";
const CACHE = PREFIX + VERSION;
const FILES = [["./","db028bf430e75e41"],["app.js","655c59211d3710f8"],["dds.wasm","a5002862dadd4104"],["docs/convention_card.ko.pdf","a84030021a27b017"],["docs/convention_card.pdf","b4dcb6fbf7fd303c"],["engine.zip","b91b2d1e8034c095"],["icons/apple-touch-icon.png","e339f556385b27eb"],["icons/favicon-32.png","523e36b29b54a0b4"],["icons/icon-180.png","af88a755e4b1aace"],["icons/icon-192.png","e63e7c66e69f4e40"],["icons/icon-512.png","5f1fc3fa1bde339c"],["icons/maskable-192.png","36497ea57debfa19"],["icons/maskable-512.png","d9b41dd62f19be5b"],["index.html","db028bf430e75e41"],["manifest.webmanifest","248bad42658a9dc8"],["pyodide/pyodide-lock.json","5dc2fc119108bc14"],["pyodide/pyodide.asm.mjs","22514b8be6980e28"],["pyodide/pyodide.asm.wasm","e14d49ceca9b4a0e"],["pyodide/pyodide.mjs","1bb8cc14f9405aaa"],["pyodide/python_stdlib.zip","2bd3394a145bfbbe"],["styles.css","d9db9fcb2d0d5361"],["worker.js","50768f21475dc795"]];
const META = "__files__";      // cache entry with {path: hash} of that cache

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const old = {};
    for (const key of await caches.keys()) {
      if (!key.startsWith(PREFIX) || key === CACHE) continue;
      const c = await caches.open(key);
      const m = await c.match(META);
      if (!m) continue;
      const hashes = await m.json();
      for (const [p, h] of Object.entries(hashes)) if (!old[p]) old[p] = { cache: c, hash: h };
    }
    const cache = await caches.open(CACHE);
    const meta = {};
    await Promise.all(FILES.map(async ([p, h]) => {
      let res = null;
      if (old[p] && old[p].hash === h) res = await old[p].cache.match(p);
      if (!res) {
        res = await fetch(new Request(p, { cache: "reload" }));
        if (!res.ok) throw new Error(p + ": HTTP " + res.status);
      }
      await cache.put(p, res);
      meta[p] = h;
    }));
    await cache.put(META, new Response(JSON.stringify(meta), { headers: { "Content-Type": "application/json" } }));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === "navigate") {
      const page = await cache.match("./");
      if (page) return page;
    }
    return fetch(req);
  })());
});
