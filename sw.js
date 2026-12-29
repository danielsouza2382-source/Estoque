// App único da loja (Bebidas, Cozinha e Limpeza). Guarda tudo para abrir mesmo sem internet.
// Ao publicar uma versão nova, troque o número abaixo.
const VERSAO = 'fechamento-v68';
const BASE = ['./', './bebidas/', './cozinha/', './limpeza/', './sync.js', './lock.js', './manifest-v2.webmanifest?v=32', './icons/mcb-192.png', './icons/mcb-512.png', './icons/mcb-maskable-512.png', './icons/mcb-apple-180.png', './icons/mcb-32.png', './brand/monarca.svg', './bebidas/icons/icon-192.png',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png',
  './cozinha/icons/icon-192.png', './limpeza/icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => Promise.all(BASE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('fechamento-') && k !== VERSAO).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cada página fica guardada pelo próprio endereço (sem ?…), para a entrada, bebidas, cozinha e limpeza não se misturarem.
const chave = u => { const x = new URL(u); x.search = ''; x.hash = ''; if (x.pathname.endsWith('/index.html')) x.pathname = x.pathname.slice(0, -10); return x.href; };

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // A página: tenta a versão mais nova; sem internet, usa a guardada.
  if (req.mode === 'navigate') {
    const k = chave(req.url);
    e.respondWith(
      fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
        .then(res => {
          if (res.ok) { const copia = res.clone(); caches.open(VERSAO).then(c => c.put(k, copia)); }
          return res;
        })
        .catch(() => caches.match(k).then(r => r || caches.match(new URL('./', self.registration.scope).href)))
    );
    return;
  }

  // Ícones, manifesto, sincronização e fontes: usa o guardado e atualiza por trás.
  const fonte = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com' || url.hostname === 'www.gstatic.com';
  if (url.origin === self.location.origin || fonte) {
    e.respondWith(
      caches.open(VERSAO).then(c =>
        c.match(req).then(guardado => {
          const rede = fetch(req)
            .then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; })
            .catch(() => guardado);
          return guardado || rede;
        })
      )
    );
  }
});
