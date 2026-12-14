"use strict";
// Offline support. The app shell is precached; Ruffle's WebAssembly and the
// game SWF are cached the first time they are fetched.
const VERSION = "__BUILD_VERSION__";
const SHELL_CACHE = `caravaneer-shell-${VERSION}`;
const RUNTIME_CACHE = `caravaneer-runtime-${VERSION}`;

const SHELL = [
  "./",
  "index.html",
  "app.js",
  "styles.css",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "ruffle/ruffle.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, RUNTIME_CACHE]);
    for (const key of await caches.keys()) {
      if (key.startsWith("caravaneer-") && !keep.has(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// The app's own small files (pages, scripts, styles, manifest) are fetched
// network first so a page and its scripts always come from the same release;
// the cache is the fallback offline or when the network is slow. The large,
// rarely changing files (Ruffle's WebAssembly, the game SWF, icons) are served
// cache first; their cache is replaced whenever a new release activates.
const NETWORK_TIMEOUT_MS = 4000;
const CACHE_FIRST = /\.(wasm|swf|png|svg)$/;

function remember(req, res) {
  if (res.ok && res.type === "basic") {
    const copy = res.clone();
    caches.open(CACHE_FIRST.test(new URL(req.url).pathname) ? RUNTIME_CACHE : SHELL_CACHE)
      .then((c) => c.put(req, copy));
  }
  return res;
}

async function networkFirst(req) {
  const network = fetch(req, { cache: "no-cache" }).then((res) => remember(req, res));
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch { /* offline: use the cache */ }
  const cached = await caches.match(req, { ignoreSearch: true }) ||
    (req.mode === "navigate" ? await caches.match("index.html") : null);
  return cached || network;
}

async function cacheFirst(req) {
  const cached = await caches.match(req, { ignoreSearch: true });
  if (cached) return cached;
  return remember(req, await fetch(req));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(CACHE_FIRST.test(url.pathname) ? cacheFirst(req) : networkFirst(req));
});
