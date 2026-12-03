// Service worker : l'appli reste utilisable sans réseau (défis Getlink
// « traversée sous la Manche » et Frugal AI « offline-first »).
// Pages : cache d'abord. Données /api : réseau d'abord, cache en secours.
const CACHE = 'ndi-v1';
const SHELL = ['/', '/styles.css', '/app.js', '/manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(request)
        .then((res) => { const copy = res.clone(); void caches.open(CACHE).then((c) => c.put(request, copy)); return res; })
        .catch(() => caches.match(request)),
    );
    return;
  }
  e.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
