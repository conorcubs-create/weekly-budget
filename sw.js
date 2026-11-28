const base = new URL(self.registration.scope);
const prefix = 'weekly-budget:' + base.pathname + ':';
const cacheName = prefix + 'v1';
const assets = ['./', './index.html', './style.css', './app.js', './budget.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png'].map(path => new URL(path, base).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(url => new Request(url, {cache: 'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const entry = request.mode === 'navigate' &&
    (url.pathname === base.pathname || url.pathname === new URL('./index.html', base).pathname);
  const target = entry ? assets[0] : url.href;
  if (!assets.includes(target)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(target) || fetch(request)));
});
