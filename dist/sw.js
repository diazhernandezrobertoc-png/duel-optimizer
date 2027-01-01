// v23 solicitudes de entrada, ser juez y retos con descarte y pistas
const CACHE = 'duel-1798837450464';
// data/ no se precachea: se guarda en IndexedDB.
const FILES = ['./', 'index.html', 'app.js', 'style.css', 'manifest.webmanifest', 'fuente-cinzel.woff', 'fuente-inter.woff', 'fuente-saira.woff', 'icon-192.png', 'icon-512.png', 'icon-180.png', 'favicon.ico', 'brand-logo.png', 'brand-logo-s.png', 'brand-arco-sup.jpg', 'brand-arco-inf.jpg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || /\/(api|img|media|data)\//.test(e.request.url)) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
