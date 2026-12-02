/* ============================================================
 * GeoPWA — sw.js
 * Service Worker: precache de la app shell + caché runtime.
 * ============================================================ */
'use strict';

const VERSION = 'geopwa-v4';
const APP_SHELL = [
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
  './icons/icon-96.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];
const APP_SHELL_PATHS = new Set(APP_SHELL.map((path) => new URL(path, self.registration.scope).pathname));
const LEAFLET_CDN_ORIGIN = 'https://cdn.jsdelivr.net';
const LEAFLET_CDN_PATHS = new Set([
  '/npm/leaflet@1.9.4/dist/leaflet.js',
  '/npm/leaflet@1.9.4/dist/leaflet.css',
]);
let cacheQuotaExceeded = false;

function isPreservedCacheEntry(request) {
  const url = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  const appRoot = scopeUrl.pathname;

  return (url.origin === self.location.origin &&
    (url.pathname === appRoot || APP_SHELL_PATHS.has(url.pathname))) ||
    (url.origin === LEAFLET_CDN_ORIGIN && LEAFLET_CDN_PATHS.has(url.pathname));
}

async function removeOldRuntimeEntries() {
  const keys = await caches.keys();
  for (const key of keys) {
    if (!key.startsWith('geopwa-') || key === VERSION) continue;

    const cache = await caches.open(key);
    for (const request of await cache.keys()) {
      if (!isPreservedCacheEntry(request)) await cache.delete(request);
    }
  }
}

async function hasCompleteAppShell() {
  const cache = await caches.open(VERSION);
  const responses = await Promise.all(APP_SHELL.map((path) =>
    cache.match(new Request(new URL(path, self.registration.scope)))
  ));
  return responses.every(Boolean);
}

/* Instalación: liberar caché runtime antigua antes de precargar el app shell */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await removeOldRuntimeEntries();
      try {
        const cache = await caches.open(VERSION);
        await cache.addAll(APP_SHELL);
      } catch (error) {
        if (!error || error.name !== 'QuotaExceededError') throw error;
        cacheQuotaExceeded = true;
        console.error('No se pudo precargar el app shell por falta de cuota; se conservará la caché anterior.', error);
      }
      await self.skipWaiting();
    })()
  );
});

/* Activación: limpiar cachés antiguas */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const shellComplete = await hasCompleteAppShell();
      cacheQuotaExceeded = !shellComplete;
      if (shellComplete) {
        const keys = await caches.keys();
        await Promise.all(keys
          .filter((key) => key.startsWith('geopwa-') && key !== VERSION)
          .map((key) => caches.delete(key)));
      }
      await self.clients.claim();
    })()
  );
});

function offlineResponse(request) {
  const contentType = request.destination === 'document'
    ? 'text/html; charset=utf-8'
    : request.destination === 'script'
      ? 'text/javascript; charset=utf-8'
      : request.destination === 'style'
        ? 'text/css; charset=utf-8'
        : 'text/plain; charset=utf-8';
  const body = request.destination === 'document'
    ? '<!doctype html><meta charset="utf-8"><title>GeoPWA sin conexión</title><p>Esta página no está disponible sin conexión.</p>'
    : '';

  return new Response(body, {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' },
  });
}

async function getCached(cacheKey) {
  try {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const keys = await caches.keys();
    for (const key of keys) {
      if (!key.startsWith('geopwa-') || key === VERSION) continue;
      const previousCache = await caches.open(key);
      const previousResponse = await previousCache.match(cacheKey);
      if (previousResponse) return previousResponse;
    }
    return undefined;
  } catch (error) {
    console.warn('No se pudo leer la caché de GeoPWA:', error);
    return undefined;
  }
}

async function fetchAndCache(request, cacheKey, cached) {
  try {
    const response = await fetch(request);
    if (!cacheQuotaExceeded && (response.ok || response.type === 'opaque')) {
      try {
        const cache = await caches.open(VERSION);
        await cache.put(cacheKey, response.clone());
      } catch (error) {
        if (error && error.name === 'QuotaExceededError') cacheQuotaExceeded = true;
        console.warn('No se pudo guardar el recurso en caché:', request.url, error);
      }
    }
    return response;
  } catch (error) {
    if (cached) return cached;
    console.warn('No se pudo cargar el recurso:', request.url, error);
    return offlineResponse(request);
  }
}

/* Fetch: actualizar desde red y usar la copia almacenada si falla la conexión */
self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    const scopeUrl = new URL(self.registration.scope);
    const indexUrl = new URL('index.html', scopeUrl);
    const isAppNavigation = request.mode === 'navigate' &&
      (url.pathname === scopeUrl.pathname || url.pathname === indexUrl.pathname);
    const isAppShellResource = APP_SHELL_PATHS.has(url.pathname);

    if (!isAppNavigation && !isAppShellResource) return;

    const cacheKey = isAppNavigation ? new Request(indexUrl) : request;
    event.respondWith(
      getCached(cacheKey).then((cached) => fetchAndCache(request, cacheKey, cached))
    );
    return;
  }

  if (url.origin !== LEAFLET_CDN_ORIGIN || !LEAFLET_CDN_PATHS.has(url.pathname)) return;

  event.respondWith(
    getCached(request).then((cached) => fetchAndCache(request, request, cached))
  );
});