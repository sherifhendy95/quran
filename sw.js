// يحفظ التطبيق كاملًا على الجهاز. VERSION يكتبه tools/release.mjs من محتوى الملفات
const VERSION = 'fd73fa9cfe';
const CACHE = `mushaf-${VERSION}`;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/audio.js', 'js/khatma.js', 'js/link.js', 'js/pages.js', 'js/remind.js', 'js/summary.js', 'js/sync.js', 'js/quran.js', 'js/reader.js', 'js/sheet.js', 'js/store.js', 'js/ui.js', 'js/wird.js',
  'data/quran.json', 'data/mushaf/shapes.bin', 'data/tafsir.json', 'data/words.json',
  'fonts/UthmanicHafs-v3.ttf', 'fonts/readex-pro-arabic-wght-normal.woff2', 'fonts/readex-pro-latin-wght-normal.woff2', 'fonts/noto-naskh-arabic-arabic-wght-normal.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // reload: يتجاوز نسخة المتصفح المؤقتة حتى لا تختلط ملفات إصدارين
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('mushaf-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  // صفحات الأدوات في tools/ ليست من التطبيق
  if (url.href.startsWith(`${self.registration.scope}tools/`)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit ?? fetch(e.request);
  })());
});
