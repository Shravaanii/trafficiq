// Offline shell: keeps the app opening fast and without a network.
// Live traffic is never cached here; it always comes fresh from TomTom.
const CACHE = 'trafficiq-v6';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'assets/css/style.css', 'assets/vendor/leaflet/leaflet.css', 'assets/vendor/leaflet/leaflet.js',
  'assets/js/app.js', 'assets/js/config.js', 'assets/js/tomtom.js', 'assets/js/signs.js',
  'assets/js/live.js', 'assets/js/planner.js', 'assets/js/camera.js', 'assets/js/detector.js',
  'assets/js/challan.js', 'assets/js/safety.js', 'assets/js/settings.js',
  'data/cities.json', 'data/challan.json', 'data/safety.json', 'data/road_accidents.json',
  'assets/icons/icon-192.png', 'assets/icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // maps, traffic, model CDN: straight to network
  // Network first so updates show at once; fall back to the cached copy when offline.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok && !url.pathname.endsWith('.onnx')) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
