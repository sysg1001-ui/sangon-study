const cachePrefix = `sangon-study:${self.registration.scope}:`;
const cacheName = cachePrefix + '8';
const files = [
  './index.html', './styles.css?v=8', './app.mjs?v=8', './catalog.mjs', './study-state.mjs',
  './manifest.webmanifest', './icon.svg', './icons/app-192.png', './icons/app-512.png',
  './past-exams.mjs', './past-exam-data.mjs', './past-practice.mjs', './summaries.mjs?v=6', './summary-practice.mjs', './reading-books.mjs'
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
  } else if (['exam-assets', 'exam-questions'].some(folder => url.href.startsWith(new URL(`./${folder}/`, self.registration.scope).href))) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
      return response;
    })());
  }
});
