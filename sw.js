// 离线缓存（PWA）：
//  - 照片、字体、第三方库：缓存优先（不常变，第二次打开直接从本地读）
//  - 页面、脚本、样式、数据：网络优先，断网时用缓存（改了代码刷新就能看到）
const CACHE = 'fairy-atlas-v5';
const CORE = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon.svg',
  'vendor/d3.min.js', 'vendor/globe.gl.min.js',
  'js/main.js', 'js/data.js', 'js/cities.js', 'js/regions.js', 'js/countries/cn.js', 'js/countries/us.js',
  ...['ea', 'sea', 'sa', 'me', 'eu', 'ru', 'af', 'oc', 'ca', 'la', 'sam'].map((r) => `js/countries/${r}.js`),
  'js/map.js', 'js/globe.js', 'js/search.js', 'js/store.js',
  'data/world.json', 'data/china.json', 'data/usa.json', 'data/photos.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const cacheFirst = /\/(photos|vendor)\//;
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (cacheFirst.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    })));
  } else {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
