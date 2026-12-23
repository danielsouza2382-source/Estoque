// Sincronização entre aparelhos (Firebase Firestore) — apps Monarca (bebidas e cozinha).
// Cada parte dos dados vira um documento em lojas/<código>/<app>/<id>.
// Regra: quem mudou por último ganha; uma contagem "em branco" nunca apaga uma contagem feita.
const CFG = {
  apiKey: 'AIzaSyA5l-GifDwNQ6COX44tWc8DAd4UYdWNWrc',
  authDomain: 'monarca-estoque.firebaseapp.com',
  projectId: 'monarca-estoque',
  storageBucket: 'monarca-estoque.firebasestorage.app',
  messagingSenderId: '394916032029',
  appId: '1:394916032029:web:9c0d779122b33d55cbe0f4'
};
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const SHARED = 'monarca-sync';            // código da loja e nome do aparelho (iguais nos dois apps)
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
function hash(s) { // cyrb53
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const rnd = n => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', b = new Uint8Array(n); crypto.getRandomValues(b); return [...b].map(x => a[x % a.length]).join(''); };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hhmm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
// hoje: "às 19:40"; antes: "ontem às 23:10" ou "dom, 20/12 às 23:10"
const quando = t => {
  const d = new Date(t), h = new Date(), dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((dia(h) - dia(d)) / 864e5);
  if (n === 0) return 'às ' + hhmm(t);
  if (n === 1) return 'ontem às ' + hhmm(t);
  return ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()] + ', ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' às ' + hhmm(t);
};

export function create(A) {
  // A = { app, keys:[{k}|{k,each:true}|{k,coll:'campoId',sort}], getS, persist, rerender, toast, pristine(id,v), afterRemote(), cls:{card,h,btn,pri,gh,input,note} }
  const MK = 'monarca-sync-' + A.app;
  const COL = A.col || A.app, PRE = A.prefix || ''; // vários apps podem dividir a mesma coleção, separados por prefixo
  const meta = ls.get(MK, { joined: false, base: {} });
  meta.base = meta.base || {};
  let dev = ls.get('monarca-dev', null); if (!dev) { dev = rnd(10); ls.set('monarca-dev', dev); }
  const st = { on: false, online: false, last: meta.last || 0, lastBy: meta.lastBy || '', err: '', busy: false };
  let F = null, db = null, unsub = null, pushT = null, applying = false, firstPull = false, pendingRender = false, toastT = null, toastWho = new Set();
  const chgT = {}; let lastEdit = 0;

  const shared = () => ls.get(SHARED, {});
  const saveMeta = () => { meta.last = st.last; meta.lastBy = st.lastBy; ls.set(MK, meta); };
  const getP = (o, k) => o ? o[k] : undefined;

  function units() {
    const S = A.getS(), out = {};
    for (const u of A.keys) {
      const v = getP(S, u.k);
      if (u.coll) { if (Array.isArray(v)) for (const e of v) if (e && e[u.coll] != null) out[u.k + '~' + e[u.coll]] = JSON.stringify(e); }
      else if (u.each) { if (v && typeof v === 'object') for (const p in v) if (v[p] != null) out[u.k + '.' + p] = JSON.stringify(v[p]); }
      else if (v !== undefined) out[u.k] = JSON.stringify(v);
    }
    return out;
  }
  function unitOf(id) {
    for (const u of A.keys) {
      if (u.coll && id.startsWith(u.k + '~')) return { u, sub: id.slice(u.k.length + 1) };
      if (u.each && id.startsWith(u.k + '.')) return { u, sub: id.slice(u.k.length + 1) };
      if (!u.coll && !u.each && id === u.k) return { u };
    }
    return null;
  }
  const isColl = id => { const x = unitOf(id); return !!(x && (x.u.coll || x.u.each)); };
  function applyDoc(id, j) {
    const x = unitOf(id); if (!x) return false;
    const S = A.getS(), u = x.u;
    if (u.coll) {
      let arr = S[u.k]; if (!Array.isArray(arr)) { arr = []; S[u.k] = arr; }
      const i = arr.findIndex(e => e && String(e[u.coll]) === x.sub);
      if (j == null) { if (i >= 0) arr.splice(i, 1); }
      else { const v = JSON.parse(j); if (i >= 0) arr[i] = v; else arr.push(v); }
      if (u.sort) arr.sort(u.sort);
    } else if (u.each) {
      if (!S[u.k] || typeof S[u.k] !== 'object') S[u.k] = {};
      if (j == null) delete S[u.k][x.sub]; else S[u.k][x.sub] = JSON.parse(j);
    } else if (j != null) S[u.k] = JSON.parse(j);
    return true;
  }
  const pristine = (id, j) => { try { return !!(A.pristine && j != null && A.pristine(id, JSON.parse(j))); } catch (e) { return false; } };
  const status = () => { if (A.onStatus) A.onStatus(st); const el = document.getElementById('ms-st'); if (el) el.innerHTML = statusHtml(); };

  function onSnap(snap) {
    st.online = !snap.metadata.fromCache;
    if (firstPull && snap.metadata.fromCache) { status(); return; } // para entrar, precisa ver o que está na nuvem
    const loc = units(); let changed = false; const who = new Set();
    const empty = PRE ? !snap.docs.some(d => d.id.startsWith(PRE)) : snap.empty;
    for (const ch of snap.docChanges()) {
      if (PRE && !ch.doc.id.startsWith(PRE)) continue;
      const id = ch.doc.id.slice(PRE.length); if (!unitOf(id)) continue;
      const d = ch.doc.data({ serverTimestamps: 'estimate' }) || {};
      const lj = loc[id] ?? null, lh = lj != null ? hash(lj) : null;
      if (ch.type === 'removed') {
        if (lh != null && lh === meta.base[id] && isColl(id)) { applyDoc(id, null); changed = true; }
        delete meta.base[id]; continue;
      }
      if (typeof d.j !== 'string') continue;
      const rh = hash(d.j);
      if (rh === lh) { meta.base[id] = rh; continue; }
      if (d.by === dev && !firstPull) continue; // eco do que este aparelho mandou
      const localChanged = (lh ?? '-') !== (meta.base[id] ?? '-');
      const remotePr = pristine(id, d.j), localPr = pristine(id, lj);
      let take;
      if (firstPull) take = true;
      else if (!localChanged) take = true;
      else if (remotePr && !localPr) take = false;
      else if (localPr && !remotePr) take = true;
      else take = (d.t || 0) >= (chgT[id] || lastEdit || 0);
      if (take) { applyDoc(id, d.j); meta.base[id] = rh; changed = true; if (d.nm && d.by !== dev) who.add(d.nm); }
      if (!remotePr && (d.t || 0) > st.last) { // contagem em branco criada sozinha não conta como mudança
        st.last = d.t || 0; st.lastBy = d.nm || ''; }
    }
    if (firstPull) {
      firstPull = false; meta.joined = true;
      if (!empty) toastSoon('Dados da loja baixados ✓');
      else toastSoon('Este aparelho enviou os dados para a nuvem ✓');
    }
    saveMeta();
    if (changed) {
      applying = true; try { A.persist(); if (A.afterRemote) A.afterRemote(); A.persist(); } finally { applying = false; }
      // depois de ajustar (ex.: dia novo), o que o próprio app mudou vai para a nuvem normalmente
      renderSoon(); who.forEach(w => toastWho.add(w)); if (who.size) toastSoon();
    }
    status(); schedulePush(300);
  }
  function renderSoon() {
    const a = document.activeElement;
    if (!A.live && a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !a.closest('#ms-card')) { pendingRender = true; return; }
    pendingRender = false; try { A.rerender(); } catch (e) {}
  }
  document.addEventListener('focusout', () => { if (pendingRender) setTimeout(() => { if (pendingRender) renderSoon(); }, 250); });
  function toastSoon(msg) {
    clearTimeout(toastT);
    toastT = setTimeout(() => {
      if (msg) { A.toast(msg); return; }
      if (toastWho.size) { A.toast('🔄 Atualizado por ' + [...toastWho].join(', ')); toastWho.clear(); }
    }, 400);
  }
  function schedulePush(ms) { clearTimeout(pushT); pushT = setTimeout(pushNow, ms ?? 1200); }
  function pushNow() {
    if (!db || !meta.joined || firstPull) return;
    const loc = units(), sh = shared(), now = Date.now();
    const col = F.collection(db, 'lojas', sh.code, COL);
    let b = F.writeBatch(db), n = 0; const batches = [], done = [];
    const add = (fn) => { fn(b); n++; if (n >= 400) { batches.push(b); b = F.writeBatch(db); n = 0; } };
    for (const id in loc) {
      const lh = hash(loc[id]);
      if (lh === meta.base[id]) continue;
      if (loc[id].length > 900000) { st.err = 'Uma parte dos dados ficou grande demais para sincronizar (' + id + ').'; continue; }
      chgT[id] = chgT[id] || now;
      add(bb => bb.set(F.doc(col, PRE + id), { j: loc[id], t: now, by: dev, nm: sh.name || 'Aparelho' }));
      done.push([id, lh]);
    }
    for (const id in meta.base) if (!(id in loc) && isColl(id)) { add(bb => bb.delete(F.doc(col, PRE + id))); done.push([id, null]); }
    if (n) batches.push(b);
    if (!batches.length) return;
    for (const [id, h] of done) { if (h == null) delete meta.base[id]; else meta.base[id] = h; delete chgT[id]; }
    // só conta como mudança se alguém mexeu mesmo (a contagem em branco do dia novo não conta)
    if (done.some(([id, h]) => h == null || !pristine(id, loc[id]))) { st.last = now; st.lastBy = sh.name || ''; }
    saveMeta(); status();
    Promise.all(batches.map(x => x.commit())).then(() => { st.err = ''; status(); }).catch(e => {
      st.err = 'Não consegui enviar: ' + (e && e.code || e && e.message || e);
      for (const [id] of done) delete meta.base[id]; saveMeta(); status();
    });
  }
  async function connect() {
    const sh = shared(); if (!sh.code) return;
    if (!F && A._F) { F = A._F; db = A._F.db; } // testes
    if (!F) {
      st.busy = true; status();
      try {
        const [ap, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js')]);
        F = fs;
        const app = ap.getApps().find(a => a.name === 'monarca') || ap.initializeApp(CFG, 'monarca');
        try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
        catch (e) { db = fs.getFirestore(app); }
      } catch (e) { st.busy = false; st.err = 'Sem internet para ligar a sincronização. Tento de novo quando a conexão voltar.'; status(); return; }
      st.busy = false;
    }
    if (unsub) unsub();
    if (meta.code !== sh.code) { meta.joined = false; meta.base = {}; meta.code = sh.code; saveMeta(); } // código novo: entra de novo
    firstPull = !meta.joined;
    if (firstPull) ls.set('monarca-backup-' + A.app, { t: Date.now(), S: A.getS() });
    st.on = true; st.err = ''; status();
    unsub = F.onSnapshot(F.collection(db, 'lojas', sh.code, COL), { includeMetadataChanges: true }, onSnap,
      e => { st.err = 'Erro na sincronização: ' + (e && e.code || e); st.online = false; status(); });
  }
  addEventListener('online', () => { if (shared().code && !db) connect(); });

  // ---------- tela de Ajustes ----------
  const C = Object.assign({ card: 'card', h: 'h3', btn: 'btn', pri: 'pri', gh: 'gh', input: '', note: 'note' }, A.cls || {});
  function statusHtml() {
    if (st.busy) return '⏳ Ligando…';
    if (st.err) return '⚠️ ' + esc(st.err);
    if (firstPull) return '⏳ Baixando os dados da loja… (precisa de internet)';
    const l = st.last ? ' · última mudança ' + quando(st.last) + (st.lastBy ? ' por ' + esc(st.lastBy) : '') : '';
    return (st.online ? '🟢 Sincronizado' : '🟡 Sem internet agora: as mudanças vão quando a conexão voltar') + l;
  }
  function card() {
    const sh = shared(), H = C.h;
    if (!sh.code || !meta.joined && !st.on) {
      return `<section class="${C.card}" id="ms-card"><${H}>🔄 Sincronizar aparelhos</${H}>
<p class="${C.note}">Coloque o mesmo código em todos os celulares e tablets da loja. O que um aparelho conta aparece nos outros na hora, e sem internet o app continua funcionando normalmente.</p>
<label style="display:block;font-weight:700;margin:8px 0 4px">Nome deste aparelho</label><input class="${C.input}" id="ms-nm" value="${esc(sh.name || '')}" placeholder="ex.: Tablet do salão, Celular do Marcos" autocomplete="off" style="width:100%;border:2px solid #121212;border-radius:12px;padding:10px 12px;font:inherit;font-size:16px;background:#fff;color:#121212">
<label style="display:block;font-weight:700;margin:10px 0 4px">Código da loja</label><input class="${C.input}" id="ms-code" value="${esc(sh.code || '')}" placeholder="cole aqui o código que recebeu" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%;border:2px solid #121212;border-radius:12px;padding:10px 12px;font:inherit;font-size:16px;background:#fff;color:#121212">
<p class="${C.note}" id="ms-err" style="color:#d93025" hidden></p>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" class="${C.btn} ${C.pri}" data-ms="join">Entrar com o código</button></div>
<p class="${C.note}" style="margin-top:8px">Não tem o código? Peça para quem já usa o app: em Ajustes → Sincronizar aparelhos → <b>Mandar o código para outro aparelho</b>.</p></section>`;
    }
    return `<section class="${C.card}" id="ms-card"><${H}>🔄 Sincronizar aparelhos</${H}>
<p class="${C.note}" id="ms-st">${statusHtml()}</p>
<p class="${C.note}">Este aparelho: <b>${esc(sh.name || 'Aparelho')}</b></p>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="${C.btn} ${C.pri}" data-ms="share">Mandar o código para outro aparelho</button><button type="button" class="${C.btn} ${C.gh}" data-ms="copy">Copiar código</button><button type="button" class="${C.btn} ${C.gh}" data-ms="leave">Desligar neste aparelho</button></div></section>`;
  }
  function err(t) { const e = document.getElementById('ms-err'); if (e) { e.textContent = t; e.hidden = !t; } }
  function readForm() {
    const nm = (document.getElementById('ms-nm') || {}).value?.trim() || '';
    const code = ((document.getElementById('ms-code') || {}).value || '').trim().replace(/\s+/g, '').toLowerCase();
    return { nm, code };
  }
  function shareText(code) { return 'Código da loja para sincronizar os apps de estoque (bebidas e cozinha):\n' + code + '\n\nNo app: Ajustes → Sincronizar aparelhos → cole o código → Entrar com o código.'; }
  async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} ta.remove(); return ok; } }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ms]'); if (!b) return; e.preventDefault(); e.stopPropagation();
    const a = b.dataset.ms;
    if (a === 'join') {
      const f = readForm();
      if (!f.nm) return err('Dê um nome para este aparelho.');
      let code = f.code;
      if (a === 'new') {
        if (f.code && !confirm('Já tem um código digitado. Criar um código novo mesmo assim?')) return;
        code = 'mnc-' + rnd(20);
      } else if (code.length < 20) return err('O código está incompleto. Ele tem mais de 20 letras e números.');
      if (a === 'join' && !confirm('Ao entrar, este aparelho passa a usar os dados que já estão na nuvem. Uma cópia do que está aqui fica guardada. Continuar?')) return;
      ls.set(SHARED, { code, name: f.nm });
      meta.joined = false; meta.base = {}; saveMeta();
      connect().then(() => { A.rerender(); if (a === 'new') { copy(shareText(code)); A.toast('Código criado e copiado. Mande para os outros aparelhos.'); } });
      return;
    }
    const sh = shared();
    if (a === 'copy') { copy(sh.code).then(ok => A.toast(ok ? 'Código copiado' : 'Não consegui copiar')); return; }
    if (a === 'share') {
      const t = shareText(sh.code);
      if (navigator.share) navigator.share({ text: t }).catch(() => {}); else location.href = 'https://wa.me/?text=' + encodeURIComponent(t);
      return;
    }
    if (a === 'leave') {
      if (!confirm('Desligar a sincronização neste aparelho? Os dados ficam aqui, mas param de ir e vir dos outros aparelhos.')) return;
      if (unsub) unsub(); unsub = null; st.on = false; meta.joined = false; meta.base = {}; saveMeta();
      const s2 = shared(); delete s2.code; ls.set(SHARED, s2);
      A.rerender(); A.toast('Sincronização desligada neste aparelho');
    }
  }, true);

  const api = {
    card,
    dirty() { if (applying) return; lastEdit = Date.now(); if (meta.joined) schedulePush(); },
    get on() { return !!shared().code && meta.joined; }
  };
  // Liga sozinho: se o código já está salvo (no outro app da loja, neste aparelho) entra também neste.
  if (shared().code) connect(); else if (meta.joined) { meta.joined = false; meta.base = {}; saveMeta(); }
  return api;
}
