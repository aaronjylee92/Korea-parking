// Network first, so updates arrive by themselves; the saved copy covers bad signal and offline.
const CACHE = "parking-v6";
const FILES = [
  "./", "style.css", "app.js", "logic.js", "store.js", "manifest.webmanifest", "vendor/leaflet.js", "vendor/leaflet.css",
  "data/zones.json", "data/districts.json", "data/places.json", "data/enforcement.json", "data/osm.json", "data/names.json", "icons/icon-180.png", "icons/icon-192.png",
];
const WAIT = 3000;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("parking-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const network = fetch(e.request).then((res) => {
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    });
    const saved = await cache.match(e.request, { ignoreSearch: true });
    if (!saved) return network;
    const late = new Promise((resolve) => setTimeout(() => resolve(saved), WAIT));
    return Promise.race([network.then((res) => (res.ok ? res : saved)).catch(() => saved), late]);
  })());
});
