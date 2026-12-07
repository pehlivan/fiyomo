// FIYOMO service worker (Faz 2: PWA)
// - Sayfalar: önce ağ; bağlantı yoksa son kopya, o da yoksa çevrimdışı sayfası.
//   (Böylece yeni sürüm yayınlanınca kullanıcı eski sayfada takılı kalmaz.)
// - /static/ (Vite, adı içerik özetli) ve /icons/: önbellekten, yoksa ağdan.
// - API, Firebase ve diğer alan adları: hiç dokunulmaz.

const VERSION = 'fiyomo-v2';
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

// ───────── Bildirimler (Faz 2) ─────────
// Sunucu (api/notify) yalnızca "data" alanlı FCM mesajı yollar: { title, body, url, tag }.
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const d = payload.data || payload;
  const n = payload.notification || {};
  const title = d.title || n.title || 'FIYOMO';
  const url = typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/app/';
  const options = {
    body: d.body || n.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url }
  };
  event.waitUntil((async () => {
    // Uygulama şu an önde ve açıksa bildirim gösterme: ekran zaten canlı güncelleniyor.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(w => w.focused && w.visibilityState === 'visible')) return;
    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/app/', self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find(w => new URL(w.url).origin === self.location.origin);
    if (win) { await win.focus(); return win.navigate(target); }
    return self.clients.openWindow(target);
  })());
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
