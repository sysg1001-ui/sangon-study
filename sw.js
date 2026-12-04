const cachePrefix = `sangon-study:${self.registration.scope}:`;
const cacheName = cachePrefix + '1';
const files = [
  './index.html', './styles.css', './app.mjs', './catalog.mjs', './study-state.mjs',
  './manifest.webmanifest', './icon.svg', './icons/app-192.png', './icons/app-512.png'
];
const appShell = new URL('./index.html', self.registration.scope).href;
const assetUrls = new Set(files.map(file => new URL(file, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isAppNavigation = request.mode === 'navigate' &&
    (url.href.split('?')[0] === self.registration.scope || url.href.split('?')[0] === appShell);
  if (isAppNavigation) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(appShell)));
  } else if (assetUrls.has(url.href)) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(request)));
  }
});
