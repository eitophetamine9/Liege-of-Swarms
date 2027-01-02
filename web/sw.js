const CACHE_NAME = "liege-of-swarms-v16";

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./styles.css?v=15",
  "./manifest.webmanifest",
  "./dist/main.js?v=15",
  "./dist/army_modal.js",
  "./dist/assets.js",
  "./dist/audio.js",
  "./dist/renderer.js",
  "./dist/runes.js",
  "./dist/sprites_map.js",
  "./dist/storage.js",
  "./dist/tutorial.js",
  "./dist/wasm.js",
  "./wasm/liege_core.wasm?v=11",
  "./assets/logo.png?v=12",
  "./assets/manifest.json?v=7",
  "./assets/sfx/manifest.json?v=3",
  "./assets/bgm/manifest.json?v=2"
];

function isNetworkFirst(request, url) {
  const path = url.pathname;
  if (
    request.mode === "navigate" ||
    path === "/" ||
    path.endsWith("/") ||
    path.endsWith(".html")
  ) {
    return true;
  }
  if (path.includes("/dist/") && path.endsWith(".js")) {
    return true;
  }
  if (path.includes("/wasm/") && path.endsWith(".wasm")) {
    return true;
  }
  if (path.endsWith("/styles.css")) {
    return true;
  }
  if (path.endsWith("/manifest.json") || path.endsWith("/manifest.webmanifest")) {
    return true;
  }
  return false;
}

function isCacheFirst(url) {
  const path = url.pathname;
  if (path.includes("/assets/sprites/") && path.endsWith(".png")) {
    return true;
  }
  if (path.includes("/assets/sfx/") || path.includes("/assets/bgm/")) {
    return true;
  }
  if (
    path.endsWith("/favicon-32x32.png") ||
    path.endsWith("/favicon-16x16.png") ||
    path.endsWith("/apple-touch-icon.png") ||
    path.endsWith("/icon-192x192.png") ||
    path.endsWith("/icon-512x512.png") ||
    path.endsWith("/logo.png") ||
    path.endsWith(".ico")
  ) {
    return true;
  }
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) =>
            cache.add(url).catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) {
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isNetworkFirst(request, url)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => {
            if (cached) {
              return cached;
            }
            if (request.mode === "navigate") {
              return caches
                .match("./index.html")
                .then((fallback) => fallback || caches.match("./"))
                .then((resolved) => resolved || Response.error());
            }
            return Response.error();
          })
        )
    );
    return;
  }

  if (isCacheFirst(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(request)
          .then((response) => {
            if (response && response.status === 200 && response.type === "basic") {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => Response.error());
      })
    );
  }
});
