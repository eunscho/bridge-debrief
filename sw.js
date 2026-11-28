// Service worker: keeps every file of the app so it opens offline. build.mjs fills in the version and the files.
const VERSION = "b98997c10290";
const CACHE = "bridge-debrief-" + VERSION;
const FILES = ["./",".nojekyll","app.js","dds.wasm","docs/convention_card.ko.pdf","docs/convention_card.pdf","engine.zip","icons/apple-touch-icon.png","icons/favicon-32.png","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/maskable-192.png","icons/maskable-512.png","index.html","manifest.webmanifest","pyodide/pyodide-lock.json","pyodide/pyodide.asm.mjs","pyodide/pyodide.asm.wasm","pyodide/pyodide.mjs","pyodide/python_stdlib.zip","styles.css","worker.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("bridge-debrief-") && k !== CACHE) await caches.delete(k);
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
