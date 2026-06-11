// Service worker: cacher app-skallen, saa appen aabner som en rigtig
// app fra hjemmeskaermen. API-kald gaar altid paa nettet.
const CACHE = "nordliv-app-v1";
const SHELL = [
  "/app/",
  "/app/index.html",
  "/app/app.css",
  "/app/app.js",
  "/app/manifest.webmanifest",
  "/app/icon-180.png",
  "/app/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith("/api/")) return; // altid netvaerk
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request))
  );
});
