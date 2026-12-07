// FIYOMO service worker (Faz 2: PWA)
// - Sayfalar: önce ağ; bağlantı yoksa son kopya, o da yoksa çevrimdışı sayfası.
//   (Böylece yeni sürüm yayınlanınca kullanıcı eski sayfada takılı kalmaz.)
// - /static/ (Vite, adı içerik özetli) ve /icons/: önbellekten, yoksa ağdan.
// - API, Firebase ve diğer alan adları: hiç dokunulmaz.

const VERSION = 'fiyomo-v1';
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;
const PRECACHE = ['/offline.html', '/icons/icon-192.png', '/assets/fiyomo-mark.svg'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(ASSETS).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(PAGES).then(c => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(url.pathname)) || (await caches.match('/offline.html')))
    );
    return;
  }

  if (url.pathname.startsWith('/static/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(ASSETS).then(c => c.put(req, copy));
        }
        return res;
      }))
    );
  }
});
