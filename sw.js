/* Service worker: stran se odpre tudi brez povezave, podatki pa so vedno sveži.
   - data/* (sheets.json): nikoli iz predpomnilnika (aplikacija ima svojo rezervo v localStorage)
   - lastne datoteke (html/js/css): najprej omrežje, ob izpadu predpomnilnik (posodobitve pridejo takoj)
   - zunanje (Chart.js, pisave): predpomnilnik, v ozadju osveži */
const CACHE = 'ludus-scores-v5';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/elo.js', 'js/model.js', 'js/stats.js', 'js/config.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.pathname.includes('/api/') || u.pathname.includes('/data/')) return; /* podatki: vedno omrežje, tudi z drugega naslova */
  if (u.origin === location.origin) {
    if (u.pathname.includes('/data/') || u.pathname.includes('/api/')) return; /* podatki: vedno omrežje */
    e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); } return res; }).catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  } else {
    e.respondWith(caches.match(r).then(m => { const n = fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); } return res; }).catch(() => m); return m || n; }));
  }
});
