const BUILD = "0b1c4534a0037b0e";
const FILES = ["assets/gifts/chocolate.webp","assets/gifts/ice-cream.webp","assets/gifts/lollipop.webp","assets/index-CzVl5bny.js","assets/index-DVJz08_c.css","assets/present.png","assets/quran-uthmani-COa778vs.txt","assets/reading.jpg","assets/worker-DgJHIl6p.js","fonts/alexandria-OFL.txt","fonts/alexandria.ttf","fonts/amiri-quran-OFL.txt","fonts/amiri-quran.ttf","fonts/hanken-grotesk-OFL.txt","fonts/hanken-grotesk-latin.woff2","fonts/inter-OFL.txt","fonts/inter-latin.woff2","icons/khadija-192.png","icons/khadija-512.png","icons/khadija.svg","icons/tajweed-192.png","icons/tajweed-512.png","index.html","manifest.webmanifest"];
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
