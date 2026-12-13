const scope = self.registration.scope;
const cachePrefix = `vibe-draw:${scope}:`;
const cacheName = `${cachePrefix}1`;
const assets = new Map([
  './', './index.html', './styles.css', './app.js', './world-storage.js', './starter-world.js',
  '../../../vendor/three/build/three.module.js',
  '../../../vendor/three/examples/jsm/controls/OrbitControls.js',
  '../../../vendor/three/examples/jsm/exporters/GLTFExporter.js',
  '../../../vendor/three/examples/jsm/utils/TextureUtils.js',
].map(path => {
  const url = new URL(path, scope);
  return [url.pathname, url.href];
}));
assets.set(new URL(scope).pathname, new URL('./index.html', scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll([...new Set(assets.values())]))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const asset = assets.get(url.pathname);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !asset) return;
  event.respondWith(fetch(event.request).catch(async error => {
    const response = await (await caches.open(cacheName)).match(asset);
    if (!response) throw error;
    return response;
  }));
});
