/* KaryaFlow service worker — cache the app shell, never cache API/webhook calls. */
const CACHE = 'karyaflow-v10';
const SHELL = [
  './', './index.html', './app.js', './styles.css',
  './manifest.webmanifest', './icon.svg'
];

self.addEventListener('install', e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', e=>{
  const url = new URL(e.request.url);
  // Never cache live engine traffic
  if(url.pathname.startsWith('/api/') || url.pathname.startsWith('/webhook')) return;
  if(e.request.method !== 'GET') return;
  // Stale-while-revalidate for shell + recipes
  e.respondWith(
    caches.match(e.request).then(hit=>{
      const net = fetch(e.request).then(res=>{
        if(res && res.ok){ const copy=res.clone(); caches.open(CACHE).then(c=>c.put(e.request, copy)); }
        return res;
      }).catch(()=>hit);
      return hit || net;
    })
  );
});
