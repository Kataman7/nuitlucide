// Service worker : le musée reste visitable sans réseau, et le visiteur voit toujours
// la dernière version quand il en a un. Réseau d'abord pour tout (pages, styles,
// scripts, données), copie en cache à chaque réponse, cache seulement hors ligne.
// Changer CACHE purge l'ancien cache chez tous les visiteurs à l'activation.
const CACHE = 'nuitlucide-v2';
const SHELL = ['/', '/styles.css', '/app.js', '/lampe.js', '/manifest.webmanifest'];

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
  e.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok) {
          const copie = res.clone();
          void caches.open(CACHE).then((c) => c.put(request, copie));
        }
        return res;
      })
      .catch(() => caches.match(request)),
  );
});
