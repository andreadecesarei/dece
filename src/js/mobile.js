// Origami Diagrammer - interfaccia per smartphone e tablet (touch).
// Si attiva nell'app Android, sui dispositivi touch con schermo piccolo o con ?mobile nell'indirizzo.
(function () {
  'use strict';
  const C = window.Capacitor;
  const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
  const forced = /[?&]mobile\b/.test(location.search);
  const smallTouch = window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  const isElectron = !!(window.native && window.native.isElectron);
  if (isElectron || !(isNative || forced || smallTouch)) return;

  const A = OD.app, st = A.st, svg = A.svg;
  const root = document.documentElement;
  const $ = (q) => document.querySelector(q);
  root.classList.add('mobile');

  const ic = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICON = {
    menu: ic('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    undo: ic('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
    redo: ic('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
    fit: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    opts: ic('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
    syms: ic('<path d="M3 17 12 4l9 13z"/><path d="M8 17v3h8v-3"/>'),
    ctrl: ic('<path d="M4 20h16"/><path d="M4 20 16 6"/><path d="M11 20a7 7 0 0 0-2-5"/>'),
    shift: ic('<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M17 4v6M14 7h6"/>'),
    alt: ic('<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><path d="M4 4l16 16"/>'),
    ok: ic('<path d="m5 12 5 5L20 7"/>'),
    esc: ic('<path d="M6 6l12 12M18 6 6 18"/>'),
    del: ic('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')
  };

  // ---------------------------------------------------------------- struttura
  const top = document.createElement('div');
  top.id = 'm-top';
  top.innerHTML = `
    <button data-m="menu" aria-label="Menu">${ICON.menu}</button>
    <span id="m-title">Origami Diagrammer</span>
    <button data-m="undo" aria-label="Annulla">${ICON.undo}</button>
    <button data-m="redo" aria-label="Ripeti">${ICON.redo}</button>
    <button data-m="fit" aria-label="Adatta pagina">${ICON.fit}</button>
    <button data-m="left" aria-label="Opzioni">${ICON.opts}<span>Opzioni</span></button>
    <button data-m="right" aria-label="Simboli e proprietà">${ICON.syms}<span>Simboli</span></button>`;
  document.body.insertBefore(top, document.body.firstChild);

  const backdrop = document.createElement('div');
  backdrop.id = 'm-backdrop';
  document.body.appendChild(backdrop);

  // barra degli strumenti in basso (scorrevole)
  const bottom = document.createElement('div');
  bottom.id = 'm-tools';
  const tools = $('#tools');
  bottom.appendChild(tools);
  $('#center').insertBefore(bottom, $('#pages-bar'));

  // azioni delle pagine con etichette brevi (il titolo resta come descrizione)
  const SHORT = { addPage: '+', dupPage: '⧉', pageLeft: '◀', pageRight: '▶', delPage: '✕' };
  document.querySelectorAll('.pages-actions button[data-cmd]').forEach(b => {
    if (SHORT[b.dataset.cmd]) { b.setAttribute('aria-label', b.title); b.textContent = SHORT[b.dataset.cmd]; }
  });

  // pulsanti dei modificatori e dei tasti, sopra il disegno
  const mods = document.createElement('div');
  mods.id = 'm-mods';
  mods.innerHTML = `
    <button data-latch="ctrl" aria-label="Blocco angolo (Ctrl)">${ICON.ctrl}</button>
    <button data-latch="shift" aria-label="Selezione multipla (Maiusc)">${ICON.shift}</button>
    <button data-latch="alt" aria-label="Senza aggancio (Alt)">${ICON.alt}</button>
    <button data-key="Enter" aria-label="Termina (Invio)">${ICON.ok}</button>
    <button data-key="Escape" aria-label="Annulla (Esc)">${ICON.esc}</button>
    <button data-key="Delete" aria-label="Elimina (Canc)">${ICON.del}</button>`;
  $('#canvas-wrap').appendChild(mods);

  const LATCH_MSG = { ctrl: 'Blocco angolo', shift: 'Selezione multipla', alt: 'Aggancio disattivato' };
  const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  mods.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.latch) {
      const k = b.dataset.latch;
      st.latch[k] = !st.latch[k];
      st.mouse[k] = st.latch[k];
      b.classList.toggle('on', st.latch[k]);
      A.toast(`${LATCH_MSG[k]}: ${st.latch[k] ? 'attivo' : 'disattivato'}`);
      A.refreshMove();
    } else if (b.dataset.key) key(b.dataset.key);
  });

  // ---------------------------------------------------------------- pannelli
  const PANELS = ['menu-open', 'left-open', 'right-open'];
  const closePanels = () => PANELS.forEach(c => root.classList.remove(c));
  const anyPanel = () => PANELS.some(c => root.classList.contains(c));
  function toggle(cls) { const on = root.classList.contains(cls); closePanels(); if (!on) root.classList.add(cls); }
  top.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const m = b.dataset.m;
    if (m === 'menu') toggle('menu-open');
    else if (m === 'left') toggle('left-open');
    else if (m === 'right') toggle('right-open');
    else { closePanels(); A.runCmd({ undo: 'undo', redo: 'redo', fit: 'zoomFit' }[m]); }
  });
  backdrop.addEventListener('click', closePanels);
  // il menu si chiude dopo aver scelto un comando
  $('#toolbar').addEventListener('click', (e) => { if (e.target.closest('button')) root.classList.remove('menu-open'); });
  // un simbolo toccato nella tavolozza viene posato al centro: chiudi il pannello per vederlo
  $('#palette').addEventListener('click', (e) => { if (e.target.closest('.sym')) root.classList.remove('right-open'); });
  $('#palette').querySelectorAll('.sym').forEach(el => el.setAttribute('draggable', 'false'));

  // titolo del documento nella barra superiore
  const titleEl = $('#m-title');
  const syncTitle = () => { titleEl.textContent = document.title.replace(/\s+—\s+Origami Diagrammer$/, ''); };
  new MutationObserver(syncTitle).observe($('title'), { childList: true, characterData: true, subtree: true });
  syncTitle();

  // ---------------------------------------------------------------- barra rapida della selezione
  // Con una linea (o un simbolo) selezionata compare sopra gli strumenti: un tocco cambia il tipo
  // (valle, monte, piega segnata, freccia…) senza aprire il pannello delle proprietà.
  const quick = document.createElement('div');
  quick.id = 'm-quick';
  quick.className = 'hidden';
  $('#center').insertBefore(quick, bottom);
  const rightLabel = top.querySelector('[data-m="right"] span');
  let quickKey = '';
  document.addEventListener('od:selection', (e) => {
    const sel = e.detail.shapes || [];
    root.classList.toggle('has-sel', sel.length > 0);
    if (rightLabel) rightLabel.textContent = sel.length ? 'Proprietà' : 'Simboli';
    const styled = sel.filter(x => x.style), syms = sel.filter(x => x.type === 'symbol');
    let kind = '', html = '';
    if (styled.length && styled.length === sel.length) {
      const cur = styled.every(x => x.style.preset === styled[0].style.preset) ? styled[0].style.preset : '';
      kind = 'line:' + cur;
      html = A.presetChips(cur, true);
    } else if (syms.length && syms.length === sel.length) {
      kind = 'sym:' + syms.map(x => x.symbol).join(',');
      html = A.symbolChips(syms);
    }
    if (!kind) { quick.classList.add('hidden'); quickKey = ''; return; }
    if (kind !== quickKey) {
      const keep = quickKey.split(':')[0] === kind.split(':')[0] ? quick.firstElementChild && quick.firstElementChild.scrollLeft : 0;
      quick.innerHTML = `<div class="m-quick-row">${html}<button class="m-quick-more" data-more="1">Altro…</button></div>`;
      if (keep) quick.firstElementChild.scrollLeft = keep;
      quickKey = kind;
    }
    quick.classList.remove('hidden');
  });
  quick.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.preset) A.applyPreset(b.dataset.preset);
    else if (b.dataset.swapSym) A.swapSymbol(b.dataset.swapSym);
    else if (b.dataset.more) toggle('right-open');
  });

  // ---------------------------------------------------------------- gesti
  // Un dito: lo strumento attivo (come il mouse). Due dita: sposta e ingrandisci.
  // Il primo tocco viene trattenuto per un istante: se arriva il secondo dito
  // diventa un gesto di vista e lo strumento non riceve nulla.
  const wrap = $('#canvas-wrap');
  const pts = new Map();
  let held = null, holdTimer = 0, passing = false, replaying = false, pinch = null, raf = 0;
  const HOLD_MS = 90, MOVE_PX = 8, LONG_MS = 550;
  // pressione prolungata con un dito fermo: menu contestuale (copia, taglia, incolla qui…)
  let lp = null, lpFired = false;
  const clearLong = () => { if (lp) { clearTimeout(lp.timer); lp = null; } };
  function fireLong() {
    const l = lp; lp = null;
    if (!l || pinch || pts.size !== 1 || st.pasting) return;
    if (st.drawing && !st.drawing.downS) return; // disegno a più tocchi in corso (es. poligono)
    if (held) { clearTimeout(holdTimer); held = null; } else if (passing) cancelApp(l.id);
    passing = false; lpFired = true;
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (err) { /* ignora */ } }
    A.showCtxMenu(l.x, l.y, l.target);
  }

  function flush() {
    if (!held) return;
    clearTimeout(holdTimer);
    const h = held; held = null; passing = true; replaying = true;
    const init = {
      bubbles: true, cancelable: true, composed: true, pointerId: h.pointerId, pointerType: 'touch', isPrimary: true,
      clientX: h.clientX, clientY: h.clientY, width: h.width, height: h.height
    };
    try {
      // senza cursore non c'è "hover": prima si porta il punto corrente dove tocca il dito
      h.target.dispatchEvent(new PointerEvent('pointermove', Object.assign({ button: -1, buttons: 0, pressure: 0 }, init)));
      // il "move" può aver ridisegnato i livelli dell'anteprima: se l'elemento toccato non c'è più, usa quello attuale
      const t = h.target.isConnected ? h.target : (document.elementFromPoint(h.clientX, h.clientY) || svg);
      (svg.contains(t) ? t : svg).dispatchEvent(new PointerEvent('pointerdown', Object.assign({ button: 0, buttons: 1, pressure: 0.5 }, init)));
    } finally { replaying = false; }
  }
  function cancelApp(pointerId) {
    replaying = true;
    try { svg.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId, pointerType: 'touch' })); } finally { replaying = false; }
  }
  const center = (a) => ({ x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function startPinch() {
    const a = [...pts.values()];
    pinch = { c: center(a), d: a.length > 1 ? dist(a[0], a[1]) : 0, n: a.length };
  }
  function applyPinch() {
    raf = 0;
    if (!pinch) return;
    const a = [...pts.values()];
    if (!a.length) return;
    const c = center(a), v = st.view, r = svg.getBoundingClientRect();
    v.x += c.x - pinch.c.x; v.y += c.y - pinch.c.y;
    pinch.c = c;
    if (a.length > 1 && pinch.d > 0) {
      const d = dist(a[0], a[1]);
      if (Math.abs(d / pinch.d - 1) > 0.002) { A.zoomAt(d / pinch.d, c.x - r.left, c.y - r.top); pinch.d = d; return; }
    }
    A.applyView();
  }

  wrap.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || replaying || !svg.contains(e.target)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.stopPropagation(); e.preventDefault();
    if (pts.size === 1 && !pinch) {
      held = { target: e.target, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, width: e.width, height: e.height };
      holdTimer = setTimeout(flush, HOLD_MS);
      clearLong(); lpFired = false;
      lp = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target, timer: setTimeout(fireLong, LONG_MS) };
      return;
    }
    // secondo dito: gesto di vista
    clearLong();
    if (lpFired) { lpFired = false; A.hideCtxMenu(); }
    if (held) { clearTimeout(holdTimer); held = null; }
    else if (passing) cancelApp([...pts.keys()][0]);
    passing = false;
    startPinch();
  }, true);

  wrap.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || replaying || !pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) { e.stopPropagation(); e.preventDefault(); if (!raf) raf = requestAnimationFrame(applyPinch); return; }
    if (lpFired) { e.stopPropagation(); return; }
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > MOVE_PX) clearLong();
    if (held) {
      if (Math.hypot(e.clientX - held.clientX, e.clientY - held.clientY) > MOVE_PX) flush();
      else { e.stopPropagation(); return; }
    }
  }, true);

  function endTouch(e) {
    if (e.pointerType !== 'touch' || replaying || !pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    clearLong();
    if (lpFired) { e.stopPropagation(); e.preventDefault(); if (pts.size === 0) lpFired = false; return; }
    if (pinch) {
      e.stopPropagation(); e.preventDefault();
      if (pts.size === 0) { pinch = null; A.renderAll(); } else startPinch();
      return;
    }
    if (held) flush(); // tocco breve: consegna il "down", poi l'"up" prosegue normalmente
    if (pts.size === 0) passing = false;
  }
  wrap.addEventListener('pointerup', endTouch, true);
  wrap.addEventListener('pointercancel', endTouch, true);

  // ---------------------------------------------------------------- salvataggio automatico
  // Android può chiudere l'app in background: il lavoro non salvato viene conservato.
  const AUTOSAVE = 'od-autosave-v1';
  function autosave() {
    try { if (A.isDirty()) localStorage.setItem(AUTOSAVE, A.docJson()); else localStorage.removeItem(AUTOSAVE); } catch (err) { /* spazio esaurito */ }
  }
  setInterval(autosave, 15000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
  window.addEventListener('pagehide', autosave);
  const saved = localStorage.getItem(AUTOSAVE);
  if (saved) {
    setTimeout(() => {
      A.confirmDialog('È stato trovato un lavoro non salvato della sessione precedente. Vuoi ripristinarlo?', 'Ripristina').then((ok) => {
        if (ok) A.restoreDoc(saved); else localStorage.removeItem(AUTOSAVE);
      });
    }, 300);
  } else {
    try {
      if (!localStorage.getItem('od-mobile-hint')) {
        localStorage.setItem('od-mobile-hint', '1');
        setTimeout(() => A.toast('Due dita per spostare e ingrandire · ☰ per file ed esportazione'), 800);
      }
    } catch (err) { /* ignora */ }
  }

  // ---------------------------------------------------------------- tasto Indietro (Android)
  const App = C && C.Plugins && C.Plugins.App;
  if (isNative && App) {
    App.addListener('pause', autosave);
    App.addListener('backButton', async () => {
      if (!$('#modal').classList.contains('hidden')) { A.closeModal(false); return; }
      if (A.closeGuide()) return;
      if (anyPanel()) { closePanels(); return; }
      if (document.activeElement && document.activeElement !== document.body) { document.activeElement.blur(); return; }
      if (st.drawing) { key('Escape'); return; }
      if (A.isDirty()) {
        if (!(await A.confirmDialog('Ci sono modifiche non salvate. Uscire comunque?', 'Esci'))) return;
        try { localStorage.removeItem(AUTOSAVE); } catch (err) { /* ignora */ }
      }
      App.exitApp();
    });
  }

  requestAnimationFrame(() => A.zoomFit());
})();
