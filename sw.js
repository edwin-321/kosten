// App startet auch ohne Netz. Daten von GitHub und der Zugang werden hier nie gespeichert.
const CACHE = 'kosten-v1', FILES = ['./', 'style.css', 'crypto.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith('kosten-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('access.json')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(e.request, {cache: 'no-cache', signal: AbortSignal.timeout(4000)});
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch { return await c.match(e.request, {ignoreSearch: true}) || Response.error(); }
  })());
});
