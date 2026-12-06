// choki service worker: what this browser has fetched once comes back at once.
// - pages: asked from the network first (so an update shows up straight away); if the network is slow
//   (over 1.5 s) or down, the copy from the last visit is shown instead.
// - everything else on this site (script, fonts, pictures): served from the cache at once and
//   refreshed in the background for next time. The script's name carries a hash, so a new version
//   is a new file and never mixes with an old page.
// - PDFs are left alone (large, and the browser's own viewer fetches them in pieces).
// To retire it: replace this file with one that calls self.registration.unregister().
const CACHE = 'choki-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const keep = (cache, req, res) => {
  if (res.ok && res.type === 'basic') cache.put(req, res.clone());
  return res;
};

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/pdf/') || url.pathname === '/sw.js') return;

  if (req.mode === 'navigate') {
    ev.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const net = fetch(req).then((res) => keep(cache, req, res));
      ev.waitUntil(net.catch(() => {}));
      const slow = new Promise((r) => setTimeout(r, 1500)).then(() => cache.match(req));
      try {
        return (await Promise.race([net, slow.then((hit) => hit ?? net)]));
      } catch {
        return (await cache.match(req)) ?? Response.error();
      }
    })());
    return;
  }

  ev.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    const net = fetch(req).then((res) => keep(cache, req, res));
    if (hit) {
      ev.waitUntil(net.catch(() => {}));
      return hit;
    }
    return net;
  })());
});
