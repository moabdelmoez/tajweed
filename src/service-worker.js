const scope = new URL(self.registration.scope);
const cachePrefix = `tajweed-app-${scope.href}-`;
const cacheName = cachePrefix + BUILD;
const assets = new Set(FILES.map(file => new URL(file, scope).href));
const documentUrl = new URL('index.html', scope);

self.addEventListener('install', event => {
  const requests = [...assets].map(url => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(cachePrefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const home = request.mode === 'navigate' && url.origin === scope.origin &&
    (url.pathname === scope.pathname || url.pathname === documentUrl.pathname);
  if (!home && !assets.has(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(home ? documentUrl.href : url.href)) ?? fetch(request)));
});
