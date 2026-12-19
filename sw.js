// rakenduse kest võrguta kasutamiseks (kliendi andmeid siin pole)
const C = 'lp-shell-v16', FILES = ['./', 'index.html', 'config.js?v=18', 'app.js?v=19', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'logo.png', 'logo-light.png', 'objektid/VILJTAR.jpg', 'objektid/PARN.jpg', 'objektid/TA74.jpg', 'objektid/HULGIHOOL.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
