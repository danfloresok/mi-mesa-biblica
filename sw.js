/* Service worker de Mi Mesa Bíblica: guarda todo en caché para que funcione sin internet. */
const VERSION = 'mmb-completa-fddba2fb17';
const FILES = [
 "./",
 "./app.css",
 "./app.js",
 "./config.js",
 "./data.json",
 "./img/and-1.svg",
 "./img/and-2.svg",
 "./img/and-3.svg",
 "./img/and-4.svg",
 "./img/apple-touch-icon.png",
 "./img/favicon.png",
 "./img/icon-192.png",
 "./img/icon-512.png",
 "./img/icon-maskable-512.png",
 "./img/inapp.svg",
 "./img/ios-1.svg",
 "./img/ios-2.svg",
 "./img/ios-3.svg",
 "./img/ios-4.svg",
 "./index.html",
 "./manifest.webmanifest"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('mmb-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && url.pathname.startsWith(new URL('./', self.location).pathname)) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
