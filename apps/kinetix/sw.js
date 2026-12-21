const CACHE_PREFIX = 'sayr-kinetix-';
const CACHE_NAME = 'sayr-kinetix-v23';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/samples/kinetix-pluck-c3.wav',
  './assets/samples/kinetix-bell-c4.wav',
  './src/main.js',
  './src/styles.css',
  './src/ui/sayr-shell.js',
  './src/core/midi-mpe-bus.js',
  './src/core/file-download.js',
  './src/dsp/physics-engine.js',
  './src/dsp/kinetix-demo-presets.js',
  './src/dsp/sayr-kinetix-processor.js',
  './src/ui/kinetix-canvas.js',
  './src/core/sayr-studio-bridge.js',
  './src/dsp/master-recorder-worklet.js',
  './src/core/sayr-wave4-engine.js',
  './src/core/wav-encoder.js',
  './src/core/midi-file-writer.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
