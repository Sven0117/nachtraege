// Offline-Betrieb: online immer die neueste Version, ohne Netz die zuletzt gespeicherte aus dem Cache.
const CACHE = 'nachtraege-v2';
const DATEIEN = ['./', 'index.html', 'app.js', 'logo-breit.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nachtraege-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.includes('/nachtraege')) return;   // Dropbox und die anderen Apps nicht anfassen
  e.respondWith(fetch(e.request.mode === 'navigate' ? new Request(url.href, { cache: 'no-cache' }) : new Request(e.request, { cache: 'no-cache' })).then((res) => {
    if (res.ok) { const k = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, k)); } return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
