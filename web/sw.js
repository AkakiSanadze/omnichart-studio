/**
 * OmniChart Studio - Service Worker for PWA (Offline & Fast App Shell Loading)
 */

const CACHE_NAME = 'omnichart-pwa-v53';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css?v=53',
  '/app.js?v=53',
  '/chart_engine.js?v=53',
  '/indicators_engine.js?v=53',
  '/pro_features.js?v=53',
  '/venice_ai.js?v=53',
  '/manifest.json',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('Pre-caching assets warning:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Invalidate cached GET queries when mutations occur
  if (['POST', 'PUT', 'DELETE'].includes(req.method) && url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    event.waitUntil(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const isFullRestore = url.pathname.startsWith('/api/restore');
          const keys = await cache.keys();
          for (const k of keys) {
            const kUrl = new URL(k.url);
            if ((isFullRestore && kUrl.pathname.startsWith('/api/')) ||
                kUrl.pathname === url.pathname ||
                (url.pathname.startsWith('/api/trades') && kUrl.pathname.startsWith('/api/trades')) ||
                (url.pathname.startsWith('/api/watchlist') && kUrl.pathname.startsWith('/api/watchlist')) ||
                (url.pathname.startsWith('/api/drawings') && kUrl.pathname.startsWith('/api/drawings')) ||
                (url.pathname.startsWith('/api/workspaces') && kUrl.pathname.startsWith('/api/workspaces')) ||
                (url.pathname.startsWith('/api/alerts') && kUrl.pathname.startsWith('/api/alerts')) ||
                (url.pathname.startsWith('/api/datasets') && kUrl.pathname.startsWith('/api/datasets'))) {
              await cache.delete(k);
            }
          }
        } catch (_) {}
      })
    );
    return;
  }

  // Ignore non-GET requests or websocket / cross-origin requests
  if (req.method !== 'GET' || !url.protocol.startsWith('http') || url.origin !== self.location.origin) {
    return;
  }

  // 1. Navigation / HTML pages (Network First with Cache Fallback for instant update on PWA launch)
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // 2. Static Assets (Network First, fallback to Cache with ignoreSearch)
  if (
    url.origin === self.location.origin &&
    (url.pathname.endsWith('.css') ||
     url.pathname.endsWith('.js') ||
     url.pathname.endsWith('.json') ||
     url.pathname.endsWith('.png') ||
     url.pathname.endsWith('.svg') ||
     url.pathname.includes('/icons/'))
  ) {
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // 3. Market Data & API Endpoints (Network First, fallback to cached response if offline)
  if (url.pathname.startsWith('/api/')) {
    // Never cache status probes, agent commands, live orderbook, or unbounded external proxy/sync endpoints
    if (
      url.pathname === '/api/status' ||
      url.pathname.startsWith('/api/agent/') ||
      url.pathname === '/api/orderbook' ||
      url.pathname.startsWith('/api/yahoo') ||
      url.pathname.startsWith('/api/calendar') ||
      url.pathname.startsWith('/api/sync') ||
      url.pathname.startsWith('/api/push-')
    ) {
      event.respondWith(fetch(req));
      return;
    }
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      }).catch(() => {
        return caches.match(req);
      })
    );
    return;
  }

  // Default network pass-through
  event.respondWith(fetch(req).catch(() => caches.match(req)));
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch (e) { data = { title: 'OmniChart Studio', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'OmniChart Studio', {
    body: data.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'omnichart-alert', renotify: true, data: { url: data.url || '/' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});

