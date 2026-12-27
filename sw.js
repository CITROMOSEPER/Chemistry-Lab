/* Offline support (as in Whiteboard). Network first, so an online visit always gets the newest
   version; when the network is missing or too slow, the last copy saved on this device is used. */
const CACHE = 'chemistrylab-v6';
const CORE = [
  './', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  // Present only in the multi-file (development) layout; missing files are skipped.
  'css/wb.css', 'css/style.css', 'js/util.js', 'js/i18n.js', 'js/lang-data.js', 'js/lang.js', 'js/data.js', 'js/react.js', 'js/danger.js', 'js/chem.js', 'js/parts.js', 'js/world.js', 'js/files.js', 'js/board.js', 'js/editor.js', 'js/graph.js', 'js/icons.js', 'js/examples.js', 'js/rows.js', 'js/bench.js', 'js/store.js', 'js/ai.js', 'js/richtext.js', 'js/nova.js', 'js/novascene.js', 'js/io.js', 'js/pdf.js', 'js/qr.js', 'js/p2p.js', 'js/share.js', 'js/live.js', 'js/gallery.js', 'js/sync.js', 'js/picker.js', 'js/app.js',
  // pdf.js, for opening PDFs offline too.
  'js/vendor/pdfjs/pdf.min.js', 'js/vendor/pdfjs/pdf.worker.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()                                          // (only this app's own: its sister apps, at the same address, keep theirs)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('chemistrylab-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('./') : undefined);
    // 'no-cache' asks the server every time (an unchanged file costs only a "not modified" reply).
    // Without it the browser may hand back a stylesheet or script from its own short-term cache
    // while the page itself is already the new version, so a release shows half old, half new.
    const fresh = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    if (!saved) return fresh;
    // Give the network a moment; fall back to the saved copy if it is down or slow.
    const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), 2500));
    return Promise.race([fresh.catch(() => saved), timeout]);
  })());
});
