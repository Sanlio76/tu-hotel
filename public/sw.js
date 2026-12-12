/* tuhotel PWA — service worker mínimo.
 * Cachea SOLO recursos estáticos (JS/CSS de Next, íconos, manifest y la
 * página sin conexión). Nunca cachea documentos ni datos del hotel/huésped:
 * las navegaciones van a red (con fallback offline) y el resto, directo a red.
 */
const CACHE = "tuhotel-static-v2"; // v2: íconos de marca nuevos (D-172)
const AGENDA_CACHE = "tuhotel-agenda-v1";
const STATIC_PATHS = ["/offline", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(STATIC_PATHS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE && key !== AGENDA_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navegaciones: red primero; sin conexión, la página offline.
  // Excepción: la agenda pública (/h/{slug}/agenda*) va network-first con
  // caché propia, para estar disponible sin conexión. No cachear otras
  // rutas del hotel.
  if (request.mode === "navigate") {
    const isAgenda = /^\/h\/[^/]+\/agenda(\/|$)/.test(url.pathname);
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isAgenda && response.ok) {
            const clone = response.clone();
            caches.open(AGENDA_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(async () => {
          if (isAgenda) {
            const agendaCache = await caches.open(AGENDA_CACHE);
            const hit = await agendaCache.match(request);
            if (hit) return hit;
          }
          const cache = await caches.open(CACHE);
          return cache.match("/offline");
        }),
    );
    return;
  }

  const isStatic =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/offline";

  // Datos (API, RSC, documentos): siempre a red, jamás a caché.
  if (!isStatic) return;

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ??
        fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        }),
    ),
  );
});
