/**
 * OmniChart Studio - Service Worker for PWA (Offline & Fast App Shell Loading)
 */

const CACHE_NAME = 'omnichart-pwa-v67';
const API_CACHE_NAME = 'omnichart-api-v67';
const API_CACHE_MAX_ENTRIES = 80;
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css?v=64',
  '/indicator_guides.js?v=67',
  '/app.js?v=67',
  '/chart_engine.js?v=67',
  '/indicators_engine.js?v=67',
  '/strategy_tester.js?v=67',
  '/pro_features.js?v=67',
  '/venice_ai.js?v=67',
  '/manifest.json',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192-maskable.png',
  '/icons/icon-512-maskable.png',
  '/icons/apple-touch-icon.png'
];

const NO_CACHE_API_PREFIXES = [
  '/api/agent/',
  '/api/orderbook',
  '/api/status',
  '/api/push-vapid',
  '/api/backup',
  '/api/restore',
  '/api/reset',
  '/api/push-send',
  '/api/sync',
  '/api/yahoo',
  '/api/fundamentals',
  '/api/macro/',
  '/api/calendar',
  '/api/predictions',
  '/api/onchain',
  '/api/push-'
];

function shouldBypassApiCache(pathname) {
  return NO_CACHE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const toDelete = keys.length - maxEntries;
  for (let i = 0; i < toDelete; i++) {
    await cache.delete(keys[i]);
  }
}

async function invalidateApiCacheForMutation(pathname) {
  try {
    const cache = await caches.open(API_CACHE_NAME);
    const isFullRestore = pathname.startsWith('/api/restore');
    const keys = await cache.keys();
    for (const k of keys) {
      const kPath = new URL(k.url).pathname;
      if (
        (isFullRestore && kPath.startsWith('/api/')) ||
        kPath === pathname ||
        (pathname.startsWith('/api/trades') && kPath.startsWith('/api/trades')) ||
        (pathname.startsWith('/api/watchlist') && (kPath.startsWith('/api/watchlist') || kPath.startsWith('/api/tickers'))) ||
        (pathname.startsWith('/api/drawings') && kPath.startsWith('/api/drawings')) ||
        (pathname.startsWith('/api/workspaces') && kPath.startsWith('/api/workspaces')) ||
        (pathname.startsWith('/api/alerts') && kPath.startsWith('/api/alerts')) ||
        (pathname.startsWith('/api/datasets') && (kPath.startsWith('/api/datasets') || kPath.startsWith('/api/klines')))
      ) {
        await cache.delete(k);
      }
    }
  } catch (_) {}
}

function offlineJsonResponse(message = 'Offline') {
  return new Response(JSON.stringify({ error: message, offline: true }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' }
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        STATIC_ASSETS.map((asset) =>
          fetch(asset, { cache: 'no-cache' }).then((res) => {
            if (res && res.ok) return cache.put(asset, res);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== API_CACHE_NAME) {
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

  // Invalidate cached GET queries deterministically when API mutations succeed
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method) && url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(req).then(async (networkRes) => {
        if (networkRes && networkRes.ok) {
          await invalidateApiCacheForMutation(url.pathname);
        }
        return networkRes;
      }).catch(() => offlineJsonResponse('Offline mutation failed'))
    );
    return;
  }

  // Ignore non-GET requests or websocket / cross-origin requests
  if (req.method !== 'GET' || !url.protocol.startsWith('http') || url.origin !== self.location.origin) {
    return;
  }

  // 1. Navigation / HTML pages (Network First with Cache Fallback)
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      }).catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const shell = await caches.match('/index.html');
        return shell || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      })
    );
    return;
  }

  // 2. Static Assets (Network First, fallback to Cache with ignoreSearch)
  if (
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.json') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.includes('/icons/')
  ) {
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      }).catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        return hit || new Response('', { status: 504 });
      })
    );
    return;
  }

  // 3. Market Data & API Endpoints (Bounded cache; exclude sensitive/volatile/proxy endpoints)
  if (url.pathname.startsWith('/api/')) {
    if (shouldBypassApiCache(url.pathname)) {
      event.respondWith(
        fetch(req, { cache: 'no-store' }).catch(() => offlineJsonResponse('Offline'))
      );
      return;
    }
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(API_CACHE_NAME).then(async (cache) => {
            await cache.put(req, clone);
            await trimCache(cache, API_CACHE_MAX_ENTRIES);
          });
        }
        return networkRes;
      }).catch(async () => {
        const apiCache = await caches.open(API_CACHE_NAME);
        const hit = await apiCache.match(req);
        return hit || offlineJsonResponse('Offline cached data unavailable');
      })
    );
    return;
  }

  // Default network pass-through
  event.respondWith(
    fetch(req).catch(async () => {
      const hit = await caches.match(req);
      return hit || new Response('', { status: 504 });
    })
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch (e) {
    data = { title: 'OmniChart Studio', body: event.data ? event.data.text() : '' };
  }
  const tag = data.tag || `omnichart-alert-${Date.now()}`;
  event.waitUntil(
    self.registration.showNotification(data.title || 'OmniChart Studio', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag,
      renotify: true,
      data: { url: data.url || '/' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '/';
  let targetUrl = self.location.origin + '/';
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin === self.location.origin) {
      targetUrl = parsed.href;
    }
  } catch (_) {}

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (cs) => {
      for (const c of cs) {
        if ('focus' in c) {
          if (typeof c.navigate === 'function') {
            try { await c.navigate(targetUrl); } catch (_) {}
          }
          return c.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
