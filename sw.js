// Guarda o app no celular para abrir mesmo sem internet.
// Ao publicar uma versão nova, troque o número abaixo.
const VERSAO = 'fechamento-v41';
const BASE = ['./', './index.html', './manifest-v2.webmanifest?v=28', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('fechamento-') && k !== VERSAO).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // A página: tenta a versão mais nova; sem internet, usa a guardada.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
        .then(res => {
          if (res.ok) { const copia = res.clone(); caches.open(VERSAO).then(c => c.put('./index.html', copia)); }
          return res;
        })
        .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
    );
    return;
  }

  // Ícones, manifesto e fontes: usa o guardado e atualiza por trás.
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
