// The X&Y Songbook service worker: keeps the app itself on the device so it opens with no signal.
// Songs are stored separately by Firebase on the device.
const VERSION = 'xy-songbook-202612151119';
const FILES = ['./', './index.html', './app.js', './config.js', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './logo.png', "./fonts/barlow-semi-condensed-400.woff2", "./fonts/barlow-semi-condensed-700.woff2", "./fonts/bricolage-grotesque.woff2", "./fonts/caveat.woff2", "./fonts/dm-sans.woff2", "./fonts/figtree.woff2", "./fonts/fredoka.woff2", "./fonts/inter.woff2", "./fonts/jetbrains-mono.woff2", "./fonts/josefin-sans.woff2", "./fonts/lexend.woff2", "./fonts/montserrat.woff2", "./fonts/nunito.woff2", "./fonts/oswald.woff2", "./fonts/outfit.woff2", "./fonts/plus-jakarta-sans.woff2", "./fonts/poppins-400.woff2", "./fonts/poppins-700.woff2", "./fonts/quicksand.woff2", "./fonts/raleway.woff2", "./fonts/roboto-condensed.woff2", "./fonts/rubik.woff2", "./fonts/sora.woff2", "./fonts/space-grotesk.woff2", "./fonts/syne.woff2", "./fonts/unbounded.woff2", "./fonts/work-sans.woff2"];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase traffic goes straight to the network
  const key = req.mode === 'navigate' ? './index.html' : req;
  // With signal: get the newest version (giving up after 4 seconds). No signal: use the saved copy.
  e.respondWith(caches.open(VERSION).then(async cache => {
    const timeout = new Promise(r => setTimeout(() => r(null), 4000));
    const net = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    const res = await Promise.race([net, timeout]);
    if (res && res.ok) return res;
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('Offline and this file is not saved yet.', { status: 503 });
  }));
});
