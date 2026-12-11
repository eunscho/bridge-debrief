// Service worker: keeps every file of the app so it opens offline. build.mjs fills in the version and the files.
// FILES: [[path, hash of the content], ...]. An update copies the files whose hash is unchanged from the older
// cache and downloads only the others (the Python runtime, about 13 MB, rarely changes).
const VERSION = "4c8af45428d7";
const PREFIX = "bridge-debrief-";
const CACHE = PREFIX + VERSION;
const FILES = [["./","db028bf430e75e41"],["app.js","b6fd84aba168c96c"],["dds.wasm","a5002862dadd4104"],["dds_worker.js","8ada87e9c2330a4e"],["engine.zip","9da49eb8d42234fd"],["icons/apple-touch-icon.png","e339f556385b27eb"],["icons/favicon-32.png","523e36b29b54a0b4"],["icons/icon-180.png","af88a755e4b1aace"],["icons/icon-192.png","e63e7c66e69f4e40"],["icons/icon-512.png","5f1fc3fa1bde339c"],["icons/maskable-192.png","36497ea57debfa19"],["icons/maskable-512.png","d9b41dd62f19be5b"],["index.html","db028bf430e75e41"],["manifest.webmanifest","248bad42658a9dc8"],["pyodide/pyodide-lock.json","5dc2fc119108bc14"],["pyodide/pyodide.asm.mjs","22514b8be6980e28"],["pyodide/pyodide.asm.wasm","e14d49ceca9b4a0e"],["pyodide/pyodide.mjs","1bb8cc14f9405aaa"],["pyodide/python_stdlib.zip","2bd3394a145bfbbe"],["styles.css","cc4d1c8285dbc8ef"],["worker.js","f9a6ee7b8cd7815b"]];
const DOCS = "bd-docs";            // PDFs opened from docs/, kept across versions (its name lacks PREFIX)
const META = "__files__";      // cache entry with {path: hash} of that cache

// Downloads a file and checks that its content has the hash of this build. A server or CDN can still hand out
// the older file for a while after an upload, or the files of one update can arrive in separate commits; a
// stale file kept under the new hash would never be replaced. So try again with a query that skips caches, and
// if the content is still wrong, fail the install: the browser tries again the next time the app opens.
async function fetchChecked(p, h) {
  for (const url of [p, p + "?v=" + h]) {
    const res = await fetch(new Request(url, { cache: "reload" }));
    if (!res.ok) throw new Error(p + ": HTTP " + res.status);
    const buf = await res.arrayBuffer();
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
    const hex = Array.from(d.slice(0, 8), (x) => x.toString(16).padStart(2, "0")).join("");
    if (hex === h) return new Response(buf, { status: 200, headers: res.headers });
  }
  throw new Error(p + ": content does not match this version yet");
}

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
    const results = await Promise.allSettled(FILES.map(async ([p, h]) => {
      let res = null;
      if (old[p] && old[p].hash === h) res = await old[p].cache.match(p);
      if (!res) res = await fetchChecked(p, h);
      await cache.put(p, res);
      meta[p] = h;
    }));
    const failed = FILES.filter((f, i) => results[i].status === "rejected").map(([p]) => (p === "./" ? "index.html" : p));
    if (failed.length) {
      // Tell the open pages which files kept this version from installing (main.ts shows them), so that a file
      // left out of an upload is found at once. The browser tries the install again the next time the app opens.
      for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: "window" })) {
        c.postMessage({ type: "update-failed", version: VERSION, files: failed });
      }
      await caches.delete(CACHE);
      throw new Error("update failed: " + failed.join(", "));
    }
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
  // The About dialog asks which version this service worker serves.
  if (event.data === "version" && event.ports && event.ports[0]) event.ports[0].postMessage(VERSION);
});

// The robots solve double dummy layouts on several cores (src/ddspool.ts). That needs shared memory, which
// browsers allow only on a cross-origin isolated page. GitHub Pages cannot send the headers for that, so the
// service worker adds them to every file it serves. The app loads nothing from other sites.
function isolated(res) {
  if (!res || res.type === "opaque" || res.type === "opaqueredirect" || res.status === 0) return res;
  const headers = new Headers(res.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // sw.js itself always comes from the server (opening it in the browser shows the file and its VERSION)
  if (url.pathname.endsWith("/sw.js")) return;
  // The PDFs under docs/ are not kept in advance (build.mjs): take the server's copy, and keep it for
  // opening offline later. Without a connection the copy kept last time is used.
  if (url.pathname.includes("/docs/") && url.pathname.endsWith(".pdf")) {
    event.respondWith((async () => {
      const docs = await caches.open(DOCS);
      try {
        const res = await fetch(req, { cache: "no-cache" });
        if (res.ok) await docs.put(url.pathname, res.clone());
        return isolated(res);
      } catch (e) {
        const hit = await docs.match(url.pathname);
        if (hit) return isolated(hit);
        throw e;
      }
    })());
    return;
  }
  // the app page stands in only for page addresses (…/, …/index.html, …/?board=…), not for a file such as app.js
  const isPage = url.pathname.endsWith("/") || url.pathname.endsWith(".html");
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return isolated(hit);
    if (req.mode === "navigate" && isPage) {
      const page = await cache.match("./");
      if (page) return isolated(page);
    }
    return isolated(await fetch(req));
  })());
});
