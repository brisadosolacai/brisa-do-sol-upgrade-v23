const CACHE_NAME = "brisa-do-sol-app-v23";
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./lojista.html",
  "./manifest.json",
  "./manifest-lojista.json",
  "./css/app.css",
  "./js/data.js",
  "./js/finance-catalog.js",
  "./js/order-alerts.js",
  "./js/storage.js",
  "./js/app.js",
  "./js/lojista.js",
  "./assets/images/icon.svg",
  "./assets/images/icon-192.png",
  "./assets/images/icon-512.png",
  "./assets/images/hero-acai-splash.jpg",
  "./assets/images/hero-acai.jpg",
  "./assets/images/isopor-trad-200.jpg",
  "./assets/images/isopor-trad-300.jpg",
  "./assets/images/isopor-trad-500.jpg",
  "./assets/images/embalagens-tamanhos.jpg",
  "./assets/images/acai-gourmet.jpg",
  "./assets/images/acai-garrafa.jpg",
  "./assets/images/milkshake.jpg",
  "./assets/images/premium-ferrero.jpg",
  "./assets/images/premium-maracuja.jpg",
  "./assets/images/premium-leitinho.jpg",
  "./assets/images/premium-abacaxi.jpg",
  "./assets/images/premium-pistache.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.endsWith("/api-config.js") ||
    url.pathname.endsWith("/cloud-config.js")
  ) {
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./lojista.html";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes("lojista.html") && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
