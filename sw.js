/* عدّاد الركعات — service worker
   الهدف: التطبيق يفتح من غير نت بعد أول مرة، والموديل (MediaPipe) يتكاش بعد أول تحميل. */

const VERSION = 'v4-2026-12-31';
const SHELL_CACHE = 'rakat-shell-' + VERSION;
const MODEL_CACHE = 'rakat-model-v1';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL.map(async (url) => {
      try { await cache.add(new Request(url, { cache: 'reload' })); } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, MODEL_CACHE];
    const names = await caches.keys();
    await Promise.all(names.filter((n) => keep.indexOf(n) === -1).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// الموديل والـwasm بييجوا من خارج الموقع — بنكاشهم أول ما يتحمّلوا.
// مهم: ملف الموديل نفسه (pose_landmarker_lite.task) بييجي من
// storage.googleapis.com/mediapipe-models/... مش من jsdelivr.
// من غير الشرط التاني ده الموديل ما بيتكاشش خالص، والتطبيق بيفتح من غير نت
// وبعدين يموت على "الموديل مش بيتحمّل".
function isModelAsset(url) {
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.indexOf('/npm/@mediapipe/') !== -1) return true;
  if (url.hostname === 'storage.googleapis.com' && url.pathname.indexOf('/mediapipe-models/') !== -1) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // ١) صفحات الموقع نفسه
  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith((async () => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put('./index.html', fresh.clone());
          }
          return fresh;
        } catch (e) {
          const cache = await caches.open(SHELL_CACHE);
          return (await cache.match('./index.html')) ||
                 (await cache.match('./')) ||
                 new Response('offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        }
      })());
      return;
    }

    event.respondWith((async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put(request, fresh.clone());
        }
        return fresh;
      } catch (e) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  // ٢) موديل MediaPipe والـwasm
  if (isModelAsset(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(MODEL_CACHE);
      const hit = await cache.match(url.href);
      if (hit) return hit;
      try {
        const fresh = await fetch(request);
        // بنكاش الرد الكامل بس (مش 206 ولا نص ملف)، وإلا الـcache.put بيرفض
        if (fresh && ((fresh.ok && fresh.status === 200) || fresh.type === 'opaque')) {
          cache.put(url.href, fresh.clone());
        }
        return fresh;
      } catch (e) {
        return new Response('', { status: 504 });
      }
    })());
  }
});
