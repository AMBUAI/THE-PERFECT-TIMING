/* THE PERFECT TIMING — service worker
   Cache version bump when app-shell files change. */
const CACHE_VERSION = 'perfect-timing-v3';
// Launch from the app root. Some hosts serve "/" but 404 on "/index.html",
// so the shell is precached from "./" and used as the offline fallback.
const APP_SHELL_URL = new URL('./', self.registration.scope).href;
const APP_SHELL = [
  './',
  './styles.css',
  './game.js',
  './manifest.webmanifest',
  './icons/favicon-64.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-256.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_VERSION).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigations go network-first so an installed PWA always gets the current
  // app shell. Offline (or a bad response) falls back to the cached shell.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then(cache => cache.put(req, copy)).catch(() => {});
            return response;
          }
          return caches.match(APP_SHELL_URL);
        })
        .catch(() => caches.match(APP_SHELL_URL))
    );
    return;
  }

  // Static assets are cache-first; they are versioned by CACHE_VERSION.
  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(req, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
