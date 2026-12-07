// Life OS — service worker: abre rápido e funciona sem internet (a casca do app).
// Os dados (Supabase) sempre vão para a rede.
const CACHE = 'lifeos-v38';
const CASCA = ['./', 'index.html', 'estilo.css', 'visual.css', 'tema.css', 'componentes.js', 'app.js', 'nucleo.js', 'dados.js', 'financas.js', 'saude.js', 'saude-b.js', 'saude-c.js', 'projetos.js', 'compras.js', 'chat.js', 'missoes.js', 'missoes-nucleo.js', 'compras-nucleo.js', 'pets.js', 'manifest.webmanifest',
  'icones/favicon-32.png', 'icones/icone-192.png', 'icones/apple-touch-icon.png'];

self.addEventListener('install', (ev) => {
  // cache: 'reload' busca direto no servidor, sem usar o cache HTTP do navegador
  // (o GitHub Pages manda guardar por 10 min, o que trazia arquivos antigos para a versão nova)
  ev.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(CASCA.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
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
  // devolve do cache na hora e atualiza em segundo plano (os próprios arquivos sempre conferidos no servidor)
  ev.respondWith(caches.open(CACHE).then(async (c) => {
    const guardado = await c.match(req, { ignoreSearch: proprio });
    // (pela URL: um pedido de navegação não pode ser copiado com outras opções)
    const rede = fetch(proprio ? req.url : req, proprio ? { cache: 'no-cache' } : undefined)
      .then((r) => { if (r.ok) c.put(req, r.clone()); return r; })
      .catch(() => guardado);
    return guardado || rede;
  }));
});
