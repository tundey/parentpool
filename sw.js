// Lets ParentPool be installed and opened without a connection.
// Our own files: newest version from the network, saved copy if the network fails or is slow.
// The family's records are not handled here. Firestore keeps its own saved copy.
// If you add or rename a file in the app, update this list. A test checks it.
const CACHE = 'parentpool-1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js?v=3', 'js/backup.js', 'js/calc.js', 'js/config.js', 'js/install.js', 'js/letters.js', 'js/lock.js', 'js/mail.js', 'js/remind.js', 'js/shape.js', 'js/store-demo.js', 'js/store-firebase.js',
  'fonts/red-hat-display.woff2', 'fonts/red-hat-text.woff2', 'img/logo.svg', 'img/logo-light.svg', 'img/mail-logo.png', 'img/mail-wave.png', 'img/favicon.svg', 'img/favicon-32.png', 'img/icon-180.png', 'img/icon-192.png'];
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const PARTS = ['app', 'auth', 'firestore', 'functions'].map(p => `${SDK}firebase-${p}.js`);

// Firebase's own files are saved too, so it works offline after a single visit. Missing one does not stop the rest.
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(async c => { await c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' }))); await Promise.allSettled(PARTS.map(p => c.add(p))); }).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('parentpool-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// Other sites on the same github.io address share this storage, so look only in our own cache.
const saved = async (req, opt) => (await caches.open(CACHE)).match(req, opt);
const save = async (req, res) => { if (res.ok) await (await caches.open(CACHE)).put(req, res.clone()); return res; };
async function fresh(req) {
  const old = await saved(req, { ignoreSearch: req.mode === 'navigate' }) || (req.mode === 'navigate' ? await saved('index.html') : undefined);
  // GitHub Pages lets browsers keep files for ten minutes. no-cache checks for a newer one, so files never mix versions.
  const net = fetch(req, { cache: 'no-cache' }).then(r => save(req, r));
  if (!old) return net;
  net.catch(() => {});
  return Promise.race([net.catch(() => old), new Promise(r => setTimeout(r, 4000, old))]);
}
self.addEventListener('fetch', e => {
  const { request: req } = e, url = new URL(req.url);
  if (req.method !== 'GET' || url.searchParams.has('check')) return;   // the check for a new version always asks the site
  if (url.href.startsWith(SDK)) e.respondWith(saved(req).then(hit => hit || fetch(req).then(r => save(req, r))));   // versioned, never changes
  else if (url.origin === location.origin) e.respondWith(fresh(req));
});
