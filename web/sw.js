/**
 * OmniChart Studio - Service Worker for PWA (Offline & Fast App Shell Loading)
 */

const CACHE_NAME = 'omnichart-pwa-v69';
const API_CACHE_NAME = 'omnichart-api-v69';
const API_CACHE_MAX_ENTRIES = 80;
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/fonts/fonts.css',
  '/fonts/jakarta-cyrillic-ext.woff2',
  '/fonts/jakarta-latin-ext.woff2',
  '/fonts/jakarta-latin.woff2',
  '/fonts/jakarta-vietnamese.woff2',
  '/fonts/jetbrains-cyrillic-ext.woff2',
  '/fonts/jetbrains-cyrillic.woff2',
  '/fonts/jetbrains-greek.woff2',
  '/fonts/jetbrains-latin-ext.woff2',
  '/fonts/jetbrains-latin.woff2',
  '/fonts/jetbrains-vietnamese.woff2',
  '/styles.css?v=69',
  '/indicator_guides.js?v=69',
  '/app.js?v=69',
  '/chart_engine.js?v=69',
  '/indicators_engine.js?v=69',
  '/strategy_tester.js?v=69',
  '/pro_features.js?v=69',
  '/venice_ai.js?v=69',
  '/data/btc_lth_daily.json',
  '/data/stock_fundamentals_snapshot.json',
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
  '/api/futures',
  '/api/status',
  '/api/backup',
  '/api/restore',
  '/api/reset',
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
    const isFullClear = pathname.startsWith('/api/restore') || pathname.startsWith('/api/reset');
    const keys = await cache.keys();
    for (const k of keys) {
      const kPath = new URL(k.url).pathname;
      if (
        (isFullClear && kPath.startsWith('/api/')) ||
        kPath === pathname ||
        (pathname.startsWith('/api/trades') && kPath.startsWith('/api/trades')) ||
        (pathname.startsWith('/api/watchlist') && (kPath.startsWith('/api/watchlist') || kPath.startsWith('/api/tickers'))) ||
        (pathname.startsWith('/api/drawings') && kPath.startsWith('/api/drawings')) ||
        (pathname.startsWith('/api/workspaces') && kPath.startsWith('/api/workspaces')) ||
        (pathname.startsWith('/api/alerts') && kPath.startsWith('/api/alerts')) ||
        (pathname.startsWith('/api/scripts') && kPath.startsWith('/api/scripts')) ||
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
      const coreAssets = ['/', '/index.html'];
      await Promise.all(
        coreAssets.map(async (asset) => {
          const res = await fetch(asset, { cache: 'no-cache' });
          if (!res || res.status !== 200) {
            throw new Error(`Core app shell precache failed for ${asset}`);
          }
          await cache.put(asset, res);
        })
      );
      await Promise.allSettled(
        STATIC_ASSETS.filter(a => !coreAssets.includes(a)).map(async (asset) => {
          const res = await fetch(asset, { cache: 'no-cache' });
          if (res && res.status === 200) {
            await cache.put(asset, res);
          }
        })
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
      fetch(req, { cache: 'no-cache' }).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)));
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

  // 2. Market Data & API Endpoints (check BEFORE static extensions like .json)
  if (url.pathname.startsWith('/api/')) {
    if (shouldBypassApiCache(url.pathname)) {
      event.respondWith(
        fetch(req, { cache: 'no-store' }).catch(() => offlineJsonResponse('Offline'))
      );
      return;
    }
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          event.waitUntil(
            caches.open(API_CACHE_NAME).then(async (cache) => {
              await cache.put(req, clone);
              await trimCache(cache, API_CACHE_MAX_ENTRIES);
            })
          );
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

  // 3. Static Assets (Network First, fallback to Cache with ignoreSearch)
  if (
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.json') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.includes('/icons/')
  ) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)));
        }
        return networkRes;
      }).catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        return hit || new Response('', { status: 504 });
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
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { title: 'OmniChart Studio', body: event.data.text() };
    }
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
          const sameUrl = c.url === targetUrl || (targetUrl === self.location.origin + '/' && c.url.startsWith(self.location.origin + '/') && !c.url.slice(self.location.origin.length + 1));
          if (!sameUrl && typeof c.navigate === 'function') {
            try { await c.navigate(targetUrl); } catch (_) {}
          }
          return c.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
