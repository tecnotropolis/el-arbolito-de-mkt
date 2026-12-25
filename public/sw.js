const CACHE_NAME = 'mi-arbol-navidad-v2026-48';
const CORE_ASSETS = [
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './assets/pikachu_navidad.jpg',
  './scenes/sunset_snow.jpg',
  './scenes/velada.jpg',
  './scenes/nordic.jpg',
  './scenes/aurora.jpg',
  './battle/kingdom_terrain_ue5.jpg',
  './battle/kingdom_terrain_bump.jpg',
  './battle/battle_sky_dome.jpg',
  './battle/boss_dragon.png',
  './battle/fire_dragon.png',
  './battle/biplane.png',
  './battle/zombie_santa.png',
  './battle/carnivore_unicorn.png',
  './battle/jefe_supremo.png',
  './battle/jefe_supremo_thumb.jpg',
  './houses/thumbs/cabin_nordic.jpg',
  './houses/thumbs/gingerbread_mansion.jpg',
  './houses/thumbs/victorian_manor.jpg',
  './houses/thumbs/alpine_palace.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CLEAR_AND_SKIP_WAITING') {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .then(() => self.skipWaiting())
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'OPEN_MY_GIFTS' });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./');
      }
      return undefined;
    })
  );
});

// Network-first strategy: every deploy updates Web + Android + iPhone apps automatically!
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never intercept real-time API, WebSockets (/ws/), uploaded media streams (/uploads/), or service worker updates
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/') || url.pathname.startsWith('/uploads/') || url.pathname.endsWith('/sw.js')) return;

  const isHtmlNav =
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html');

  event.respondWith(
    fetch(isHtmlNav ? new Request(request, { cache: 'no-cache' }) : request)
      .then((response) => {
        if (response && response.status === 200 && !isHtmlNav) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
  );
});
