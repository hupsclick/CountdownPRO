const CACHE_NAME = "countdown-v5";

const ASSETS_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/style.css",
  "./js/app.js",
  "./assets/icon.ico",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/digital.ttf",
  "./assets/Coundown Weiblich2.mp3"
];

// Installation: jede Datei einzeln cachen – eine fehlende Datei bricht die Installation nicht ab
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(ASSETS_TO_CACHE.map((url) => cache.add(url).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

// Audio-Anfragen mit Range-Header (iOS/Safari) aus dem Cache bedienen
async function rangeResponse(request, cached) {
  const buf = await cached.arrayBuffer();
  const m = /bytes=(\d+)-(\d+)?/.exec(request.headers.get("range"));
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : buf.byteLength - 1;
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": cached.headers.get("Content-Type") || "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${buf.byteLength}`,
      "Content-Length": String(end - start + 1)
    }
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Seiten, CSS und JS: online zuerst (immer aktuell), offline aus dem Cache
  const isCode = request.mode === "navigate" || /\.(css|js|html|json)$/.test(url.pathname);
  if (isCode) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request.mode === "navigate" ? "./index.html" : request, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(request.mode === "navigate" ? "./index.html" : request, { ignoreSearch: true })
        )
    );
    return;
  }

  // Medien, Schrift, Icons: Cache zuerst
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) {
        return request.headers.get("range") ? rangeResponse(request, cached) : cached;
      }
      return fetch(request).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, copy));
        }
        return res;
      });
    })
  );
});
