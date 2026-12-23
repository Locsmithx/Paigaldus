// rakenduse kest võrguta kasutamiseks (kliendi andmeid siin pole)
const C = 'lp-shell-v67', FILES = ['./', 'index.html', 'config.js?v=37', 'ruum3d.js?v=2','pakkumised.js?v=7','ikoonid.js?v=28', 'app.js?v=55', 'ruumid.js?v=26', 'graafik.js?v=31', 'arendus.js?v=28', 'tahvel.js?v=1', 'vestlus.js?v=13', 'laoseis.js?v=1', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'logo.png','tervitus-uusaasta.jpg', 'logo-light.png', 'logo-pastakas.svg', 'logo-pastakas-light.svg', 'pastakas-icon.svg', 'objektid/VILJTAR.jpg', 'objektid/PARN.jpg', 'objektid/TA74.jpg', 'objektid/HULGIHOOL.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});

// push-teavitused (vestlus)
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (er) { d = { body: e.data ? e.data.text() : '' }; }
  try { if (self.navigator.setAppBadge) self.navigator.setAppBadge(); } catch (er) { }
  e.waitUntil(self.registration.showNotification(d.title || 'Pastakas', { body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = new URL((e.notification.data || {}).url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) { if ('focus' in c) { c.postMessage({ chat: url }); return c.focus(); } } return self.clients.openWindow(url); }));
});
