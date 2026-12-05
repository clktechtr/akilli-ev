// Basit servis calisani: uygulama kabugunu onbellekler, ag yoksa onbellekten acar.
// API istekleri (farkli origin) hic onbelleklenmez.
const CACHE = 'akilli-ev-v26';
const SHELL = ['./', 'index.html', 'style.css', 'fonts/bricolage-grotesque-latin-wght-normal.woff2', 'fonts/bricolage-grotesque-latin-ext-wght-normal.woff2', 'app.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'badge-96.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Anlik bildirim (Web Push). Sunucu: { title, body, tag, lvl: kritik|uyari|bilgi, url: '#dev', ts }
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const kritik = d.lvl === 'kritik';
  e.waitUntil(self.registration.showNotification(d.title || 'Akıllı Ev', {
    body: d.body || '', tag: d.tag || 'akilli-ev', renotify: true,
    icon: 'icon-192.png', badge: 'badge-96.png', timestamp: d.ts || Date.now(),
    requireInteraction: kritik,                       // kritik uyari kapatilana kadar ekranda kalir
    vibrate: kritik ? [220, 90, 220, 90, 400] : d.lvl === 'bilgi' ? [] : [160, 80, 160],
    silent: d.lvl === 'bilgi',                        // "duzeldi" bildirimi sessiz gelir
    data: { url: d.url || '#home' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '#home';
  const go = url.replace('#', '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) { c.postMessage({ go }); return c.focus(); }
    return self.clients.openWindow('./' + url);
  }));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('index.html')))
  );
});
