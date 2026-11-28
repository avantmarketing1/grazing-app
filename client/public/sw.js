const CACHE_NAME = "ftf-grazing-yard-v1";
const APP_SHELL = ["/grazing/app/", "/grazing/app/icon.svg", "/grazing/app/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never cache authenticated API endpoints — offline state is handled cleanly by IndexedDB
  if (url.pathname.includes("/api/auth/") || url.pathname.includes("/api/farms") || url.pathname.includes("/gate/")) {
    return;
  }

  // Cache static app assets & map tiles stale-while-revalidate for zero-signal yard use
  if (url.pathname.startsWith("/grazing/app/assets/") || url.pathname.includes("/api/map-tile/")) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
    return;
  }

  // Navigation requests: network-first, fall back to cached app shell when offline in the yards
  if (req.mode === "navigate" && url.pathname.startsWith("/grazing/app")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/grazing/app/", copy));
          }
          return res;
        })
        .catch(() => caches.match("/grazing/app/")),
    );
  }
});
