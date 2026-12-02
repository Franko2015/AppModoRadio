/**
 * Service Worker de Modo Radio.
 *
 * Objetivos:
 *  - Que la PWA sea instalable y abra al instante (caché del "shell").
 *  - Página offline amigable si no hay internet.
 *  - NUNCA cachear el audio en vivo ni los metadatos (siempre red).
 *
 * Cambia VERSION cuando quieras forzar a todos a descargar la versión nueva.
 */
const VERSION = "modo-radio-v2"; // v2: imágenes comprimidas (borra la caché con las pesadas)
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
// Lo mínimo para abrir sin conexión: se descarga al instalar, a la vez que el audio.
const PRECACHE = ["/", "/offline.html", "/manifest.json", "/logo.png", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Otros dominios (p. ej. stream HTTPS externo): no intervenimos.
  if (url.origin !== self.location.origin) return;

  // Audio en vivo, metadatos y playlists: siempre directo a la red.
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.endsWith(".m3u") ||
    request.destination === "audio" ||
    request.headers.has("range")
  ) {
    return;
  }

  // Navegación (HTML): red primero → caché → página offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put("/", copy)).catch(() => {});
          return res;
        })
        .catch(async () => (await caches.match("/")) || (await caches.match("/offline.html"))),
    );
    return;
  }

  // Estáticos de Next (con hash en el nombre), fuentes, iconos, imágenes:
  // caché primero y actualización en segundo plano.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/_next/image") ||
    url.pathname.startsWith("/icons/") ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((res) => {
            if (res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }
});
