"use strict";
// Offline support. The app shell is precached; Ruffle's WebAssembly and the
// game SWF are cached the first time they are fetched.
const VERSION = "__BUILD_VERSION__";
const SHELL_CACHE = `caravaneer-shell-${VERSION}`;
const RUNTIME_CACHE = `caravaneer-runtime-${VERSION}`;
const USER_CACHE = "caravaneer-user-game"; // the SWF a player picked; survives updates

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
    caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, RUNTIME_CACHE, USER_CACHE]);
    for (const key of await caches.keys()) {
      if (key.startsWith("caravaneer-") && !keep.has(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: network first so updates arrive, cached shell when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () =>
        (await caches.match(req, { ignoreSearch: true })) || caches.match("index.html"))
    );
    return;
  }

  // Everything else: cache first, then network (and remember the result).
  event.respondWith((async () => {
    const userCopy = await (await caches.open(USER_CACHE)).match(req);
    if (userCopy) return userCopy;
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    const res = await fetch(req);
    if (res.ok && res.type === "basic") {
      const copy = res.clone();
      caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy));
    }
    return res;
  })());
});
