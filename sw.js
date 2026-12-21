const CACHE_PREFIX = 'sayr-dream-suite-';
const CACHE_NAME = 'sayr-dream-suite-v12';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/wasm/manifest.json',
  './assets/wasm/sayr-dream-dsp.wasm',
  './src/ui/dream-theme-tokens.css',
  './src/suite-styles.css',
  './src/suite-main.js',
  './src/core/suite-engine.js',
  './src/core/dream-i18n.js',
  './src/core/dream-pack-vault.js',
  './src/core/worklet-clock-bridge.js',
  './src/core/scala-tuning-engine.js',
  './src/core/ble-midi-bridge.js',
  './src/core/suite-session-recorder.js',
  './src/dsp/master-clock-worklet.js',
  './src/dsp/suite-master-worklet.js',
  './src/core/native-daw-bridge.js',
  './src/core/command-palette.js',
  './src/core/dream-wasm-bridge.js',
  './src/core/visual-patchbay.js',
  './src/core/suite-audio-master.js',
  './src/ui/master-spectrum-gl.js',
  './src/ui/dream-controls.js',
  './src/ui/kinetic-stage-fx.js'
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
