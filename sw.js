// Life OS — service worker: abre rápido e funciona sem internet (a casca do app).
// Os dados (Supabase) sempre vão para a rede.
const CACHE = 'lifeos-v5';
const CASCA = ['./', 'index.html', 'estilo.css', 'app.js', 'nucleo.js', 'dados.js', 'financas.js', 'manifest.webmanifest',
  'icones/icone.svg', 'icones/icone-192.png', 'icones/apple-touch-icon.png'];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const proprio = url.origin === self.location.origin;
  const cdn = url.hostname === 'cdn.jsdelivr.net';
  if (!proprio && !cdn) return; // Supabase e o resto: direto na rede
  // devolve do cache na hora e atualiza em segundo plano
  ev.respondWith(caches.open(CACHE).then(async (c) => {
    const guardado = await c.match(req, { ignoreSearch: proprio });
    const rede = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => guardado);
    return guardado || rede;
  }));
});
