/* Padrão de acesso (desenho de 9 pontos) para Bebidas e Cozinha.
   O padrão é o mesmo em todos os aparelhos da loja (sincronizado) e só a líder troca, com o PIN de líder.
   Depois de desbloquear, o aparelho fica liberado por 12 horas (um turno). */
(function () {
  const SRC = document.currentScript ? document.currentScript.src : location.href;
  const K = 'monarca-acesso', OK = 'monarca-acesso-ok', TURNO = 12 * 3600e3;
  const PIN_LOJA = '155104664';
  const hashN = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return String(h >>> 0); };
  const hp = seq => hashN('monarca-padrao|' + seq);
  const DEF = hp('14789'); // padrão inicial: um "L" (até a líder trocar)
  const J = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const W = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const L = J(K, {});
  const cur = () => (L.lock && L.lock.h) || DEF;
  const okNow = () => { const o = J(OK, null); return !!(o && o.h === cur() && Date.now() - o.t < TURNO); };
  const leaderPin = () => { const s = J('limpeza-v1', null); return (s && s.cfg && s.cfg.pin) || PIN_LOJA; };
  const guard = /\/(bebidas|cozinha)\//.test(location.pathname);
  let MS = null;

  const css = `
  #mlk{position:fixed;inset:0;z-index:2147483000;background:#0b0b0b;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:calc(env(safe-area-inset-top) + 18px) 18px calc(env(safe-area-inset-bottom) + 18px);font-family:Archivo,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center;overflow:auto}
  #mlk .lg{height:84px;margin-bottom:14px}
  #mlk h2{margin:0;font-size:22px;color:#fff100;font-weight:900}
  #mlk p{margin:6px 0 0;color:#bdbdbd;font-weight:700;font-size:14.5px;min-height:20px;max-width:340px}
  #mlk p.err{color:#ff6b6b}#mlk p.ok{color:#3ddc84}
  #mlk .pad{width:min(78vw,300px);aspect-ratio:1;margin:22px 0 10px;touch-action:none;user-select:none;-webkit-user-select:none}
  #mlk .pad circle.d{fill:#2a2a2a;stroke:#3a3a3a;stroke-width:2}
  #mlk .pad circle.d.on{fill:#fff100;stroke:#fff100}
  #mlk .pad circle.d.bad{fill:#ff6b6b;stroke:#ff6b6b}
  #mlk .pad polyline{fill:none;stroke:#fff100;stroke-width:7;stroke-linecap:round;stroke-linejoin:round;opacity:.85}
  #mlk .pad.bad polyline{stroke:#ff6b6b}
  #mlk .lk{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:12px}
  #mlk button{border:2px solid #3a3a3a;background:#161616;color:#fff;border-radius:12px;padding:10px 14px;font:inherit;font-weight:800;font-size:14.5px}
  #mlk button.y{background:#fff100;color:#0b0b0b;border-color:#fff100}
  #mlk input{border:2px solid #3a3a3a;background:#161616;color:#fff;border-radius:12px;padding:12px;font:inherit;font-size:20px;width:180px;text-align:center;letter-spacing:6px;-webkit-text-security:disc;margin-top:16px}
  #mlk input:focus{outline:none;border-color:#fff100}
  html.mlk-on body{overflow:hidden}`;

  function el(h) { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; }
  const logo = () => { try { return new URL('brand/monarca.svg', SRC).href; } catch (e) { return ''; } };

  /* desenho de 9 pontos */
  function pad(box, onDone) {
    const P = [[50, 50], [150, 50], [250, 50], [50, 150], [150, 150], [250, 150], [50, 250], [150, 250], [250, 250]];
    box.innerHTML = `<svg class="pad" viewBox="0 0 300 300"><polyline points=""/>${P.map((p, i) => `<circle class="d" data-i="${i + 1}" cx="${p[0]}" cy="${p[1]}" r="16"/>`).join('')}</svg>`;
    const svg = box.firstElementChild, pl = svg.querySelector('polyline'), C = [...svg.querySelectorAll('circle')];
    let seq = [], down = false, tip = null;
    const pt = e => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 300, (e.clientY - r.top) / r.height * 300]; };
    const draw = () => { const a = seq.map(i => P[i - 1].join(',')); if (down && tip) a.push(tip.join(',')); pl.setAttribute('points', a.join(' ')); };
    const hit = ([x, y]) => { for (let i = 0; i < 9; i++) { const [cx, cy] = P[i]; if ((x - cx) ** 2 + (y - cy) ** 2 < 42 ** 2) return i + 1; } return 0; };
    const add = i => {
      if (!i || seq.includes(i)) return;
      const l = seq[seq.length - 1];
      if (l) { const r1 = Math.floor((l - 1) / 3), c1 = (l - 1) % 3, r2 = Math.floor((i - 1) / 3), c2 = (i - 1) % 3; if ((r1 + r2) % 2 === 0 && (c1 + c2) % 2 === 0) { const m = (r1 + r2) / 2 * 3 + (c1 + c2) / 2 + 1; if (m !== l && m !== i && !seq.includes(m)) { seq.push(m); C[m - 1].classList.add('on'); } } }
      seq.push(i); C[i - 1].classList.add('on'); if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {}
    };
    svg.addEventListener('pointerdown', e => { e.preventDefault(); reset(); down = true; svg.setPointerCapture(e.pointerId); const p = pt(e); tip = p; add(hit(p)); draw(); });
    svg.addEventListener('pointermove', e => { if (!down) return; const p = pt(e); tip = p; add(hit(p)); draw(); });
    const end = () => { if (!down) return; down = false; tip = null; draw(); if (seq.length) onDone(seq.join(''), api); };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    function reset() { seq = []; C.forEach(c => c.classList.remove('on', 'bad')); svg.classList.remove('bad'); pl.setAttribute('points', ''); }
    const api = { reset, bad() { svg.classList.add('bad'); C.forEach(c => { if (c.classList.contains('on')) c.classList.add('bad'); }); setTimeout(reset, 700); } };
    return api;
  }

  let ov = null, fails = 0, waitTo = 0;
  function show(mode) {
    if (!ov) {
      if (!document.getElementById('mlk-css')) { const s = document.createElement('style'); s.id = 'mlk-css'; s.textContent = css; document.head.appendChild(s); }
      ov = el('<div id="mlk" role="dialog" aria-modal="true" aria-label="Padrão de acesso"></div>');
      document.body.appendChild(ov); document.documentElement.classList.add('mlk-on');
    }
    if (mode === 'trocar') return trocar();
    const lg = logo();
    ov.innerHTML = `${lg ? `<img class="lg" src="${lg}" alt="Monarca Burgers">` : ''}<h2>Desenhe o padrão</h2><p id="mlk-m">Só para a equipe autorizada da loja.</p><div id="mlk-p"></div>
      <div class="lk">${location.pathname.match(/\/(bebidas|cozinha)\//) ? `<button type="button" id="mlk-home">Voltar ao início</button>` : `<button type="button" id="mlk-x">Fechar</button>`}<button type="button" id="mlk-t">Trocar padrão (líder)</button></div>`;
    const m = ov.querySelector('#mlk-m');
    pad(ov.querySelector('#mlk-p'), (seq, api) => {
      if (Date.now() < waitTo) { m.className = 'err'; m.textContent = 'Muitas tentativas. Espere ' + Math.ceil((waitTo - Date.now()) / 1000) + ' s.'; api.reset(); return; }
      if (hp(seq) === cur()) { W(OK, { t: Date.now(), h: cur() }); fails = 0; hide(); return; }
      fails++; api.bad(); m.className = 'err';
      if (fails >= 5) { waitTo = Date.now() + 30e3; fails = 0; m.textContent = 'Padrão errado 5 vezes. Espere 30 segundos.'; }
      else m.textContent = 'Padrão errado. Tente de novo.';
    });
    const hb = ov.querySelector('#mlk-home'); if (hb) hb.onclick = () => { location.href = new URL('./?inicio=1', SRC).href; };
    const xb = ov.querySelector('#mlk-x'); if (xb) xb.onclick = hide;
    ov.querySelector('#mlk-t').onclick = trocar;
  }
  function hide() { if (ov) { ov.remove(); ov = null; } document.documentElement.classList.remove('mlk-on'); }

  /* troca do padrão: PIN de líder + desenhar o novo duas vezes */
  function trocar() {
    ov.innerHTML = `<h2>Trocar o padrão</h2><p id="mlk-m">Só a líder. Digite o PIN de líder (o mesmo da Limpeza).</p><input id="mlk-pin" type="text" inputmode="numeric" autocomplete="off" data-lpignore="true" data-1p-ignore aria-label="PIN de líder"><div class="lk"><button type="button" id="mlk-v">Voltar</button><button type="button" class="y" id="mlk-ok">Continuar</button></div>`;
    const i = ov.querySelector('#mlk-pin'), m = ov.querySelector('#mlk-m'); setTimeout(() => i.focus(), 50);
    const back = () => guard && !okNow() ? show() : hide();
    ov.querySelector('#mlk-v').onclick = back;
    const go = () => {
      if (hashN('monarca-pin|' + i.value.trim()) !== leaderPin()) { m.className = 'err'; m.textContent = 'PIN de líder errado.'; i.value = ''; return; }
      let first = null;
      ov.innerHTML = `<h2>Novo padrão</h2><p id="mlk-m">Desenhe o novo padrão (pelo menos 4 pontos).</p><div id="mlk-p"></div><div class="lk"><button type="button" id="mlk-v">Cancelar</button></div>`;
      const mm = ov.querySelector('#mlk-m'); ov.querySelector('#mlk-v').onclick = back;
      pad(ov.querySelector('#mlk-p'), (seq, api) => {
        if (seq.length < 4) { mm.className = 'err'; mm.textContent = 'Use pelo menos 4 pontos.'; api.bad(); return; }
        if (!first) { first = seq; mm.className = ''; mm.textContent = 'Desenhe de novo para confirmar.'; api.reset(); return; }
        if (seq !== first) { first = null; mm.className = 'err'; mm.textContent = 'Os dois desenhos não bateram. Comece de novo.'; api.bad(); return; }
        L.lock = { h: hp(seq), t: Date.now(), by: 'Líder' }; W(K, L); W(OK, { t: Date.now(), h: cur() });
        if (MS) MS.dirty();
        ov.innerHTML = `<h2>Padrão trocado ✓</h2><p class="ok">Vale para todos os aparelhos da loja assim que sincronizarem.</p><div class="lk"><button type="button" class="y" id="mlk-f">Pronto</button></div>`;
        ov.querySelector('#mlk-f').onclick = hide;
      });
    };
    ov.querySelector('#mlk-ok').onclick = go; i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  }

  /* sincroniza o padrão entre os aparelhos (mesmo código da loja) */
  function sync() {
    import(new URL('sync.js', SRC).href).then(m => {
      MS = m.create({ app: 'acesso', col: 'cozinha', prefix: 'acesso~', live: true, keys: [{ k: 'lock' }],
        getS: () => L, persist: () => W(K, L),
        rerender: () => { if (guard && !okNow() && !ov) show(); },
        toast: () => {} });
    }).catch(() => {});
  }

  window.MonarcaLock = { trocar: () => show('trocar'), travar: () => { localStorage.removeItem(OK); show(); } };
  const start = () => { if (guard && !okNow()) show(); sync(); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  // ao voltar ao app depois de muito tempo, pede de novo
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && guard && !okNow() && !ov) show(); });
})();
