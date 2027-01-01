// Origami Diagrammer - logica dell'editor
(function () {
  'use strict';
  const { G, R } = OD;
  const SYM = OD.Symbols;
  const $ = (q, el) => (el || document).querySelector(q);
  const $$ = (q, el) => Array.from((el || document).querySelectorAll(q));
  const native = window.native || null;
  const esc = R.esc;
  const fmt = (n, d) => { const k = Math.pow(10, d == null ? 3 : d); const v = Math.round(n * k) / k; return Object.is(v, -0) ? 0 : v; };
  const uid = () => 's' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const safeParse = (s) => { try { return JSON.parse(s) || {}; } catch (e) { return {}; } };

  // ------------------------------------------------------------------
  // Impostazioni persistenti (preferenze dell'utente)
  // ------------------------------------------------------------------
  const SETTINGS_KEY = 'od-settings-v1';
  const DEFAULT_SETTINGS = {
    angleStep: 22.5, angleCustom: '',
    snapPoints: true, snapInt: true, snapMid: true, snapOn: true,
    snapGrid: false, gridSize: 5, showGrid: false
  };
  const settings = Object.assign({}, DEFAULT_SETTINGS, safeParse(localStorage.getItem(SETTINGS_KEY)));
  const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignora */ } };
  const ANGLE_PRESETS = [11.25, 15, 22.5, 30, 45, 90];

  let angleCache = null;
  function angleCands() {
    if (!angleCache) {
      const custom = String(settings.angleCustom || '').split(/[;,\s]+/).map(v => { try { return G.evalExpr(v); } catch (e) { return NaN; } }).filter(v => isFinite(v));
      angleCache = G.angleCandidates(Number(settings.angleStep) || 0, custom);
    }
    return angleCache;
  }

  // ------------------------------------------------------------------
  // Documento
  // ------------------------------------------------------------------
  const PAGE_SIZES = { A4: [210, 297], A5: [148, 210], A3: [297, 420], Letter: [215.9, 279.4], Quadrata: [210, 210] };

  function newPage(n) { return { id: uid(), name: 'Pagina ' + n, shapes: [] }; }
  function newDoc() {
    return {
      app: 'origami-diagrammer', version: 1, title: 'Diagramma origami',
      page: { size: 'A4', orientation: 'portrait', width: 210, height: 297 },
      settings: { exportPoints: false, exportBackground: true, dashScale: 1, layout: { show: true, cols: 2, rows: 3, margin: 12 }, unit: 'mm', refSide: 0, colorSide: '#9cc3e6', stepStart: 1 },
      pages: [newPage(1)]
    };
  }
  function normalizeDoc(d) {
    const base = newDoc();
    if (!d || !Array.isArray(d.pages) || !d.pages.length) throw new Error('File non valido: nessuna pagina');
    d.page = Object.assign(base.page, d.page || {});
    d.settings = Object.assign(base.settings, d.settings || {});
    d.settings.layout = Object.assign({ show: true, cols: 2, rows: 3, margin: 12 }, d.settings.layout || {});
    d.pages.forEach((p, i) => {
      p.id = p.id || uid(); p.name = p.name || 'Pagina ' + (i + 1); p.shapes = Array.isArray(p.shapes) ? p.shapes : [];
      p.shapes.forEach(s => { s.id = s.id || uid(); });
    });
    return d;
  }

  // ------------------------------------------------------------------
  // Stato
  // ------------------------------------------------------------------
  const st = {
    doc: newDoc(), pageIdx: 0, tool: 'select', sel: new Set(),
    view: { zoom: 3, x: 40, y: 30 },
    touch: false, latch: { ctrl: false, shift: false, alt: false },
    filePath: null, dirty: false, undo: [], redo: [],
    drawing: null, drag: null, pan: null, space: false,
    mouse: { w: { x: 0, y: 0 }, s: { x: 0, y: 0 }, ctrl: false, shift: false, alt: false, inside: false },
    snapInfo: null, hoverPt: null, clipboard: null, pasting: null,
    newStyle: 'valley', fillMode: 'white', fillColor: '#9cc3e6', closePoly: true, textSize: 5,
    divide: { mode: 'equal', n: 2, ratio: '1/3', dist: '10', action: 'points' },
    node: null,
    bis: { mode: 'angle', extend: 'paper', len: 60 }
  };
  const page = () => st.doc.pages[st.pageIdx];
  const findShape = (id) => page().shapes.find(s => s.id === id);
  const selectedShapes = () => page().shapes.filter(s => st.sel.has(s.id));

  // ------------------------------------------------------------------
  // Cronologia (annulla / ripeti)
  // ------------------------------------------------------------------
  const snapshot = () => JSON.stringify({ doc: st.doc, pageIdx: st.pageIdx });
  function pushHistory() {
    st.undo.push(snapshot());
    if (st.undo.length > 300) st.undo.shift();
    st.redo = [];
    markDirty();
  }
  function restore(snap) {
    const o = JSON.parse(snap);
    st.doc = o.doc;
    st.pageIdx = Math.min(o.pageIdx, st.doc.pages.length - 1);
    st.sel = new Set([...st.sel].filter(id => findShape(id)));
    st.drawing = null; st.drag = null; st.node = null;
    invalidate(); renderAll(); markDirty();
  }
  function undo() { if (!st.undo.length) return; st.redo.push(snapshot()); restore(st.undo.pop()); }
  function redo() { if (!st.redo.length) return; st.undo.push(snapshot()); restore(st.redo.pop()); }

  function markDirty(v) {
    st.dirty = v === undefined ? true : v;
    if (native) native.setDirty(st.dirty);
    updateTitle();
  }
  function baseName() {
    if (st.filePath) return st.filePath.split(/[\\/]/).pop().replace(/\.origami$/i, '');
    return (st.doc.title || 'diagramma').replace(/[\\/:*?"<>|]+/g, '_');
  }
  function updateTitle() {
    const name = st.filePath ? st.filePath.split(/[\\/]/).pop() : 'Senza titolo';
    const t = `${st.dirty ? '• ' : ''}${name} — Origami Diagrammer`;
    document.title = t;
    if (native) native.setTitle(t);
  }

  // ------------------------------------------------------------------
  // Vista
  // ------------------------------------------------------------------
  const svg = $('#canvas'), wrap = $('#canvas-wrap'), viewport = $('#viewport');
  const contentG = $('#content'), hitG = $('#hit'), overlayG = $('#overlay'), guidesG = $('#layout-guides');

  function applyView() {
    const v = st.view;
    viewport.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.zoom})`);
    $('#zoom-label').textContent = Math.round(v.zoom / 3.7795 * 100) + '%';
  }
  function screenToWorld(sx, sy) { return { x: (sx - st.view.x) / st.view.zoom, y: (sy - st.view.y) / st.view.zoom }; }
  function worldToScreen(p) { return { x: p.x * st.view.zoom + st.view.x, y: p.y * st.view.zoom + st.view.y }; }
  // Tolleranze più ampie quando si usa il dito (schermi touch)
  const hitPx = () => (st.touch ? 22 : 10);
  const hs = () => (st.touch ? 2.2 : 1);
  function evtScreen(e) { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function zoomAt(factor, sx, sy) {
    const v = st.view;
    const nz = Math.max(0.3, Math.min(80, v.zoom * factor));
    const w = screenToWorld(sx, sy);
    v.zoom = nz; v.x = sx - w.x * nz; v.y = sy - w.y * nz;
    applyView(); renderCanvas();
  }
  function zoomFit() {
    const r = svg.getBoundingClientRect();
    const { width, height } = st.doc.page;
    const pad = 30;
    const z = Math.max(0.3, Math.min((r.width - pad * 2) / width, (r.height - pad * 2) / height));
    st.view.zoom = z;
    st.view.x = (r.width - width * z) / 2;
    st.view.y = (r.height - height * z) / 2;
    applyView(); renderCanvas();
  }

  // ------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------
  function renderAll() {
    renderCanvas();
    renderPages();
    renderProps();
    renderToolOptions();
    updateTitle();
  }

  function renderCanvas() {
    const { width: W, height: H } = st.doc.page;
    const px = 1 / st.view.zoom;
    for (const id of ['#page-bg', '#grid-rect']) { const el = $(id); el.setAttribute('width', W); el.setAttribute('height', H); }
    const gs = Math.max(0.5, Number(settings.gridSize) || 5);
    const pat = $('#grid-pattern');
    pat.setAttribute('width', gs); pat.setAttribute('height', gs);
    $('#grid-path').setAttribute('d', `M ${gs} 0 L 0 0 0 ${gs}`);
    $('#grid-path').setAttribute('stroke-width', fmt(px, 4));
    $('#grid-rect').style.display = settings.showGrid ? '' : 'none';

    // guide di impaginazione (non esportate)
    const L = st.doc.settings.layout;
    let g = '';
    if (L.show) {
      const m = Number(L.margin) || 0, cols = Math.max(1, L.cols | 0), rows = Math.max(1, L.rows | 0);
      const cw = (W - 2 * m) / cols, rh = (H - 2 * m) / rows;
      g += `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="#9db8e8" stroke-width="${px}" stroke-dasharray="${4 * px} ${3 * px}"/>`;
      for (let i = 1; i < cols; i++) g += `<line x1="${m + i * cw}" y1="${m}" x2="${m + i * cw}" y2="${H - m}" stroke="#c6d6f2" stroke-width="${px}" stroke-dasharray="${4 * px} ${3 * px}"/>`;
      for (let j = 1; j < rows; j++) g += `<line x1="${m}" y1="${m + j * rh}" x2="${W - m}" y2="${m + j * rh}" stroke="#c6d6f2" stroke-width="${px}" stroke-dasharray="${4 * px} ${3 * px}"/>`;
    }
    guidesG.innerHTML = g;

    // griglie di piega dei quadrati (guide non esportate)
    let cg = '';
    for (const s of page().shapes) for (const [a, b] of EXT.gridSegments ? EXT.gridSegments(s) : []) cg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
    if (cg) cg = `<g class="crease-grid" stroke="#5b8fd9" stroke-opacity="0.55" stroke-width="${px}" stroke-dasharray="${3 * px} ${2 * px}" pointer-events="none">${cg}</g>`;
    contentG.innerHTML = R.pageContent(page(), { doc: st.doc, idPrefix: 'ed', dashScale: st.doc.settings.dashScale, pointRadius: 3 * px }) + cg;
    renderHit();
    renderOverlay();
  }

  function renderHit() {
    const px = 1 / st.view.zoom;
    const rank = { image: -2, frame: -1, polygon: 0, circle: 0.5, line: 1, arc: 1, bezier: 1, detail: 1, dim: 2, text: 2, symbol: 3, point: 4 };
    const shapes = page().shapes.map((s, i) => [s, i]).sort((a, b) => ((rank[a[0].type] || 0) - (rank[b[0].type] || 0)) || (a[1] - b[1]));
    const sw10 = fmt(hitPx() * px, 4);
    let h = '';
    for (const [s] of shapes) {
      if (s.type === 'line' || s.type === 'arc' || s.type === 'bezier' || s.type === 'polygon' || s.type === 'circle') {
        h += `<path data-id="${s.id}" d="${R.pathD(s)}" fill="none" stroke="transparent" stroke-width="${fmt(hitPx() * px, 4)}" stroke-linecap="round" stroke-linejoin="round" pointer-events="stroke"/>`;
      } else if (s.type === 'text') {
        const b = R.shapeBBox(s);
        h += `<rect data-id="${s.id}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="transparent" pointer-events="all"/>`;
      } else if (s.type === 'symbol') {
        const d = SYM.get(s.symbol); const b = d ? d.box : [-10, -10, 20, 20];
        h += `<g transform="${R.symbolTransform(s)}"><rect data-id="${s.id}" x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" fill="transparent" pointer-events="all"/></g>`;
      } else if (s.type === 'point') {
        h += `<circle data-id="${s.id}" cx="${s.x}" cy="${s.y}" r="${fmt((st.touch ? 14 : 6) * px, 4)}" fill="transparent" pointer-events="all"/>`;
      } else if (s.type === 'frame') {
        h += `<rect data-id="${s.id}" x="${s.p.x}" y="${s.p.y}" width="${s.w}" height="${s.h}" fill="none" stroke="transparent" stroke-width="${sw10}" pointer-events="stroke"/>`;
      } else if (s.type === 'image') {
        h += `<rect data-id="${s.id}" x="${s.p.x}" y="${s.p.y}" width="${s.w}" height="${s.h}" fill="transparent" pointer-events="all"/>`;
      } else if (s.type === 'detail') {
        h += `<circle data-id="${s.id}" cx="${s.s.x}" cy="${s.s.y}" r="${s.sr}" fill="none" stroke="transparent" stroke-width="${sw10}" pointer-events="stroke"/>`;
        h += `<circle data-id="${s.id}" cx="${s.t.x}" cy="${s.t.y}" r="${s.tr}" fill="transparent" pointer-events="all"/>`;
      } else if (s.type === 'dim') {
        const b = R.shapeBBox(s);
        if (s.kind === 'ang') h += `<rect data-id="${s.id}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="transparent" stroke-width="${sw10}" pointer-events="stroke"/>`;
        else { const dl = dimLine(s); h += `<line data-id="${s.id}" x1="${dl.a.x}" y1="${dl.a.y}" x2="${dl.b.x}" y2="${dl.b.y}" stroke="transparent" stroke-width="${sw10}" pointer-events="stroke"/>`; }
      }
    }
    hitG.innerHTML = h;
    hitG.style.pointerEvents = (st.tool === 'select') ? '' : 'none';
  }

  const SNAP_LABELS = { end: 'estremo', point: 'punto', int: 'intersezione', mid: 'punto medio', on: 'sulla linea', grid: 'griglia', angle: 'angolo' };

  function renderOverlay() {
    const px = 1 / st.view.zoom;
    const A = '#2f6fde';
    let o = '';
    const sel = selectedShapes();
    for (const s of sel) {
      if (G.isCurve(s) || s.type === 'polygon' || s.type === 'circle') {
        o += `<path d="${R.pathD(s)}" fill="none" stroke="${A}" stroke-opacity="0.45" stroke-width="${fmt(4 * px, 4)}" pointer-events="none"/>`;
      } else {
        const b = R.shapeBBox(s), m = 2 * px;
        o += `<rect x="${b.x - m}" y="${b.y - m}" width="${b.w + 2 * m}" height="${b.h + 2 * m}" fill="none" stroke="${A}" stroke-width="${px}" stroke-dasharray="${3 * px} ${2 * px}" pointer-events="none"/>`;
      }
    }
    if (sel.length === 1 && st.tool === 'select') o += handlesFor(sel[0], px);
    if (sel.length > 1) {
      const b = unionBBox(sel), m = 3 * px;
      o += `<rect x="${b.x - m}" y="${b.y - m}" width="${b.w + 2 * m}" height="${b.h + 2 * m}" fill="none" stroke="${A}" stroke-width="${px}" stroke-dasharray="${5 * px} ${3 * px}" pointer-events="none"/>`;
      // maniglie agli angoli per ridimensionare il gruppo (in proporzione)
      if (st.tool === 'select' && !st.pasting) {
        const hp = px * hs();
        groupCorners(b, m).forEach((q, i) => { o += `<rect class="handle scale" data-handle="g${i}" x="${q.x - 4.5 * hp}" y="${q.y - 4.5 * hp}" width="${9 * hp}" height="${9 * hp}" stroke-width="${1.3 * hp}"/>`; });
      }
    }
    o += drawingPreview(px);
    o += pastePreview(px);
    for (const fn of EXT.overlays) o += fn(OD.X, px);
    if (st.drag && st.drag.kind === 'box') {
      const a = st.drag.start, b = st.drag.cur;
      o += `<rect x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(a.x - b.x)}" height="${Math.abs(a.y - b.y)}" fill="${A}" fill-opacity="0.08" stroke="${A}" stroke-width="${px}" pointer-events="none"/>`;
    }
    const si = st.snapInfo;
    if (si && si.p) {
      const p = si.p, r = 5 * px, c = '#d0342c';
      if (si.kind === 'int' || /\+int/.test(si.kind)) o += `<path d="M ${p.x - r} ${p.y - r} L ${p.x + r} ${p.y + r} M ${p.x - r} ${p.y + r} L ${p.x + r} ${p.y - r}" stroke="${c}" stroke-width="${1.5 * px}" pointer-events="none"/>`;
      else if (si.kind === 'mid') o += `<path d="M ${p.x} ${p.y - r} L ${p.x + r} ${p.y + r} L ${p.x - r} ${p.y + r} Z" fill="none" stroke="${c}" stroke-width="${1.5 * px}" pointer-events="none"/>`;
      else if (si.kind === 'angle') o += '';
      else o += `<rect x="${p.x - r}" y="${p.y - r}" width="${2 * r}" height="${2 * r}" fill="none" stroke="${c}" stroke-width="${1.5 * px}" pointer-events="none"/>`;
    }
    overlayG.innerHTML = o;
    $('#status-snap').textContent = si ? snapLabel(si.kind) : '';
  }
  function snapLabel(kind) {
    if (!kind) return '';
    return kind.split('+').map(k => SNAP_LABELS[k] || k).join(' + ');
  }

  const groupCorners = (b, m) => [{ x: b.x - m, y: b.y - m }, { x: b.x + b.w + m, y: b.y - m }, { x: b.x + b.w + m, y: b.y + b.h + m }, { x: b.x - m, y: b.y + b.h + m }];
  // Ridimensiona una forma rispetto all'origine o del fattore k (in proporzione)
  function scaleShape(s, o, k) {
    const f = (p) => ({ x: o.x + (p.x - o.x) * k, y: o.y + (p.y - o.y) * k });
    if (s.type === 'frame' || s.type === 'image') {
      const c = f({ x: s.p.x + s.w / 2, y: s.p.y + s.h / 2 }); s.w *= k; s.h *= k; s.p = { x: c.x - s.w / 2, y: c.y - s.h / 2 };
      return s;
    }
    G.mapShapePoints(s, f);
    if (s.type === 'symbol') s.scale = fmt((s.scale || 1) * k, 4);
    else if (s.type === 'text') s.size = fmt((s.size || 5) * k, 3);
    else if (s.type === 'detail') { s.sr *= k; s.tr *= k; }
    else if (s.type === 'dim') { if (s.off != null) s.off *= k; if (s.r != null) s.r *= k; }
    return s;
  }
  function scaleSelection(k, origin) {
    const sel = selectedShapes();
    if (!sel.length || !(k > 0)) return;
    pushHistory();
    const b = unionBBox(sel), o = origin || { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    for (const s of sel) scaleShape(s, o, k);
    invalidate(); renderAll(); scheduleThumbs(); markDirty();
  }

  function handlesFor(s, px) {
    px = px * hs();
    const sq = (key, p, cls) => `<rect class="handle ${cls || ''}" data-handle="${key}" x="${p.x - 4 * px}" y="${p.y - 4 * px}" width="${8 * px}" height="${8 * px}" stroke-width="${1.3 * px}"/>`;
    const ci = (key, p, cls) => `<circle class="handle ${cls || ''}" data-handle="${key}" cx="${p.x}" cy="${p.y}" r="${4.5 * px}" stroke-width="${1.3 * px}"/>`;
    const ln = (a, b) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#c98a00" stroke-width="${px}" pointer-events="none"/>`;
    let o = '';
    switch (s.type) {
      case 'line': o += sq('p1', s.p1) + sq('p2', s.p2); break;
      case 'arc': o += sq('p1', s.p1) + sq('p2', s.p2) + ci('mid', G.arcMid(s.p1, s.p2, s.bulge), 'ctrl'); break;
      case 'bezier': o += ln(s.p1, s.c1) + ln(s.p2, s.c2) + sq('p1', s.p1) + sq('p2', s.p2) + ci('c1', s.c1, 'ctrl') + ci('c2', s.c2, 'ctrl'); break;
      case 'polygon': {
        const nd = getNode();
        s.points.forEach((p, i) => {
          const isEnd = !s.closed && (i === 0 || i === s.points.length - 1);
          const cls = nd && nd.s === s && nd.i === i ? 'node sel' : 'node';
          o += isEnd ? sq('v' + i, p, nd && nd.s === s && nd.i === i ? 'sel' : '') : ci('v' + i, p, cls);
        });
        break;
      }
      case 'frame': case 'image':
        rectCorners(s).forEach((p, i) => { o += sq('k' + i, p); });
        break;
      case 'circle':
        o += ci('c', s.c) + sq('r', { x: s.c.x + s.r, y: s.c.y });
        break;
      case 'detail':
        o += ci('s', s.s) + sq('sr', { x: s.s.x + s.sr, y: s.s.y }) + ci('t', s.t) + sq('tr', { x: s.t.x + s.tr, y: s.t.y });
        break;
      case 'dim':
        if (s.kind === 'ang') {
          const ua = G.norm(G.sub(s.a, s.v)), ub = G.norm(G.sub(s.b, s.v));
          o += sq('v', s.v) + sq('a', s.a) + sq('b', s.b) + ci('r', G.add(s.v, G.mul(G.norm(G.add(ua, ub)), s.r || 10)), 'ctrl');
        } else o += sq('p1', s.p1) + sq('p2', s.p2) + ci('off', G.lerp(dimLine(s).a, dimLine(s).b, 0.5), 'ctrl');
        break;
      case 'symbol': {
        const c = { x: s.x, y: s.y };
        const hp = symbolHandles(s, px);
        o += `<line x1="${c.x}" y1="${c.y}" x2="${hp.rot.x}" y2="${hp.rot.y}" stroke="#2e7d32" stroke-width="${px}" pointer-events="none"/>`;
        o += ci('rot', hp.rot, 'rot') + sq('scale', hp.scale);
        break;
      }
    }
    return o;
  }
  function rectCorners(s) { return [s.p, { x: s.p.x + s.w, y: s.p.y }, { x: s.p.x + s.w, y: s.p.y + s.h }, { x: s.p.x, y: s.p.y + s.h }]; }
  function dimLine(s) {
    const n = G.perp(G.norm(G.sub(s.p2, s.p1))), off = s.off == null ? 8 : s.off;
    return { a: G.add(s.p1, G.mul(n, off)), b: G.add(s.p2, G.mul(n, off)), n };
  }
  function symbolRadius(s) {
    const d = SYM.get(s.symbol); const b = d ? d.box : [-10, -10, 20, 20];
    return Math.max(Math.hypot(b[0], b[1]), Math.hypot(b[0] + b[2], b[1]), Math.hypot(b[0], b[1] + b[3]), Math.hypot(b[0] + b[2], b[1] + b[3])) * (s.scale || 1);
  }
  function symbolHandles(s, px) {
    const c = { x: s.x, y: s.y }, rr = symbolRadius(s);
    return {
      rot: G.add(c, G.mul(G.dirFromDisp((s.rotation || 0) + 90), rr + 14 * px)),
      scale: G.add(c, G.mul(G.dirFromDisp((s.rotation || 0) - 45), rr))
    };
  }
  function unionBBox(shapes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of shapes) { const b = R.shapeBBox(s); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // ------------------------------------------------------------------
  // Aggancio (snap)
  // ------------------------------------------------------------------
  let snapCache = null;
  function invalidate() { snapCache = null; }
  function getSnapData(excl) {
    const key = excl && excl.size ? [...excl].sort().join(',') : '';
    if (snapCache && snapCache.key === key && snapCache.page === page()) return snapCache;
    const pts = [], segs = [];
    for (const s of page().shapes) {
      if (excl && excl.has(s.id)) continue;
      switch (s.type) {
        case 'line':
          pts.push({ p: s.p1, kind: 'end' }, { p: s.p2, kind: 'end' }, { p: G.lerp(s.p1, s.p2, 0.5), kind: 'mid' });
          segs.push({ a: s.p1, b: s.p2, id: s.id });
          break;
        case 'arc': case 'bezier': {
          pts.push({ p: s.p1, kind: 'end' }, { p: s.p2, kind: 'end' });
          if (s.type === 'arc') pts.push({ p: G.arcMid(s.p1, s.p2, s.bulge), kind: 'mid' });
          const pl = G.shapePolyline(s, 48);
          for (let i = 0; i < pl.length - 1; i++) segs.push({ a: pl[i], b: pl[i + 1], id: s.id });
          break;
        }
        case 'polygon': {
          const pl = G.shapePolyline(s);
          s.points.forEach(p => pts.push({ p, kind: 'end' }));
          for (let i = 0; i < pl.length - 1; i++) {
            segs.push({ a: pl[i], b: pl[i + 1], id: s.id + ':' + i });
            pts.push({ p: G.lerp(pl[i], pl[i + 1], 0.5), kind: 'mid' });
          }
          break;
        }
        case 'circle': {
          pts.push({ p: s.c, kind: 'point' });
          G.circleQuadrants(s).forEach(p => pts.push({ p, kind: 'end' }));
          const pl = G.shapePolyline(s, 96);
          for (let i = 0; i < pl.length - 1; i++) segs.push({ a: pl[i], b: pl[i + 1], id: s.id });
          break;
        }
        case 'point': pts.push({ p: { x: s.x, y: s.y }, kind: 'point' }); break;
        case 'symbol': pts.push({ p: { x: s.x, y: s.y }, kind: 'point' }); break;
      }
      if (EXT.gridSegments) EXT.gridSegments(s).forEach(([a, b], i) => { segs.push({ a, b, id: s.id + ':g' + i, guide: true }); });
    }
    // intersezioni
    const bb = segs.map(s => [Math.min(s.a.x, s.b.x), Math.min(s.a.y, s.b.y), Math.max(s.a.x, s.b.x), Math.max(s.a.y, s.b.y)]);
    const baseId = (id) => String(id).split(':')[0];
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const A = segs[i], B = segs[j];
        if (A.id === B.id) continue;
        if (baseId(A.id) === baseId(B.id) && String(A.id).indexOf(':') < 0) continue; // stessa curva
        const a = bb[i], b = bb[j];
        if (a[2] < b[0] - 1e-9 || b[2] < a[0] - 1e-9 || a[3] < b[1] - 1e-9 || b[3] < a[1] - 1e-9) continue;
        const r = G.segIntersect(A.a, A.b, B.a, B.b);
        if (r) pts.push({ p: r.p, kind: 'int' });
      }
    }
    snapCache = { key, page: page(), pts, segs };
    return snapCache;
  }

  function kindEnabled(kind) {
    if (kind === 'end' || kind === 'point') return settings.snapPoints;
    if (kind === 'int') return settings.snapInt;
    if (kind === 'mid') return settings.snapMid;
    return true;
  }

  function findSnap(raw, excl) {
    if (st.mouse.alt) return null;
    const tol = hitPx() / st.view.zoom;
    const data = getSnapData(excl);
    let best = null, bs = Infinity;
    for (const c of data.pts) {
      if (!kindEnabled(c.kind)) continue;
      const d = G.dist(raw, c.p);
      if (d > tol) continue;
      const score = d + (c.kind === 'mid' ? tol * 0.35 : 0) + (c.kind === 'int' ? tol * 0.05 : 0);
      if (score < bs) { bs = score; best = { p: G.clone(c.p), kind: c.kind }; }
    }
    if (best) return best;
    if (settings.snapOn) {
      let bd = tol * 0.7;
      for (const sg of data.segs) {
        const r = G.nearestOnSeg(raw, sg.a, sg.b);
        if (r.d < bd) { bd = r.d; best = { p: r.p, kind: 'on' }; }
      }
      if (best) return best;
    }
    if (settings.snapGrid) {
      const g = Math.max(0.5, Number(settings.gridSize) || 5);
      return { p: { x: Math.round(raw.x / g) * g, y: Math.round(raw.y / g) * g }, kind: 'grid' };
    }
    return null;
  }

  // Risolve il punto del cursore: blocco angolo (Ctrl) relativo a origin + aggancio
  function resolvePoint(raw, origin, excl) {
    if (st.mouse.ctrl && origin) {
      const c = G.constrainToAngle(origin, raw, angleCands());
      let p = c.p, kind = 'angle';
      if (!st.mouse.alt) {
        const tol = hitPx() / st.view.zoom;
        const data = getSnapData(excl);
        let best = null, bd = tol;
        for (const sp of data.pts) {
          if (!kindEnabled(sp.kind)) continue;
          const v = G.sub(sp.p, origin);
          const along = G.dot(v, c.dir);
          if (along <= 1e-6) continue;
          if (Math.abs(G.cross(c.dir, v)) > 1e-3) continue;
          const d = G.dist(sp.p, p);
          if (d < bd) { bd = d; best = { p: G.clone(sp.p), kind: sp.kind }; }
        }
        for (const sg of data.segs) {
          const h = G.raySegIntersect(origin, c.dir, sg.a, sg.b);
          if (!h) continue;
          const d = G.dist(h.p, p);
          if (d < bd - 1e-9) { bd = d; best = { p: h.p, kind: 'int' }; }
        }
        if (best) { p = best.p; kind = 'angle+' + best.kind; }
      }
      return { p, snap: { p, kind }, angle: c.angle };
    }
    const s = findSnap(raw, excl);
    return s ? { p: s.p, snap: s } : { p: G.clone(raw), snap: null };
  }

  // ------------------------------------------------------------------
  // Strumenti di disegno
  // ------------------------------------------------------------------
  const TOOLS = [
    { id: 'select', label: 'Seleziona', key: 'V', icon: '<path d="M6 3 L6 19 L10 15 L13 21.5 L15.5 20.5 L12.6 14.3 L18 14 Z" fill="currentColor"/>' },
    { id: 'line', label: 'Linea', key: 'L', icon: '<path d="M4 20 L20 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
    { id: 'arc', label: 'Arco', key: 'C', icon: '<path d="M4 19 Q12 -1 20 19" fill="none" stroke="currentColor" stroke-width="2"/>' },
    { id: 'bezier', label: 'Bézier', key: 'B', icon: '<path d="M3 19 C 7 3, 15 23, 21 5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="3" r="1.6" fill="currentColor"/><circle cx="15" cy="23" r="1.6" fill="currentColor"/>' },
    { id: 'rect', label: 'Rettangolo', key: 'R', icon: '<rect x="4" y="5" width="16" height="14" fill="none" stroke="currentColor" stroke-width="2"/>' },
    { id: 'circle', label: 'Cerchio', key: 'E', icon: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>' },
    { id: 'polygon', label: 'Poligono', key: 'P', icon: '<path d="M12 3 L21 12 L12 21 L3 12 Z" fill="none" stroke="currentColor" stroke-width="2"/>' },
    { id: 'divide', label: 'Dividi', key: 'D', icon: '<path d="M3 12 L21 12" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="12" r="2.4" fill="#d0342c"/><circle cx="15" cy="12" r="2.4" fill="#d0342c"/>' },
    { id: 'point', label: 'Punto', key: 'K', icon: '<path d="M12 4 L12 20 M4 12 L20 12" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="3" fill="#d0342c"/>' },
    { id: 'node', label: 'Nodo', key: 'N', icon: '<path d="M3 18 L12 7 L21 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="7" r="3" fill="#fff" stroke="#2f6fde" stroke-width="2"/>' },
    { id: 'bisect', label: 'Bisettrice', key: 'I', icon: '<path d="M4 20 L21 20 M4 20 L15 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 20 L21 11" stroke="#2f6fde" stroke-width="2" stroke-dasharray="3 2"/>' },
    { id: 'text', label: 'Testo', key: 'T', icon: '<text x="12" y="19" text-anchor="middle" font-size="18" font-weight="bold" fill="currentColor" font-family="Georgia, serif">T</text>' }
  ];
  const EXT = OD.ext || { tools: [], cmds: {}, overlays: [] };
  const extTool = (id) => EXT.tools.find(t => t.id === id);
  for (const t of EXT.tools) TOOLS.push({ id: t.id, label: t.label, key: t.key, icon: t.icon });
  const TOOL_HINTS = {
    select: 'Clic per selezionare (Maiusc = aggiungi), trascina per spostare o per selezionare un\'area. Trascina le maniglie per modificare (Ctrl = blocco angolo).',
    line: 'Clic sul punto iniziale e clic sul punto finale (o trascina). Ctrl = blocco angolo, Alt = senza aggancio.',
    arc: '1) punto iniziale  2) punto finale  3) muovi per la curvatura e clic. Ctrl = blocca corda / tangente.',
    bezier: '1) inizio  2) fine  3) primo controllo  4) secondo controllo (Invio = simmetrico). Ctrl = blocca l\'angolo delle tangenti.',
    rect: 'Trascina o clicca due angoli opposti. Ctrl = quadrato.',
    polygon: 'Clic per aggiungere vertici (Ctrl = blocco angolo). Clic sul primo punto o doppio clic/Invio per finire. Backspace = togli ultimo.',
    bisect: 'Bisettrice: scegli la modalità nel pannello a sinistra. La nuova piega si prolunga fino al bordo della carta (o alla prima linea / lunghezza fissa). Esc = ricomincia.',
    node: 'Clic su una linea per aggiungere un nodo (si aggancia a intersezioni e punti). Poi, con Seleziona, trascina il nodo per piegare la linea o usa "Spezza qui". Doppio clic su una linea con Seleziona = nuovo nodo.',
    divide: 'Clic su una linea, arco, Bézier o lato: viene divisa secondo le opzioni. Le misure partono dall\'estremo più vicino al clic.',
    point: 'Clic per inserire un punto di riferimento (si aggancia a intersezioni, estremi, linee).',
    text: 'Clic per inserire un testo, poi scrivilo nel pannello Proprietà.'
  };
  for (const t of EXT.tools) TOOL_HINTS[t.id] = t.hint;

  function setTool(id) {
    st.tool = id;
    st.node = null;
    st.drawing = null; st.snapInfo = null;
    if (id !== 'select' && !(extTool(id) && extTool(id).keepSel)) { st.sel.clear(); }
    $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === id));
    svg.classList.toggle('tool-select', id === 'select');
    $('#status-hint').textContent = TOOL_HINTS[id] || '';
    renderToolOptions();
    renderCanvas();
    renderProps();
  }

  function newShapeStyle(presetKey) { return R.makeStyle(presetKey || st.newStyle); }
  function polygonFill() { return st.fillMode === 'none' ? 'none' : st.fillMode === 'white' ? '#ffffff' : st.fillColor; }

  function addShape(s, select) {
    s.id = s.id || uid();
    page().shapes.push(s);
    if (select) st.sel = new Set([s.id]);
    invalidate();
    return s;
  }

  function measureText(a, b) {
    const L = G.dist(a, b);
    let t = `L ${fmt(L, 2)} mm`;
    if (st.doc.settings.unit === 'side') { const ref = R.refSide(st.doc, page()); if (ref > 0) t += ` (${R.fmtLen(st.doc, page(), L, 'side')} lato)`; }
    return t + ` · ${fmt(G.dispAngle(a, b), 2)}°`;
  }
  function setMeasure(t) { $('#status-measure').textContent = t || ''; }

  function screenDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  // anteprima del disegno in corso
  function drawingPreview(px) {
    const d = st.drawing;
    if (!d) return '';
    const ds = st.doc.settings.dashScale;
    const pv = (s) => `<g opacity="0.85" pointer-events="none">${R.shapeSVG(s, { dashScale: ds })}</g>`;
    const thin = (a, b) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#2f6fde" stroke-width="${px}" stroke-dasharray="${3 * px} ${2 * px}" pointer-events="none"/>`;
    const dot = (p, c) => `<circle cx="${p.x}" cy="${p.y}" r="${3.5 * px}" fill="${c || '#2f6fde'}" pointer-events="none"/>`;
    const et = extTool(d.tool);
    if (et) return et.preview ? et.preview(OD.X, d, px, { pv, thin, dot }) : '';
    switch (d.tool) {
      case 'line': return pv({ type: 'line', p1: d.p1, p2: d.p2, style: newShapeStyle() }) + dot(d.p1);
      case 'arc':
        if (d.stage === 1) return thin(d.p1, d.p2) + dot(d.p1);
        return pv({ type: 'arc', p1: d.p1, p2: d.p2, bulge: d.bulge, style: newShapeStyle() }) + thin(d.p1, d.p2) + dot(d.p1) + dot(d.p2);
      case 'bezier': {
        if (d.stage === 1) return thin(d.p1, d.p2) + dot(d.p1);
        return pv({ type: 'bezier', p1: d.p1, c1: d.c1, c2: d.c2, p2: d.p2, style: newShapeStyle() }) +
          thin(d.p1, d.c1) + thin(d.p2, d.c2) + dot(d.p1) + dot(d.p2) + dot(d.c1, '#c98a00') + dot(d.c2, '#c98a00');
      }
      case 'rect': return pv(rectShape(d.p1, d.p2));
      case 'circle': return (d.r > 1e-6 ? pv(circleShape(d.c, d.r)) : '') + thin(d.c, d.p) + dot(d.c);
      case 'polygon': {
        const pts = d.points.concat([d.cur]);
        let o = pv({ type: 'polygon', points: pts, closed: false, style: R.makeStyle(st.closePoly ? 'edge' : st.newStyle) });
        if (d.points.length >= 3 && screenDist(worldToScreen(d.cur), worldToScreen(d.points[0])) < 10) o += `<circle cx="${d.points[0].x}" cy="${d.points[0].y}" r="${7 * px}" fill="none" stroke="#2e7d32" stroke-width="${2 * px}" pointer-events="none"/>`;
        return o + d.points.map(p => dot(p)).join('');
      }
      case 'bisect': {
        let o = '';
        for (const k of d.picks.concat(d.hover ? [d.hover] : [])) {
          if (k.kind === 'line') o += `<line x1="${k.a.x}" y1="${k.a.y}" x2="${k.b.x}" y2="${k.b.y}" stroke="#2f6fde" stroke-opacity="0.4" stroke-width="${5 * px}" pointer-events="none"/>`;
          else o += dot(k.p, k === d.hover ? '#93b4ee' : '#2f6fde');
        }
        if (st.bis.mode === 'angle' && d.picks.length >= 2) {
          const V = d.picks[1].p;
          for (const k of [d.picks[0]].concat(d.picks[2] ? [d.picks[2]] : d.hover ? [d.hover] : [])) o += thin(V, k.p);
        }
        if (d.result) {
          o += pv({ type: 'line', p1: d.result.p1, p2: d.result.p2, style: newShapeStyle() });
          o += dot(d.result.p1, '#2e7d32') + dot(d.result.p2, '#2e7d32');
        }
        return o;
      }
      case 'nodeprev': {
        let o = '';
        if (d.target) {
          const s = findShape(d.target);
          if (s) o += `<path d="${R.pathD(s)}" fill="none" stroke="#2f6fde" stroke-opacity="0.35" stroke-width="${5 * px}" pointer-events="none"/>`;
        }
        if (d.p) o += `<circle cx="${d.p.x}" cy="${d.p.y}" r="${4.5 * px}" fill="#fff" stroke="#2f6fde" stroke-width="${2 * px}" pointer-events="none"/>`;
        return o;
      }
      case 'divide': {
        if (!d.target) return '';
        const s = findShape(d.target);
        if (!s) return '';
        let o = `<path d="${R.pathD(d.calc.base)}" fill="none" stroke="#d0342c" stroke-opacity="0.35" stroke-width="${5 * px}" pointer-events="none"/>`;
        o += dot(d.calc.from, '#2e7d32');
        for (const p of d.calc.points) o += `<circle cx="${p.x}" cy="${p.y}" r="${4 * px}" fill="#d0342c" stroke="#fff" stroke-width="${px}" pointer-events="none"/>`;
        return o;
      }
    }
    return '';
  }

  function circleShape(c, r) { return { type: 'circle', c: G.clone(c), r, fill: 'none', style: R.makeStyle('edge') }; }
  function finishCircle() {
    const d = st.drawing; st.drawing = null;
    if (d && d.r > 1e-6) { pushHistory(); addShape(circleShape(d.c, d.r)); scheduleThumbs(); }
    renderCanvas();
  }
  function rectShape(a, b) {
    return {
      type: 'polygon', closed: true, fill: polygonFill(), style: R.makeStyle('edge'),
      points: [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]
    };
  }

  // ---------- Divisione ----------
  function parseList(str) {
    return String(str).split(';').map(s => s.trim()).filter(Boolean).map(s => G.evalExpr(s));
  }
  function divideCalc(s, raw) {
    let base = s, edge = null;
    if (s.type === 'polygon') {
      const r = G.nearestOnShape(s, raw);
      const n = s.points.length;
      edge = r.edge;
      base = { type: 'line', p1: s.points[edge], p2: s.points[(edge + 1) % n] };
    }
    const tb = G.lengthTable(base);
    const L = tb.total;
    const a = G.shapePoint(base, 0), b = G.shapePoint(base, 1);
    const reversed = G.dist(raw, b) < G.dist(raw, a);
    const dv = st.divide;
    let fr = [];
    if (dv.mode === 'equal') {
      const n = Math.max(2, Math.min(64, Math.round(dv.n) || 2));
      for (let k = 1; k < n; k++) fr.push(k / n);
    } else if (dv.mode === 'ratio') {
      fr = parseList(dv.ratio);
    } else {
      fr = parseList(dv.dist).map(d => d / L);
    }
    fr = fr.filter(v => v > 1e-9 && v < 1 - 1e-9).map(v => reversed ? 1 - v : v);
    const ts = fr.map(v => G.tAtFraction(base, v, tb));
    return { base, edge, ts, points: ts.map(t => G.shapePoint(base, t)), from: reversed ? b : a, length: L };
  }

  function divideTargetAt(raw) {
    const tol = hitPx() / st.view.zoom;
    let best = null, bd = tol;
    for (const s of page().shapes) {
      if (!(G.isCurve(s) || s.type === 'polygon')) continue;
      const r = G.nearestOnShape(s, raw);
      if (r && r.d < bd) { bd = r.d; best = s; }
    }
    return best;
  }

  function applyDivide(s, calc) {
    if (!calc.ts.length) { toast('Nessun punto di divisione valido per questa lunghezza'); return; }
    pushHistory();
    const act = st.divide.action;
    const shapes = page().shapes;
    if ((act === 'nodes' || act === 'split') && (s.type === 'line' || s.type === 'polygon')) {
      const ins = calc.points.map((p, i) => ({ p, t: calc.ts[i] })).sort((a, b) => a.t - b.t).map(o => o.p);
      const edge = s.type === 'line' ? 0 : calc.edge;
      asPolyline(s);
      s.points.splice(edge + 1, 0, ...ins.map(G.clone));
      if (act === 'split') {
        const cuts = ins.map((_, k) => edge + 1 + k);
        const parts = splitPolyAt(s, cuts);
        replaceShape(s, parts);
      } else st.sel = new Set([s.id]);
    } else if (act === 'split' || act === 'nodes') {
      {
        const parts = G.splitShape(s, calc.ts);
        const idx = shapes.indexOf(s);
        parts.forEach(p => { p.id = uid(); });
        shapes.splice(idx, 1, ...parts);
        st.sel = new Set(parts.map(p => p.id));
      }
    } else if (act === 'pinch') {
      for (let i = 0; i < calc.points.length; i++) {
        const p = calc.points[i];
        const n = G.perp(G.shapeTangent(calc.base, calc.ts[i]));
        const half = 2.5;
        shapes.push({ id: uid(), type: 'line', p1: G.add(p, G.mul(n, half)), p2: G.sub(p, G.mul(n, half)), style: R.makeStyle('crease') });
        shapes.push({ id: uid(), type: 'point', x: p.x, y: p.y });
      }
    } else {
      for (const p of calc.points) {
        if (shapes.some(o => o.type === 'point' && Math.hypot(o.x - p.x, o.y - p.y) < 1e-6)) continue;
        shapes.push({ id: uid(), type: 'point', x: p.x, y: p.y });
      }
    }
    invalidate();
    toast(`Divisione: ${calc.points.length} punt${calc.points.length === 1 ? 'o' : 'i'} (lunghezza ${fmt(calc.length, 2)} mm)`);
    renderAll();
  }

  // ---------- Nodi sulle linee ----------
  // Una linea con nodi diventa una spezzata (poligono aperto) con lo stesso stile e le stesse frecce.
  function getNode() {
    if (!st.node) return null;
    const s = findShape(st.node.id);
    if (!s || s.type !== 'polygon' || !st.sel.has(s.id) || st.node.i < 0 || st.node.i >= s.points.length) return null;
    return { s, i: st.node.i };
  }
  function asPolyline(s) {
    if (s.type === 'line') {
      s.type = 'polygon'; s.points = [s.p1, s.p2]; s.closed = false; s.fill = 'none';
      delete s.p1; delete s.p2;
    }
    return s;
  }
  function simplifyPoly(s) {
    if (s.type === 'polygon' && !s.closed && s.points.length === 2) {
      s.type = 'line'; s.p1 = s.points[0]; s.p2 = s.points[1];
      delete s.points; delete s.closed; delete s.fill;
    }
    return s;
  }
  function replaceShape(s, parts) {
    const shapes = page().shapes, idx = shapes.indexOf(s);
    parts.forEach(p => { p.id = p.id || uid(); });
    shapes.splice(idx, 1, ...parts);
    st.sel = new Set(parts.map(p => p.id));
    st.node = null;
  }
  // Punto sulla forma dove inserire il nodo: preferisce un punto agganciato che giace sulla forma
  function nodePointFor(s, raw) {
    const snap = findSnap(raw, null);
    if (snap) {
      const r = G.nearestOnShape(s, snap.p);
      if (r && r.d < 1e-6) return { p: G.clone(snap.p), t: r.t, edge: r.edge, snap };
    }
    const r = G.nearestOnShape(s, raw);
    return { p: r.p, t: r.t, edge: r.edge, snap: null };
  }
  function insertNode(s, raw) {
    const np = nodePointFor(s, raw);
    if (s.type === 'arc' || s.type === 'bezier') {
      if (np.t < 1e-6 || np.t > 1 - 1e-6) return null;
      replaceShape(s, G.splitShape(s, [np.t]));
      toast('Curva divisa in due parti nel nodo');
      return null;
    }
    const edge = s.type === 'line' ? 0 : np.edge;
    asPolyline(s);
    const n = s.points.length;
    const a = s.points[edge], b = s.points[(edge + 1) % n];
    st.sel = new Set([s.id]);
    if (G.dist(np.p, a) < 1e-6) { st.node = { id: s.id, i: edge }; return st.node; }
    if (G.dist(np.p, b) < 1e-6) { st.node = { id: s.id, i: (edge + 1) % n }; return st.node; }
    s.points.splice(edge + 1, 0, G.clone(np.p));
    st.node = { id: s.id, i: edge + 1 };
    return st.node;
  }
  // Spezza una spezzata/poligono nei nodi indicati (indici dei vertici)
  function splitPolyAt(s, cuts) {
    const pts = s.points, n = pts.length;
    const seqs = [];
    if (!s.closed) {
      const c = [...new Set(cuts)].filter(i => i > 0 && i < n - 1).sort((a, b) => a - b);
      let prev = 0;
      for (const i of c) { seqs.push(pts.slice(prev, i + 1)); prev = i; }
      seqs.push(pts.slice(prev));
    } else {
      const c = [...new Set(cuts)].filter(i => i >= 0 && i < n).sort((a, b) => a - b);
      if (!c.length) return [s];
      const rot = [...pts.slice(c[0]), ...pts.slice(0, c[0]), pts[c[0]]];
      const cc = c.map(i => (i - c[0] + n) % n).filter(i => i > 0).concat([n]);
      let prev = 0;
      for (const i of cc) { seqs.push(rot.slice(prev, i + 1)); prev = i; }
    }
    const good = seqs.filter(q => q.length >= 2);
    return good.map((q, k) => {
      const style = Object.assign({}, s.style);
      if (k > 0) style.arrowStart = 'none';
      if (k < good.length - 1) style.arrowEnd = 'none';
      return simplifyPoly({ id: uid(), type: 'polygon', closed: false, fill: 'none', points: q.map(G.clone), style });
    });
  }
  function deleteNode() {
    const nd = getNode(); if (!nd) return;
    const { s, i } = nd;
    if (s.points.length <= (s.closed ? 3 : 2)) { toast('Servono almeno ' + (s.closed ? 3 : 2) + ' nodi'); return; }
    pushHistory();
    s.points.splice(i, 1);
    st.node = null;
    simplifyPoly(s);
    invalidate(); renderAll();
  }
  function splitAtNode() {
    const nd = getNode(); if (!nd) return;
    const { s, i } = nd;
    if (!s.closed && (i === 0 || i === s.points.length - 1)) { toast('Non si può spezzare a un estremo'); return; }
    pushHistory();
    replaceShape(s, splitPolyAt(s, [i]));
    invalidate(); renderAll();
  }
  function splitAllNodes() {
    const polys = selectedShapes().filter(s => s.type === 'polygon');
    if (!polys.length) return;
    pushHistory();
    const ids = [];
    for (const s of polys) {
      const parts = splitPolyAt(s, s.points.map((_, i) => i));
      replaceShape(s, parts);
      ids.push(...parts.map(p => p.id));
    }
    st.sel = new Set(ids);
    invalidate(); renderAll();
    toast(`Divisa in ${ids.length} segmenti`);
  }
  // Angolo (0..360, antiorario) tra il tratto precedente e quello successivo, misurato al nodo
  function nodeTurn(s, i) {
    const n = s.points.length;
    const prev = s.points[(i - 1 + n) % n], cur = s.points[i], next = s.points[(i + 1) % n];
    return G.mod360(G.dispAngle(cur, next) - G.dispAngle(cur, prev));
  }
  // Ruota (piega) tutta la parte della spezzata che segue il nodo
  function rotateAfterNode(s, i, deg) {
    const c = s.points[i];
    for (let j = i + 1; j < s.points.length; j++) s.points[j] = G.rotate(s.points[j], c, deg);
  }
  function nodeCanBend(nd) { return nd && !nd.s.closed && nd.i > 0 && nd.i < nd.s.points.length - 1; }
  function bendAtNode(deg) {
    const nd = getNode(); if (!nodeCanBend(nd)) return;
    pushHistory();
    rotateAfterNode(nd.s, nd.i, deg);
    invalidate(); renderCanvas(); renderProps(); scheduleThumbs();
  }
  function addMidNode() {
    const s = selectedShapes()[0]; if (!s || s.type !== 'line') return;
    pushHistory();
    const m = G.lerp(s.p1, s.p2, 0.5);
    asPolyline(s);
    s.points.splice(1, 0, m);
    st.node = { id: s.id, i: 1 };
    invalidate(); renderAll();
  }

  // ---------- Gestione strumenti: pointer down / move / up ----------
  // ---------- Bisettrice ----------
  // Linea (o lato di poligono) sotto il cursore
  function lineUnder(raw) {
    const s = divideTargetAt(raw);
    if (!s) return null;
    if (s.type === 'line') return { kind: 'line', a: s.p1, b: s.p2, q: G.nearestOnSeg(raw, s.p1, s.p2).p, id: s.id };
    if (s.type === 'polygon') {
      const r = G.nearestOnShape(s, raw), n = s.points.length;
      return { kind: 'line', a: s.points[r.edge], b: s.points[(r.edge + 1) % n], q: r.p, id: s.id + ':' + r.edge };
    }
    return { kind: 'curve' };
  }
  // Prolunga dal punto o lungo d fino alla prima linea incontrata (o per la lunghezza fissa)
  function castRay(o, d, extMode, fixedLen) {
    const hit = (segs) => {
      let best = null;
      for (const sg of segs) {
        const h = G.raySegIntersect(o, d, sg.a, sg.b);
        if (h && h.t > 1e-6 && (!best || h.t < best.t)) best = h;
      }
      return best;
    };
    const ext = extMode || st.bis.extend;
    if (ext === 'paper') {
      // solo i bordi delle forme chiuse (la carta); se non ce ne sono, la prima linea
      const paper = new Set(page().shapes.filter(s => s.type === 'polygon' && s.closed).map(s => s.id));
      const h = hit(getSnapData(null).segs.filter(sg => !sg.guide && paper.has(String(sg.id).split(':')[0])));
      if (h) return h.p;
    }
    if (ext === 'paper' || ext === 'line') {
      const h = hit(getSnapData(null).segs.filter(sg => !sg.guide));
      if (h) return h.p;
    }
    return G.add(o, G.mul(d, Number(fixedLen || st.bis.len) || 60));
  }
  function bothWays(m, d) { return { p1: castRay(m, G.mul(d, -1)), p2: castRay(m, d) }; }

  // Calcola la bisettrice dai punti/linee scelti (picks); ritorna { p1, p2, info } o null
  function bisectCompute(picks) {
    const mode = st.bis.mode;
    if (mode === 'angle') {
      if (picks.length < 3) return null;
      const [A, V, B] = picks.map(k => k.p);
      const u = G.sub(A, V), v = G.sub(B, V);
      if (G.len(u) < 1e-9 || G.len(v) < 1e-9) return null;
      const n1 = G.norm(u), n2 = G.norm(v);
      let d = G.add(n1, n2);
      d = G.len(d) < 1e-9 ? G.perp(n1) : G.norm(d);
      const ang = G.deg(Math.acos(Math.max(-1, Math.min(1, G.dot(n1, n2)))));
      return { p1: G.clone(V), p2: castRay(V, d), info: `angolo ${fmt(ang, 3)}° → ${fmt(ang / 2, 3)}°` };
    }
    if (mode === 'points') {
      if (picks.length < 2) return null;
      const [P, Q] = picks.map(k => k.p);
      if (G.dist(P, Q) < 1e-9) return null;
      const m = G.lerp(P, Q, 0.5), d = G.norm(G.perp(G.sub(Q, P)));
      return Object.assign(bothWays(m, d), { info: `asse di un segmento lungo ${fmt(G.dist(P, Q), 3)} mm` });
    }
    // due linee
    if (picks.length < 2) return null;
    const [L1, L2] = picks;
    const u1 = G.norm(G.sub(L1.b, L1.a)), u2 = G.norm(G.sub(L2.b, L2.a));
    const den = G.cross(u1, u2);
    if (Math.abs(den) < 1e-9) {
      const proj = G.add(L2.a, G.mul(u2, G.dot(G.sub(L1.q, L2.a), u2)));
      const gap = G.dist(L1.q, proj);
      if (gap < 1e-9) return null;
      return Object.assign(bothWays(G.lerp(L1.q, proj, 0.5), u1), { info: `linee parallele: piega a metà (distanza ${fmt(gap, 3)} mm)` });
    }
    const X = G.add(L1.a, G.mul(u1, G.cross(G.sub(L2.a, L1.a), u2) / den));
    const n1 = G.dist(L1.q, X) > 1e-6 ? G.norm(G.sub(L1.q, X)) : u1;
    const n2 = G.dist(L2.q, X) > 1e-6 ? G.norm(G.sub(L2.q, X)) : u2;
    let d = G.add(n1, n2);
    d = G.len(d) < 1e-9 ? G.perp(n1) : G.norm(d);
    const ang = G.deg(Math.acos(Math.max(-1, Math.min(1, G.dot(n1, n2)))));
    const info = `angolo ${fmt(ang, 3)}° → ${fmt(ang / 2, 3)}°`;
    const onBoth = G.nearestOnSeg(X, L1.a, L1.b).d < 1e-6 && G.nearestOnSeg(X, L2.a, L2.b).d < 1e-6;
    if (onBoth) return { p1: X, p2: castRay(X, d), info };
    const c = G.lerp(L1.q, L2.q, 0.5);
    return Object.assign(bothWays(G.add(X, G.mul(d, G.dot(G.sub(c, X), d))), d), { info: info + ' (vertice fuori dalle linee)' });
  }

  function bisectNeeded() { return st.bis.mode === 'angle' ? 3 : 2; }
  function bisectPick(raw) {
    if (st.bis.mode === 'lines') {
      const l = lineUnder(raw);
      return l && l.kind === 'line' ? l : null;
    }
    const r = resolvePoint(raw, null);
    st.snapInfo = r.snap;
    return { kind: 'pt', p: r.p };
  }
  function bisectMove(raw) {
    st.snapInfo = null;
    const d = st.drawing && st.drawing.tool === 'bisect' ? st.drawing : (st.drawing = { tool: 'bisect', picks: [] });
    d.hover = bisectPick(raw);
    const trial = d.hover ? d.picks.concat([d.hover]) : d.picks;
    d.result = trial.length >= bisectNeeded() ? bisectCompute(trial.slice(0, bisectNeeded())) : null;
    const labels = { angle: ['un punto sul primo lato', 'il vertice', 'un punto sul secondo lato'], lines: ['la prima linea', 'la seconda linea'], points: ['il primo punto', 'il secondo punto'] }[st.bis.mode];
    setMeasure(d.result ? d.result.info + ` · L ${fmt(G.dist(d.result.p1, d.result.p2), 2)} mm` : `Scegli ${labels[d.picks.length] || ''}`);
    renderOverlay();
  }
  function bisectDown(raw) {
    const d = st.drawing && st.drawing.tool === 'bisect' ? st.drawing : (st.drawing = { tool: 'bisect', picks: [] });
    const k = bisectPick(raw);
    if (!k) { if (st.bis.mode === 'lines') { const l = lineUnder(raw); if (l && l.kind === 'curve') toast('La bisettrice tra due linee funziona con linee dritte e lati'); } return; }
    if (st.bis.mode === 'lines' && d.picks.length === 1 && d.picks[0].id === k.id) return;
    d.picks.push(k);
    if (d.picks.length < bisectNeeded()) { bisectMove(raw); return; }
    const res = bisectCompute(d.picks);
    st.drawing = { tool: 'bisect', picks: [] };
    if (!res || G.dist(res.p1, res.p2) < 1e-6) { toast('Impossibile calcolare la bisettrice con questi elementi'); renderOverlay(); return; }
    pushHistory();
    addShape({ type: 'line', p1: G.clone(res.p1), p2: G.clone(res.p2), style: newShapeStyle() });
    toast('Bisettrice: ' + res.info);
    renderCanvas(); scheduleThumbs();
  }

  function toolDown(e, raw) {
    if (st.tool === 'bisect') { bisectDown(raw); return; }
    const et = extTool(st.tool);
    if (et) { if (et.down) et.down(OD.X, raw, e); renderOverlay(); return; }
    const d = st.drawing;
    switch (st.tool) {
      case 'line': {
        if (!d) { const r = resolvePoint(raw, null); st.drawing = { tool: 'line', p1: r.p, p2: r.p, downS: st.mouse.s }; }
        else finishLine();
        break;
      }
      case 'arc': {
        if (!d) { const r = resolvePoint(raw, null); st.drawing = { tool: 'arc', stage: 1, p1: r.p, p2: r.p, bulge: 0, downS: st.mouse.s }; }
        else if (d.stage === 1) { if (G.dist(d.p1, d.p2) > 1e-6) d.stage = 2; }
        else finishArc();
        break;
      }
      case 'bezier': {
        if (!d) { const r = resolvePoint(raw, null); st.drawing = { tool: 'bezier', stage: 1, p1: r.p, p2: r.p, downS: st.mouse.s }; }
        else if (d.stage === 1) { if (G.dist(d.p1, d.p2) > 1e-6) { d.stage = 2; d.c1 = G.lerp(d.p1, d.p2, 1 / 3); d.c2 = G.lerp(d.p1, d.p2, 2 / 3); } }
        else if (d.stage === 2) { d.stage = 3; }
        else finishBezier();
        break;
      }
      case 'rect': {
        if (!d) { const r = resolvePoint(raw, null); st.drawing = { tool: 'rect', p1: r.p, p2: r.p, downS: st.mouse.s }; }
        else finishRect();
        break;
      }
      case 'circle': {
        if (!d) { const r = resolvePoint(raw, null); st.drawing = { tool: 'circle', c: r.p, p: r.p, r: 0, downS: st.mouse.s }; }
        else finishCircle();
        break;
      }
      case 'polygon': {
        if (!d) { const r = resolvePoint(raw, null); st.drawing = { tool: 'polygon', points: [r.p], cur: r.p }; }
        else {
          if (d.points.length >= 3 && screenDist(worldToScreen(d.cur), worldToScreen(d.points[0])) < 10) { finishPolygon(true); break; }
          const last = d.points[d.points.length - 1];
          if (G.dist(last, d.cur) > 1e-6) d.points.push(G.clone(d.cur));
        }
        break;
      }
      case 'point': {
        const r = resolvePoint(raw, null);
        pushHistory();
        addShape({ type: 'point', x: r.p.x, y: r.p.y });
        renderCanvas(); scheduleThumbs();
        break;
      }
      case 'text': {
        const r = resolvePoint(raw, null);
        pushHistory();
        addShape({ type: 'text', x: r.p.x, y: r.p.y, text: 'Testo', size: st.textSize, color: '#000000', bold: false, anchor: 'start' }, true);
        setTool('select');
        st.sel = new Set([page().shapes[page().shapes.length - 1].id]);
        renderAll();
        const ta = $('#props textarea[data-k="text"]');
        if (ta) { ta.focus(); ta.select(); }
        break;
      }
      case 'divide': {
        const s = divideTargetAt(raw);
        if (!s) return;
        try { applyDivide(s, divideCalc(s, raw)); } catch (err) { toast('Errore: ' + err.message); }
        break;
      }
      case 'node': {
        const s = divideTargetAt(raw);
        if (!s) return;
        pushHistory();
        insertNode(s, raw);
        invalidate(); renderCanvas(); renderProps(); scheduleThumbs();
        break;
      }
    }
    renderOverlay();
  }

  function toolMove(raw) {
    if (st.tool === 'bisect') { bisectMove(raw); return; }
    const et = extTool(st.tool);
    if (et) { if (et.move) et.move(OD.X, raw); else renderOverlay(); return; }
    const d = st.drawing;
    st.snapInfo = null;
    setMeasure('');
    if (!d) {
      if (['line', 'arc', 'bezier', 'rect', 'circle', 'polygon', 'point', 'text'].includes(st.tool)) {
        const r = resolvePoint(raw, null);
        st.snapInfo = r.snap;
      } else if (st.tool === 'node') {
        const s = divideTargetAt(raw);
        if (s) {
          const np = nodePointFor(s, raw);
          st.snapInfo = np.snap;
          st.drawing = { tool: 'nodeprev', target: s.id, p: np.p };
          renderOverlay();
          st.drawing = null;
          return;
        }
      } else if (st.tool === 'divide') {
        const s = divideTargetAt(raw);
        if (s) {
          try {
            const calc = divideCalc(s, raw);
            st.drawing = null;
            renderOverlayWithDivide(s, calc);
            setMeasure(`Lunghezza ${fmt(calc.length, 2)} mm`);
            return;
          } catch (err) { setMeasure('Errore: ' + err.message); }
        }
      }
      renderOverlay();
      return;
    }
    switch (d.tool) {
      case 'line': { const r = resolvePoint(raw, d.p1); d.p2 = r.p; st.snapInfo = r.snap; setMeasure(measureText(d.p1, d.p2)); break; }
      case 'circle': { const r = resolvePoint(raw, d.c); d.p = r.p; d.r = G.dist(d.c, r.p); st.snapInfo = r.snap; setMeasure(`Raggio ${fmt(d.r, 2)} mm · diametro ${fmt(2 * d.r, 2)} mm`); break; }
      case 'rect': {
        let r = resolvePoint(raw, null), p = r.p;
        if (st.mouse.ctrl) {
          const dx = p.x - d.p1.x, dy = p.y - d.p1.y, m = Math.max(Math.abs(dx), Math.abs(dy));
          p = { x: d.p1.x + Math.sign(dx || 1) * m, y: d.p1.y + Math.sign(dy || 1) * m };
          r = { snap: null };
        }
        d.p2 = p; st.snapInfo = r.snap;
        setMeasure(`${fmt(Math.abs(p.x - d.p1.x), 2)} × ${fmt(Math.abs(p.y - d.p1.y), 2)} mm`);
        break;
      }
      case 'arc': {
        if (d.stage === 1) { const r = resolvePoint(raw, d.p1); d.p2 = r.p; st.snapInfo = r.snap; setMeasure('Corda: ' + measureText(d.p1, d.p2)); }
        else { d.bulge = arcBulge(d.p1, d.p2, raw); setMeasure(arcMeasure(d.p1, d.p2, d.bulge)); }
        break;
      }
      case 'bezier': {
        if (d.stage === 1) { const r = resolvePoint(raw, d.p1); d.p2 = r.p; st.snapInfo = r.snap; setMeasure(measureText(d.p1, d.p2)); }
        else if (d.stage === 2) {
          const r = resolvePoint(raw, d.p1); d.c1 = r.p; st.snapInfo = r.snap;
          d.c2 = mirrorControl(d.p1, d.p2, d.c1);
          setMeasure('Tangente iniziale ' + fmt(G.dispAngle(d.p1, d.c1), 2) + '°');
        } else {
          const r = resolvePoint(raw, d.p2); d.c2 = r.p; st.snapInfo = r.snap;
          setMeasure('Tangente finale ' + fmt(G.dispAngle(d.p2, d.c2), 2) + '°');
        }
        break;
      }
      case 'polygon': {
        const last = d.points[d.points.length - 1];
        const r = resolvePoint(raw, last); d.cur = r.p; st.snapInfo = r.snap;
        setMeasure(measureText(last, d.cur));
        break;
      }
    }
    renderOverlay();
  }

  function renderOverlayWithDivide(s, calc) {
    st.drawing = { tool: 'divide', target: s.id, calc, transient: true };
    renderOverlay();
    st.drawing = null;
  }

  function toolUp() {
    const et = extTool(st.tool);
    if (et) { if (et.up) et.up(OD.X); return; }
    const d = st.drawing;
    if (!d || !d.downS) return;
    const dragged = screenDist(d.downS, st.mouse.s) > 5;
    d.downS = null;
    if (!dragged) return;
    if (d.tool === 'line') finishLine();
    else if (d.tool === 'rect') finishRect();
    else if (d.tool === 'circle') finishCircle();
    else if (d.tool === 'arc' && d.stage === 1) d.stage = 2;
    else if (d.tool === 'bezier' && d.stage === 1) { d.stage = 2; d.c1 = G.lerp(d.p1, d.p2, 1 / 3); d.c2 = G.lerp(d.p1, d.p2, 2 / 3); }
  }

  function arcBulge(p1, p2, raw) {
    let b = G.bulgeFromPoint(p1, p2, raw);
    if (st.mouse.ctrl) {
      const g = G.arcGeom(p1, p2, b);
      const tang = g ? G.dispAngleOfVec(G.arcTangent(g, 0)) : G.dispAngle(p1, p2);
      b = G.bulgeFromTangent(p1, p2, G.snapAngle(tang, angleCands()));
    }
    return b;
  }
  function arcMeasure(p1, p2, b) {
    const g = G.arcGeom(p1, p2, b);
    if (!g) return 'Retta';
    return `R ${fmt(g.r, 2)} mm · ampiezza ${fmt(Math.abs(G.deg(g.span)), 2)}° · tangente ${fmt(G.dispAngleOfVec(G.arcTangent(g, 0)), 2)}°`;
  }
  function mirrorControl(p1, p2, c1) {
    const mid = G.lerp(p1, p2, 0.5), u = G.norm(G.sub(p2, p1));
    const k = G.dot(G.sub(c1, mid), u);
    return G.sub(c1, G.mul(u, 2 * k));
  }

  function finishLine() {
    const d = st.drawing; st.drawing = null;
    if (d && G.dist(d.p1, d.p2) > 1e-6) {
      pushHistory();
      addShape({ type: 'line', p1: G.clone(d.p1), p2: G.clone(d.p2), style: newShapeStyle() });
      scheduleThumbs();
    }
    renderCanvas();
  }
  function finishArc() {
    const d = st.drawing; st.drawing = null;
    if (d && G.dist(d.p1, d.p2) > 1e-6) {
      pushHistory();
      if (Math.abs(d.bulge) < 1e-6) addShape({ type: 'line', p1: G.clone(d.p1), p2: G.clone(d.p2), style: newShapeStyle() });
      else addShape({ type: 'arc', p1: G.clone(d.p1), p2: G.clone(d.p2), bulge: d.bulge, style: newShapeStyle() });
      scheduleThumbs();
    }
    renderCanvas();
  }
  function finishBezier() {
    const d = st.drawing; st.drawing = null;
    if (d && d.stage >= 2) {
      pushHistory();
      addShape({ type: 'bezier', p1: G.clone(d.p1), c1: G.clone(d.c1), c2: G.clone(d.c2), p2: G.clone(d.p2), style: newShapeStyle() });
      scheduleThumbs();
    }
    renderCanvas();
  }
  function finishRect() {
    const d = st.drawing; st.drawing = null;
    if (d && Math.abs(d.p1.x - d.p2.x) > 1e-6 && Math.abs(d.p1.y - d.p2.y) > 1e-6) {
      pushHistory();
      addShape(rectShape(d.p1, d.p2));
      scheduleThumbs();
    }
    renderCanvas();
  }
  function finishPolygon(forceClose) {
    const d = st.drawing; st.drawing = null;
    if (!d) return;
    const pts = d.points.slice();
    const closed = forceClose || st.closePoly;
    if (pts.length >= (closed ? 3 : 2)) {
      pushHistory();
      addShape({
        type: 'polygon', points: pts.map(G.clone), closed,
        fill: closed ? polygonFill() : 'none',
        style: R.makeStyle(closed ? 'edge' : st.newStyle)
      });
      scheduleThumbs();
    }
    renderCanvas();
  }

  // ---------- Selezione e modifica ----------
  function selectDown(e, raw) {
    const hEl = e.target.closest && e.target.closest('[data-handle]');
    const sel = selectedShapes();
    if (hEl && hEl.dataset.handle[0] === 'g' && sel.length > 1) {
      const b = unionBBox(sel), i = parseInt(hEl.dataset.handle.slice(1), 10), cs = groupCorners(b, 0);
      const origs = {}; for (const o of sel) origs[o.id] = clone(o);
      st.drag = { kind: 'scale', corner: cs[i], opp: cs[(i + 2) % 4], center: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, origs, pushed: false };
      return;
    }
    if (hEl && sel.length === 1) {
      st.drag = { kind: 'handle', key: hEl.dataset.handle, id: sel[0].id, orig: clone(sel[0]), pushed: false };
      const k = hEl.dataset.handle;
      const prevNode = st.node;
      st.node = k[0] === 'v' && sel[0].type === 'polygon' ? { id: sel[0].id, i: parseInt(k.slice(1), 10) } : null;
      if (JSON.stringify(prevNode) !== JSON.stringify(st.node)) { renderOverlay(); renderProps(); }
      return;
    }
    const hit = e.target.closest && e.target.closest('[data-id]');
    st.node = null;
    if (hit) {
      const id = hit.dataset.id;
      if (st.mouse.shift) {
        if (st.sel.has(id)) st.sel.delete(id); else st.sel.add(id);
      } else if (!st.sel.has(id)) {
        st.sel = new Set([id]);
      }
      if (!st.sel.size) { renderCanvas(); renderProps(); return; }
      const s = findShape(id);
      const kps = G.shapeKeyPoints(s);
      let ref = kps[0], bd = Infinity;
      for (const k of kps) { const dd = G.dist(k, raw); if (dd < bd) { bd = dd; ref = k; } }
      if (s.type === 'symbol' || s.type === 'text' || s.type === 'point') ref = { x: s.x, y: s.y };
      const origs = {};
      for (const o of selectedShapes()) origs[o.id] = clone(o);
      st.drag = { kind: 'move', start: raw, ref: G.clone(ref), origs, pushed: false };
      renderCanvas(); renderProps();
      return;
    }
    if (!st.mouse.shift) st.sel.clear();
    st.drag = { kind: 'box', start: raw, cur: raw, additive: st.mouse.shift };
    renderOverlay(); renderProps();
  }

  function selectMove(raw) {
    const dr = st.drag;
    st.snapInfo = null;
    if (!dr) { renderOverlay(); return; }
    if (dr.kind === 'box') { dr.cur = raw; renderOverlay(); return; }
    if (dr.kind === 'move') {
      const target = G.add(dr.ref, G.sub(raw, dr.start));
      if (!dr.pushed && screenDist(worldToScreen(dr.start), worldToScreen(raw)) < 3) return;
      const r = resolvePoint(target, dr.ref, new Set(Object.keys(dr.origs)));
      const delta = G.sub(r.p, dr.ref);
      st.snapInfo = r.snap;
      if (!dr.pushed) { pushHistory(); dr.pushed = true; }
      const shapes = page().shapes;
      for (let i = 0; i < shapes.length; i++) {
        const o = dr.origs[shapes[i].id];
        if (!o) continue;
        const c = clone(o);
        G.mapShapePoints(c, p => G.add(p, delta));
        shapes[i] = c;
      }
      setMeasure(`Δ ${fmt(delta.x, 2)}, ${fmt(-delta.y, 2)} mm · ${fmt(G.len(delta), 2)} mm`);
      invalidate();
      renderCanvas();
      return;
    }
    if (dr.kind === 'scale') {
      // Alt (o il tasto alt su mobile) = dal centro; altrimenti dall'angolo opposto
      const o = st.mouse.alt ? dr.center : dr.opp;
      const d0 = G.dist(dr.corner, o);
      if (d0 < 1e-9) return;
      const v = G.sub(dr.corner, o), k = Math.max(0.01, G.dot(G.sub(raw, o), v) / (d0 * d0));
      if (!dr.pushed) { pushHistory(); dr.pushed = true; }
      const shapes = page().shapes;
      for (let i = 0; i < shapes.length; i++) { const or = dr.origs[shapes[i].id]; if (or) shapes[i] = scaleShape(clone(or), o, k); }
      setMeasure(`Scala ${fmt(k * 100, 1)} %`);
      invalidate(); renderCanvas();
      return;
    }
    if (dr.kind === 'handle') {
      if (!dr.pushed) { pushHistory(); dr.pushed = true; }
      dragHandle(dr, raw);
      invalidate();
      renderCanvas();
    }
  }

  function dragHandle(dr, raw) {
    const s = findShape(dr.id), o = dr.orig, key = dr.key;
    if (!s) return;
    const excl = new Set([s.id]);
    if (s.type === 'line') {
      const other = key === 'p1' ? s.p2 : s.p1;
      const r = resolvePoint(raw, other, excl); s[key] = r.p; st.snapInfo = r.snap;
      setMeasure(measureText(s.p1, s.p2));
    } else if (s.type === 'arc') {
      if (key === 'mid') { s.bulge = arcBulge(s.p1, s.p2, raw); }
      else { const other = key === 'p1' ? s.p2 : s.p1; const r = resolvePoint(raw, other, excl); s[key] = r.p; st.snapInfo = r.snap; }
      setMeasure(arcMeasure(s.p1, s.p2, s.bulge));
    } else if (s.type === 'bezier') {
      if (key === 'p1' || key === 'p2') {
        const other = key === 'p1' ? s.p2 : s.p1;
        const r = resolvePoint(raw, other, excl);
        const delta = G.sub(r.p, o[key]);
        s[key] = r.p; st.snapInfo = r.snap;
        const ck = key === 'p1' ? 'c1' : 'c2';
        s[ck] = G.add(o[ck], delta);
      } else {
        const anchor = key === 'c1' ? s.p1 : s.p2;
        const r = resolvePoint(raw, anchor, excl); s[key] = r.p; st.snapInfo = r.snap;
        setMeasure('Tangente ' + fmt(G.dispAngle(anchor, s[key]), 2) + '°');
      }
    } else if (s.type === 'polygon') {
      const i = parseInt(key.slice(1), 10), n = s.points.length;
      const prevIdx = i > 0 ? i - 1 : (s.closed ? n - 1 : 1);
      const r = resolvePoint(raw, s.points[prevIdx], excl);
      s.points[i] = r.p; st.snapInfo = r.snap;
      setMeasure(measureText(s.points[prevIdx], s.points[i]));
    } else if (s.type === 'frame' || s.type === 'image') {
      const i = parseInt(key.slice(1), 10), oc = rectCorners(o), opp = oc[(i + 2) % 4];
      let p = resolvePoint(raw, null, excl).p;
      if (s.type === 'image' && !st.mouse.ctrl) { // mantiene le proporzioni (Ctrl = libere)
        const k = Math.max(Math.abs(p.x - opp.x) / (o.w || 1), Math.abs(p.y - opp.y) / (o.h || 1));
        p = { x: opp.x + Math.sign(oc[i].x - opp.x) * o.w * k, y: opp.y + Math.sign(oc[i].y - opp.y) * o.h * k };
      }
      s.p = { x: Math.min(p.x, opp.x), y: Math.min(p.y, opp.y) };
      s.w = Math.max(1, Math.abs(p.x - opp.x)); s.h = Math.max(1, Math.abs(p.y - opp.y));
      setMeasure(`${fmt(s.w, 2)} × ${fmt(s.h, 2)} mm`);
    } else if (s.type === 'circle') {
      if (key === 'c') { const r = resolvePoint(raw, null, excl); s.c = r.p; st.snapInfo = r.snap; }
      else { const r = resolvePoint(raw, s.c, excl); s.r = Math.max(0.2, G.dist(s.c, r.p)); st.snapInfo = r.snap; }
      setMeasure(`Raggio ${fmt(s.r, 2)} mm`);
    } else if (s.type === 'detail') {
      if (key === 's' || key === 't') { const r = resolvePoint(raw, null, excl); s[key] = r.p; st.snapInfo = r.snap; }
      else if (key === 'sr') { s.sr = Math.max(0.5, G.dist(s.s, raw)); s.tr = s.sr * (o.tr / o.sr); }
      else s.tr = Math.max(1, G.dist(s.t, raw));
      setMeasure(`Ingrandimento × ${fmt(s.tr / s.sr, 2)}`);
    } else if (s.type === 'dim') {
      if (key === 'off') { const n = G.perp(G.norm(G.sub(s.p2, s.p1))); s.off = fmt(G.dot(G.sub(raw, s.p1), n), 2); }
      else if (key === 'r') s.r = Math.max(1, fmt(G.dist(s.v, raw), 2));
      else { const r = resolvePoint(raw, null, excl); s[key] = r.p; st.snapInfo = r.snap; }
    } else if (s.type === 'symbol') {
      const c = { x: s.x, y: s.y };
      if (key === 'rot') {
        let a = G.mod360(G.dispAngle(c, raw) - 90);
        if (st.mouse.ctrl) a = G.snapAngle(a, angleCands());
        s.rotation = fmt(a, 3);
        setMeasure('Rotazione ' + fmt(s.rotation, 2) + '°');
      } else if (key === 'scale') {
        const hp = symbolHandles(o, 1 / st.view.zoom);
        const d0 = G.dist(c, hp.scale);
        let sc = (o.scale || 1) * G.dist(c, raw) / (d0 || 1);
        if (st.mouse.ctrl) sc = Math.round(sc * 4) / 4;
        s.scale = Math.max(0.05, fmt(sc, 3));
        setMeasure('Scala ' + fmt(s.scale, 2));
      }
    }
  }

  function selectUp() {
    const dr = st.drag;
    st.drag = null;
    if (!dr) return;
    if (dr.kind === 'box') {
      const a = dr.start, b = dr.cur;
      if (screenDist(worldToScreen(a), worldToScreen(b)) > 3) {
        const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
        for (const s of page().shapes) {
          const bb = R.shapeBBox(s);
          if (bb.x >= x0 && bb.x + bb.w <= x1 && bb.y >= y0 && bb.y + bb.h <= y1) st.sel.add(s.id);
        }
      }
    }
    if (dr.pushed) scheduleThumbs();
    st.snapInfo = null;
    setMeasure('');
    renderCanvas();
    renderProps();
  }

  // ---------- Operazioni sulla selezione ----------
  function deleteSelection() {
    if (!st.sel.size) return;
    pushHistory();
    page().shapes = page().shapes.filter(s => !st.sel.has(s.id));
    st.sel.clear(); invalidate(); renderAll();
  }
  function duplicateSelection(offset) {
    const sel = selectedShapes();
    if (!sel.length) return;
    pushHistory();
    const off = offset == null ? 5 : offset;
    const ids = [];
    for (const s of sel) {
      const c = clone(s); c.id = uid();
      G.mapShapePoints(c, p => ({ x: p.x + off, y: p.y + off }));
      page().shapes.push(c); ids.push(c.id);
    }
    st.sel = new Set(ids); invalidate(); renderAll();
  }
  // ---------------------------------------------------------------- appunti
  // Gli oggetti copiati hanno un punto base: incollando "nel punto indicato" il punto base
  // finisce sul punto scelto (agganciato ai punti notevoli come durante il disegno).
  // Il punto base è il punto indicato con il menu contestuale, oppure il punto sotto il
  // cursore con Ctrl+C / Ctrl+X, altrimenti il centro degli oggetti.
  const snapAt = (raw, origin) => resolvePoint(raw, origin || null, null).p;
  function copySelection(base) {
    const sel = selectedShapes();
    if (!sel.length) { toast('Nessun oggetto selezionato'); return false; }
    const b = unionBBox(sel);
    st.clipboard = { shapes: clone(sel), base: base ? G.clone(base) : { x: b.x + b.w / 2, y: b.y + b.h / 2 } };
    toast(`Copiat${sel.length === 1 ? 'o 1 oggetto' : 'i ' + sel.length + ' oggetti'}${base ? ' (punto base indicato)' : ''}`);
    return true;
  }
  function cutSelection(base) { if (copySelection(base)) deleteSelection(); }
  const clipShapes = () => (st.clipboard && st.clipboard.shapes && st.clipboard.shapes.length ? st.clipboard.shapes : null);
  // incolla: at = punto di destinazione del punto base; senza "at" incolla nella posizione originale
  function pasteAt(at) {
    const list = clipShapes(); if (!list) { toast('Gli appunti sono vuoti'); return; }
    pushHistory();
    const ids = [];
    let dx = 0, dy = 0;
    if (at) { dx = at.x - st.clipboard.base.x; dy = at.y - st.clipboard.base.y; }
    else if (list.some(c => page().shapes.some(s => s.id === c.id))) { dx = dy = 5; } // stessi oggetti presenti: sfalsa di 5 mm
    for (const s of list) {
      const c = clone(s); c.id = uid();
      if (dx || dy) G.mapShapePoints(c, p => ({ x: p.x + dx, y: p.y + dy }));
      page().shapes.push(c); ids.push(c.id);
    }
    st.pasting = null;
    if (st.tool !== 'select') setTool('select');
    st.sel = new Set(ids); invalidate(); renderAll();
  }
  // modalità "incolla": l'anteprima segue il puntatore, un clic (o un tocco) la posa
  function startPaste() {
    if (!clipShapes()) { toast('Gli appunti sono vuoti'); return; }
    if (st.drawing) st.drawing = null;
    st.pasting = { p: null };
    if (st.mouse.inside) st.pasting.p = snapAt(st.mouse.w, st.clipboard.base);
    $('#status-hint').textContent = 'Incolla: clic sul punto in cui portare il punto base (Ctrl = blocca la direzione, Esc annulla)';
    renderOverlay();
  }
  function cancelPaste() { st.pasting = null; st.snapInfo = null; $('#status-hint').textContent = TOOL_HINTS[st.tool] || ''; renderOverlay(); }
  function pastePreview(px) {
    const P = st.pasting; if (!P || !P.p || !clipShapes()) return '';
    const dx = P.p.x - st.clipboard.base.x, dy = P.p.y - st.clipboard.base.y;
    const ds = st.doc.settings.dashScale;
    let g = '';
    for (const s of clipShapes()) { const c = clone(s); G.mapShapePoints(c, p => ({ x: p.x + dx, y: p.y + dy })); g += R.shapeSVG(c, { dashScale: ds }); }
    const r = 5 * px;
    return `<g opacity="0.55" pointer-events="none">${g}</g><path d="M ${P.p.x - r} ${P.p.y} L ${P.p.x + r} ${P.p.y} M ${P.p.x} ${P.p.y - r} L ${P.p.x} ${P.p.y + r}" stroke="#2e7d32" stroke-width="${1.5 * px}" pointer-events="none"/><circle cx="${P.p.x}" cy="${P.p.y}" r="${2.2 * px}" fill="#2e7d32" pointer-events="none"/>`;
  }
  function pasteMove(raw) {
    const r = resolvePoint(raw, st.clipboard.base, null);
    st.pasting.p = r.p; st.snapInfo = r.snap; renderOverlay();
  }
  const paste = () => (st.mouse.inside ? pasteAt(snapAt(st.mouse.w)) : startPaste());

  // ---------------------------------------------------------------- menu contestuale
  function hideCtxMenu() { const m = $('#ctx-menu'); if (m) m.classList.add('hidden'); }
  // clientX/Y: posizione sullo schermo; target: elemento sotto il puntatore (per selezionare l'oggetto)
  function showCtxMenu(clientX, clientY, target) {
    const r = svg.getBoundingClientRect();
    const raw = screenToWorld(clientX - r.left, clientY - r.top);
    const hit = target && target.closest && target.closest('[data-id]');
    if (hit && !st.sel.has(hit.dataset.id) && findShape(hit.dataset.id)) {
      if (st.tool !== 'select') setTool('select');
      st.sel = new Set([hit.dataset.id]); renderCanvas(); renderProps();
    }
    const P = snapAt(raw);
    const hasSel = st.sel.size > 0, hasClip = !!clipShapes();
    let m = $('#ctx-menu');
    if (!m) { m = document.createElement('div'); m.id = 'ctx-menu'; document.body.appendChild(m); }
    const it = (cmd, label, key, en) => `<button data-ctx="${cmd}"${en ? '' : ' disabled'}><span>${label}</span><small>${key}</small></button>`;
    m.innerHTML = it('copy', 'Copia (punto base qui)', 'Ctrl+C', hasSel) + it('cut', 'Taglia (punto base qui)', 'Ctrl+X', hasSel)
      + it('pasteHere', 'Incolla qui', 'Ctrl+V', hasClip) + it('pasteInPlace', 'Incolla nella posizione originale', 'Ctrl+Maiusc+V', hasClip)
      + '<hr>' + it('dup', 'Duplica', 'Ctrl+D', hasSel) + it('del', 'Elimina', 'Canc', hasSel) + it('all', 'Seleziona tutto', 'Ctrl+A', page().shapes.length > 0);
    m.classList.remove('hidden');
    const W = window.innerWidth, H = window.innerHeight, mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.left = Math.max(4, Math.min(clientX, W - mw - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(clientY, H - mh - 4)) + 'px';
    m.onclick = (e) => {
      const b = e.target.closest('button[data-ctx]'); if (!b || b.disabled) return;
      hideCtxMenu();
      ({ copy: () => copySelection(P), cut: () => cutSelection(P), pasteHere: () => pasteAt(P), pasteInPlace: () => pasteAt(null),
        dup: () => duplicateSelection(), del: deleteSelection, all: selectAll })[b.dataset.ctx]();
    };
    st.snapInfo = null; renderOverlay();
  }
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest || !e.target.closest('#ctx-menu')) hideCtxMenu(); }, true);
  window.addEventListener('blur', hideCtxMenu);
  function reorder(dir) {
    const shapes = page().shapes;
    if (!st.sel.size) return;
    pushHistory();
    if (dir === 'front' || dir === 'back') {
      const selS = shapes.filter(s => st.sel.has(s.id)), rest = shapes.filter(s => !st.sel.has(s.id));
      page().shapes = dir === 'front' ? rest.concat(selS) : selS.concat(rest);
    } else if (dir === 'up') {
      for (let i = shapes.length - 2; i >= 0; i--) if (st.sel.has(shapes[i].id) && !st.sel.has(shapes[i + 1].id)) { [shapes[i], shapes[i + 1]] = [shapes[i + 1], shapes[i]]; }
    } else {
      for (let i = 1; i < shapes.length; i++) if (st.sel.has(shapes[i].id) && !st.sel.has(shapes[i - 1].id)) { [shapes[i], shapes[i - 1]] = [shapes[i - 1], shapes[i]]; }
    }
    renderCanvas(); scheduleThumbs();
  }
  function transformSelection(kind, angle) {
    const sel = selectedShapes();
    if (!sel.length) return;
    pushHistory();
    const b = unionBBox(sel);
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    for (const s of sel) {
      if (kind === 'mirrorH') {
        G.mapShapePoints(s, p => ({ x: 2 * c.x - p.x, y: p.y }));
        if (s.type === 'arc') s.bulge = -s.bulge;
        if (s.type === 'symbol') { s.flipX = !s.flipX; s.rotation = G.mod360(-(s.rotation || 0)); }
      } else if (kind === 'mirrorV') {
        G.mapShapePoints(s, p => ({ x: p.x, y: 2 * c.y - p.y }));
        if (s.type === 'arc') s.bulge = -s.bulge;
        if (s.type === 'symbol') { s.flipX = !s.flipX; s.rotation = G.mod360(180 - (s.rotation || 0)); }
      } else if (kind === 'rotate') {
        G.mapShapePoints(s, p => G.rotate(p, c, angle));
        if (s.type === 'symbol') s.rotation = fmt(G.mod360((s.rotation || 0) + angle), 4);
      }
    }
    invalidate(); renderAll();
  }
  function nudge(dx, dy) {
    if (!st.sel.size) return;
    pushHistory();
    for (const s of selectedShapes()) G.mapShapePoints(s, p => ({ x: p.x + dx, y: p.y + dy }));
    invalidate(); renderCanvas(); renderProps(); scheduleThumbs();
  }

  // ------------------------------------------------------------------
  // Eventi del mouse / tastiera
  // ------------------------------------------------------------------
  // st.latch: modificatori "bloccati" dai pulsanti dell'interfaccia touch
  function updateMods(e) {
    const L = st.latch;
    st.mouse.ctrl = !!(e.ctrlKey || e.metaKey || L.ctrl); st.mouse.shift = !!(e.shiftKey || L.shift); st.mouse.alt = !!(e.altKey || L.alt);
  }

  // la cattura può fallire per un tocco già terminato (tocchi brevi sugli schermi touch)
  function capture(e) { try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ } }
  svg.addEventListener('pointerdown', (e) => {
    st.touch = e.pointerType === 'touch';
    updateMods(e);
    const s = evtScreen(e);
    st.mouse.s = s; st.mouse.w = screenToWorld(s.x, s.y);
    if (e.button === 1 || (e.button === 0 && st.space)) {
      st.pan = { sx: s.x, sy: s.y, vx: st.view.x, vy: st.view.y };
      svg.classList.add('panning'); capture(e); e.preventDefault();
      return;
    }
    if (st.pasting) {
      if (e.button === 0) { capture(e); st.pasting.down = true; pasteMove(st.mouse.w); }
      else if (e.button === 2) { st.rightConsumed = true; cancelPaste(); }
      return;
    }
    if (e.button === 2) {
      st.rightConsumed = !!st.drawing;
      if (st.drawing) {
        if (st.drawing.tool === 'polygon' && st.drawing.points.length >= 2) finishPolygon(false);
        else if (st.drawing.tool === 'bezier' && st.drawing.stage >= 2) finishBezier();
        else { st.drawing = null; renderOverlay(); }
      }
      return;
    }
    if (e.button !== 0) return;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    capture(e);
    if (st.tool === 'select') selectDown(e, st.mouse.w);
    else toolDown(e, st.mouse.w);
  });

  svg.addEventListener('pointermove', (e) => {
    updateMods(e);
    const s = evtScreen(e);
    st.mouse.s = s; st.mouse.w = screenToWorld(s.x, s.y);
    $('#status-pos').textContent = `x: ${fmt(st.mouse.w.x, 2)}  y: ${fmt(st.mouse.w.y, 2)} mm`;
    if (st.pan) {
      st.view.x = st.pan.vx + s.x - st.pan.sx; st.view.y = st.pan.vy + s.y - st.pan.sy;
      applyView(); return;
    }
    st.mouse.inside = true;
    refreshMove();
  });

  function refreshMove() {
    if (st.pasting) { pasteMove(st.mouse.w); return; }
    if (st.tool === 'select') selectMove(st.mouse.w);
    else toolMove(st.mouse.w);
  }

  svg.addEventListener('pointercancel', (e) => {
    if (st.pan) { st.pan = null; svg.classList.remove('panning'); return; }
    if (st.pasting) { st.pasting.down = false; return; }
    // gesto interrotto (es. secondo dito sullo schermo): annulla il tratto appena iniziato
    if (st.drawing && st.drawing.downS) { st.drawing = null; st.snapInfo = null; renderOverlay(); return; }
    if (st.tool === 'select') selectUp(); else { toolUp(); renderOverlay(); }
  });
  svg.addEventListener('pointerup', (e) => {
    updateMods(e);
    if (st.pan) { st.pan = null; svg.classList.remove('panning'); return; }
    if (st.pasting) {
      if (e.button === 0 && st.pasting.down) { pasteMove(st.mouse.w); pasteAt(st.pasting.p); }
      return;
    }
    if (e.button !== 0) return;
    if (st.tool === 'select') selectUp();
    else { toolUp(); renderOverlay(); }
  });
  svg.addEventListener('pointerleave', () => {
    st.mouse.inside = false;
    if (!st.drag && !st.drawing && !st.pasting) { st.snapInfo = null; renderOverlay(); }
  });

  svg.addEventListener('dblclick', (e) => {
    if (st.tool === 'polygon' && st.drawing) {
      const d = st.drawing;
      // il doppio clic ha aggiunto un punto ripetuto: rimuovilo
      while (d.points.length > 1 && G.dist(d.points[d.points.length - 1], d.points[d.points.length - 2]) < 1e-6) d.points.pop();
      finishPolygon(false);
      return;
    }
    if (st.tool === 'select') {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const hit = under && under.closest && under.closest('[data-id]');
      if (!hit) return;
      const s = findShape(hit.dataset.id);
      if (s && (s.type === 'line' || s.type === 'polygon' || s.type === 'arc' || s.type === 'bezier')) {
        st.drag = null;
        pushHistory();
        insertNode(s, screenToWorld(evtScreen(e).x, evtScreen(e).y));
        invalidate(); renderCanvas(); renderProps(); scheduleThumbs();
        return;
      }
      const el = s && (s.type === 'text' ? $('#props textarea[data-k="text"]') : $('#props input[data-k="params.text"]'));
      if (el) { el.focus(); el.select(); }
    }
  });

  svg.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    // il tasto destro termina il disegno in corso; altrimenti apre il menu degli appunti
    // (sui dispositivi touch il menu si apre con la pressione prolungata, gestita in mobile.js)
    const consumed = st.rightConsumed; st.rightConsumed = false;
    if (consumed || st.drawing || st.pasting || st.touch || e.pointerType === 'touch') return;
    showCtxMenu(e.clientX, e.clientY, e.target);
  });

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = evtScreen(e);
    if (e.shiftKey && !e.ctrlKey) { st.view.x -= e.deltaY; applyView(); return; }
    const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
    zoomAt(factor, s.x, s.y);
  }, { passive: false });

  function isTyping() {
    const a = document.activeElement;
    return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && a.type !== 'checkbox' && a.type !== 'radio';
  }

  window.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'Control' || k === 'Meta' || k === 'Alt' || k === 'Shift') {
      if (k === 'Alt') e.preventDefault();
      updateMods(e);
      if (!isTyping()) refreshMove();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      const key = k.toLowerCase();
      const map = {
        z: () => (e.shiftKey ? redo() : undo()), y: redo, s: () => (e.shiftKey ? saveProject(true) : saveProject(false)),
        o: openProject, n: newProject, e: () => (e.shiftKey ? exportMultiDialog() : exportPage()), p: exportPdfDialog,
        i: () => runCmd('importDialog'), g: () => runCmd('exportPng')
      };
      if (map[key]) { e.preventDefault(); map[key](); return; }
      if (isTyping()) return;
      const here = () => (st.mouse.inside ? snapAt(st.mouse.w) : null);
      const map2 = { c: () => copySelection(here()), x: () => cutSelection(here()), v: () => (e.shiftKey ? pasteAt(null) : paste()), d: () => duplicateSelection(), a: selectAll };
      if (map2[key]) { e.preventDefault(); map2[key](); }
      return;
    }
    if (k === 'F1') { e.preventDefault(); showHelp(); return; }
    if (isTyping()) { if (k === 'Escape') document.activeElement.blur(); return; }
    if (k === ' ') { st.space = true; e.preventDefault(); return; }
    if (k === 'Escape') {
      if (!$('#modal').classList.contains('hidden')) { closeModal(false); return; }
      if (closeGuide()) return;
      if ($('#ctx-menu') && !$('#ctx-menu').classList.contains('hidden')) { hideCtxMenu(); return; }
      if (st.pasting) { cancelPaste(); return; }
      if (st.drawing) { st.drawing = null; renderOverlay(); }
      else if (st.tool !== 'select') setTool('select');
      else { st.sel.clear(); renderCanvas(); renderProps(); }
      return;
    }
    if (k === 'Enter') {
      if (st.drawing && st.drawing.tool === 'polygon') finishPolygon(false);
      else if (st.drawing && st.drawing.tool === 'bezier' && st.drawing.stage >= 2) finishBezier();
      else if (st.drawing && st.drawing.tool === 'arc' && st.drawing.stage === 2) finishArc();
      else if (extTool(st.tool) && extTool(st.tool).enter) extTool(st.tool).enter(OD.X);
      return;
    }
    if (k === 'Delete' || k === 'Backspace') {
      if (st.drawing && st.drawing.tool === 'polygon') {
        if (st.drawing.points.length > 1) st.drawing.points.pop(); else st.drawing = null;
        renderOverlay(); return;
      }
      if (st.tool === 'select' && getNode()) { deleteNode(); e.preventDefault(); return; }
      deleteSelection(); e.preventDefault(); return;
    }
    if (k.startsWith('Arrow')) {
      const step = e.shiftKey ? 5 : e.altKey ? 0.1 : 1;
      const v = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
      if (v && st.sel.size) { e.preventDefault(); nudge(v[0], v[1]); }
      return;
    }
    if (k === '+' || k === '=') { const r = svg.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); return; }
    if (k === '-') { const r = svg.getBoundingClientRect(); zoomAt(0.8, r.width / 2, r.height / 2); return; }
    if (k === '0') { zoomFit(); return; }
    if (k.toLowerCase() === 'm') { if (st.sel.size) runCmd('invertVM'); return; }
    const t = TOOLS.find(t => t.key.toLowerCase() === k.toLowerCase());
    if (t) setTool(t.id);
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') st.space = false;
    if (['Control', 'Meta', 'Alt', 'Shift'].includes(e.key)) {
      if (e.key === 'Alt') e.preventDefault();
      updateMods(e);
      if (!isTyping()) refreshMove();
    }
  });
  window.addEventListener('blur', () => { st.mouse.ctrl = st.latch.ctrl; st.mouse.alt = st.latch.alt; st.mouse.shift = st.latch.shift; st.space = false; });

  function selectAll() {
    if (st.tool !== 'select') setTool('select');
    st.sel = new Set(page().shapes.map(s => s.id));
    renderCanvas(); renderProps();
  }

  // ------------------------------------------------------------------
  // Pannello strumenti e opzioni
  // ------------------------------------------------------------------
  function buildTools() {
    $('#tools').innerHTML = TOOLS.map(t =>
      `<button data-tool="${t.id}" title="${t.label} (${t.key})"><svg viewBox="0 0 24 24">${t.icon}</svg>${t.label}<span class="key">${t.key}</span></button>`).join('');
    $('#tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTool(b.dataset.tool); });
  }

  const STYLE_CHIPS = ['valley', 'mountain', 'edge', 'crease', 'xray', 'arrowValley', 'arrowMountain', 'arrowUnfold', 'guide'];
  const RATIO_PRESETS = [['1/2', '1/2'], ['1/3', '1/3'], ['2/3', '2/3'], ['1/4', '1/4'], ['1/5', '1/5'], ['1/7', '1/7'], ['√2−1', 'sqrt(2)-1'], ['1/φ', '1/phi'], ['2−√2', '2-sqrt(2)'], ['tan 22.5°', 'tan(22.5)']];

  function renderToolOptions() {
    const box = $('#tool-options');
    const t = st.tool;
    let h = '';
    if (t === 'bisect') {
      const b = st.bis;
      h += `<h3>Bisettrice</h3><div class="seg" id="bis-mode">
        <button data-bis="angle" class="${b.mode === 'angle' ? 'on' : ''}" title="Punto, vertice, punto">Angolo</button>
        <button data-bis="lines" class="${b.mode === 'lines' ? 'on' : ''}" title="Due linee o lati">Due linee</button>
        <button data-bis="points" class="${b.mode === 'points' ? 'on' : ''}" title="Piega che porta un punto sull'altro">Due punti</button></div>
        <p class="hint">${{ angle: '<b>Angolo</b>: clic su un punto del primo lato, sul vertice e su un punto del secondo lato.', lines: '<b>Due linee</b>: clic su due linee o lati della carta. Clicca dalla parte dell\'angolo da dividere. Se sono parallele si ottiene la piega a metà tra le due.', points: '<b>Due punti</b>: la piega che porta il primo punto sul secondo (asse del segmento).' }[b.mode]}</p>
        <div class="sub">Prolunga fino a</div><div class="seg" id="bis-ext">
        <button data-ext="paper" class="${b.extend === 'paper' ? 'on' : ''}" title="Fino al bordo della carta (forme chiuse)">Bordo carta</button>
        <button data-ext="line" class="${b.extend === 'line' ? 'on' : ''}" title="Fino alla prima linea incontrata">Prima linea</button>
        <button data-ext="fixed" class="${b.extend === 'fixed' ? 'on' : ''}">Fissa</button></div>
        <label class="row">Lunghezza fissa (mm) <input type="number" id="bis-len" min="1" step="1" value="${b.len}"></label>`;
    }
    if (['line', 'arc', 'bezier', 'polygon', 'bisect'].includes(t)) {
      h += `<h3${t === "bisect" ? " style=\"margin-top:10px\"" : ""}>Stile nuove linee</h3><div class="chips">` +
        STYLE_CHIPS.map(k => `<button data-style="${k}" class="${st.newStyle === k ? 'on' : ''}">${R.PRESETS[k].label}</button>`).join('') + '</div>';
      if (t === 'polygon') h += `<p class="hint">I poligoni chiusi usano lo stile "Bordo carta".</p>`;
    }
    if (t === 'rect' || t === 'polygon') {
      h += `<h3 style="margin-top:10px">Riempimento carta</h3><div class="seg" id="fill-seg">
        <button data-fill="none" class="${st.fillMode === 'none' ? 'on' : ''}">Nessuno</button>
        <button data-fill="white" class="${st.fillMode === 'white' ? 'on' : ''}">Bianco</button>
        <button data-fill="color" class="${st.fillMode === 'color' ? 'on' : ''}">Colore</button></div>
        <label class="row">Colore lato colorato <input type="color" id="opt-fill-color" value="${st.fillColor}"></label>`;
      if (t === 'polygon') h += `<label class="check"><input type="checkbox" id="opt-close" ${st.closePoly ? 'checked' : ''}> Chiudi forma con Invio / doppio clic</label>`;
    }
    if (t === 'text') h += `<h3>Testo</h3><label class="row">Dimensione (mm) <input type="number" id="opt-text-size" min="1" step="0.5" value="${st.textSize}"></label>`;
    if (t === 'divide') {
      const dv = st.divide;
      h += `<h3>Dividi</h3><div class="seg" id="div-mode">
        <button data-mode="equal" class="${dv.mode === 'equal' ? 'on' : ''}">Parti uguali</button>
        <button data-mode="ratio" class="${dv.mode === 'ratio' ? 'on' : ''}">Rapporto</button>
        <button data-mode="dist" class="${dv.mode === 'dist' ? 'on' : ''}">Distanza</button></div>`;
      if (dv.mode === 'equal') h += `<label class="row">Numero di parti <input type="number" id="div-n" min="2" max="64" step="1" value="${dv.n}"></label>
        <div class="chips">${[2, 3, 4, 5, 6, 7, 8, 16].map(n => `<button data-n="${n}" class="${dv.n === n ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      if (dv.mode === 'ratio') h += `<label class="row col">Frazione dall'estremo vicino <input type="text" id="div-ratio" value="${esc(dv.ratio)}" placeholder="es. 1/3; 2/3"></label>
        <div class="chips">${RATIO_PRESETS.map(([l, v]) => `<button data-ratio="${esc(v)}">${l}</button>`).join('')}</div>
        <p class="hint">Espressioni ammesse: 1/3, 0.25, sqrt(2)-1, 1/phi, tan(22.5). Più valori separati da ";".</p>`;
      if (dv.mode === 'dist') h += `<label class="row col">Distanza (mm) dall'estremo vicino <input type="text" id="div-dist" value="${esc(dv.dist)}" placeholder="es. 10; 25"></label>`;
      h += `<div class="sub">Azione</div><div class="seg" id="div-action">
        <button data-action="points" class="${dv.action === 'points' ? 'on' : ''}">Punti</button>
        <button data-action="nodes" class="${dv.action === 'nodes' ? 'on' : ''}">Nodi</button>
        <button data-action="split" class="${dv.action === 'split' ? 'on' : ''}">Spezza</button>
        <button data-action="pinch" class="${dv.action === 'pinch' ? 'on' : ''}">Segni</button></div>
        <p class="hint"><b>Punti</b>: aggiunge punti di riferimento agganciabili. <b>Nodi</b>: inserisce nodi sulla linea (poi trascinali per piegarla o spezzala ai nodi). <b>Spezza</b>: divide la linea in segmenti separati. <b>Segni</b>: brevi pieghe segnate (pinch) nei punti.</p>`;
    }
    const et = extTool(t);
    if (et) {
      h += et.options ? et.options(OD.X) : '';
      if (et.styleChips) h += `<h3 style="margin-top:10px">Stile nuove linee</h3><div class="chips">` + STYLE_CHIPS.map(k => `<button data-style="${k}" class="${st.newStyle === k ? 'on' : ''}">${R.PRESETS[k].label}</button>`).join('') + '</div>';
    }
    if (t === 'select') h += `<p class="hint">${TOOL_HINTS.select}</p>`;
    box.innerHTML = h;
    box.style.display = h ? '' : 'none';
  }

  $('#tool-options').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const et = extTool(st.tool);
    if (et && et.onClick) { const r = et.onClick(OD.X, b); if (r) { renderToolOptions(); renderOverlay(); return; } if (r === false) return; }
    if (b.dataset.style) { st.newStyle = b.dataset.style; renderToolOptions(); }
    else if (b.dataset.fill) { st.fillMode = b.dataset.fill; renderToolOptions(); }
    else if (b.dataset.mode) { st.divide.mode = b.dataset.mode; renderToolOptions(); }
    else if (b.dataset.n) { st.divide.n = Number(b.dataset.n); renderToolOptions(); }
    else if (b.dataset.ratio) { st.divide.ratio = b.dataset.ratio; renderToolOptions(); }
    else if (b.dataset.action) { st.divide.action = b.dataset.action; renderToolOptions(); }
    else if (b.dataset.ext) { st.bis.extend = b.dataset.ext; renderToolOptions(); }
    else if (b.dataset.bis) { st.bis.mode = b.dataset.bis; st.drawing = null; renderToolOptions(); renderOverlay(); }
  });
  $('#tool-options').addEventListener('input', (e) => {
    const el = e.target;
    const et = extTool(st.tool);
    if (et && et.onInput) et.onInput(OD.X, el);
    if (el.id === 'opt-fill-color') { st.fillColor = el.value; st.fillMode = 'color'; $$('#fill-seg button').forEach(b => b.classList.toggle('on', b.dataset.fill === 'color')); }
    if (el.id === 'opt-close') st.closePoly = el.checked;
    if (el.id === 'opt-text-size') st.textSize = parseFloat(el.value) || 5;
    if (el.id === 'div-n') st.divide.n = parseInt(el.value, 10) || 2;
    if (el.id === 'div-ratio') st.divide.ratio = el.value;
    if (el.id === 'div-dist') st.divide.dist = el.value;
    if (el.id === 'bis-len') st.bis.len = parseFloat(el.value) || 60;
  });

  function bindSettings() {
    const step = $('#angle-step'), custom = $('#angle-custom');
    step.value = settings.angleStep; custom.value = settings.angleCustom;
    const renderChips = () => {
      $('#angle-presets').innerHTML = ANGLE_PRESETS.map(a => `<button data-a="${a}" class="${Number(settings.angleStep) === a ? 'on' : ''}">${a}°</button>`).join('');
    };
    renderChips();
    step.addEventListener('input', () => { const v = parseFloat(step.value); if (isFinite(v) && v >= 0) { settings.angleStep = v; angleCache = null; saveSettings(); renderChips(); } });
    custom.addEventListener('input', () => { settings.angleCustom = custom.value; angleCache = null; saveSettings(); });
    $('#angle-presets').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      settings.angleStep = Number(b.dataset.a); step.value = settings.angleStep; angleCache = null; saveSettings(); renderChips();
    });
    const checks = { 'snap-points': 'snapPoints', 'snap-int': 'snapInt', 'snap-mid': 'snapMid', 'snap-on': 'snapOn', 'snap-grid': 'snapGrid', 'show-grid': 'showGrid' };
    for (const [id, key] of Object.entries(checks)) {
      const el = $('#' + id); el.checked = !!settings[key];
      el.addEventListener('change', () => { settings[key] = el.checked; saveSettings(); renderCanvas(); });
    }
    const gs = $('#grid-size'); gs.value = settings.gridSize;
    gs.addEventListener('input', () => { const v = parseFloat(gs.value); if (v > 0) { settings.gridSize = v; saveSettings(); renderCanvas(); } });
  }

  // ------------------------------------------------------------------
  // Pannello proprietà
  // ------------------------------------------------------------------
  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
  const numIn = (k, v, step, extra) => `<input type="number" data-k="${k}" value="${v === '' ? '' : fmt(v, 3)}" step="${step || 0.1}" ${extra || ''}>`;
  const row = (label, inner) => `<label class="row">${label}${inner}</label>`;

  // ---- cambio rapido del tipo di linea e del simbolo (pulsanti con anteprima)
  function presetChips(cur, compact) {
    return Object.entries(R.PRESETS).map(([k, p]) => {
      const pv = R.shapeSVG({ type: 'line', p1: { x: 3, y: 4 }, p2: { x: 37, y: 4 }, style: Object.assign(R.makeStyle(k), { arrowSize: 2.6 }) }, { dashScale: 1 });
      return `<button class="preset-chip${k === cur ? ' on' : ''}" data-preset="${k}" title="${esc(p.label)}"><svg viewBox="0 0 40 8">${pv}</svg><span>${esc(compact ? p.label.replace(/^Piega (a )?/, '').replace(/ \(grigia\)$/, '') : p.label)}</span></button>`;
    }).join('');
  }
  // simboli della stessa categoria di quelli selezionati
  function symbolChips(syms) {
    const cats = new Set(syms.map(s => (SYM.get(s.symbol) || {}).cat));
    const cur = syms.every(s => s.symbol === syms[0].symbol) ? syms[0].symbol : '';
    return SYM.list.filter(d => cats.has(d.cat)).map(d =>
      `<button class="sym-chip${d.id === cur ? ' on' : ''}" data-swap-sym="${d.id}" title="${esc(d.name)}">${SYM.preview(d.id, 30)}<span>${esc(d.name)}</span></button>`).join('');
  }
  function applyPreset(k) {
    const list = selectedShapes().filter(s => s.style);
    if (!list.length || !R.PRESETS[k]) return;
    pushHistory();
    for (const s of list) applyShapeProp(s, '_preset', k);
    invalidate(); renderCanvas(); renderProps(); scheduleThumbs(); markDirty();
  }
  function swapSymbol(id) {
    const def = SYM.get(id);
    const list = selectedShapes().filter(s => s.type === 'symbol');
    if (!def || !list.length) return;
    pushHistory();
    for (const s of list) {
      const np = SYM.defaultParams(id), op = s.params || {};
      for (const k of Object.keys(np)) if (op[k] != null) np[k] = op[k];
      s.symbol = id; s.params = np;
    }
    invalidate(); renderCanvas(); renderProps(); scheduleThumbs(); markDirty();
  }

  // ombreggiatura a linee e contorno delle forme chiuse
  function shadeControls(s) {
    const sh = s.shade;
    let h = `<div class="sub">Ombreggiatura a linee</div><label class="check"><input type="checkbox" data-k="_shade" data-rerender="1" ${sh ? 'checked' : ''}> Ombreggiatura</label>`;
    if (sh) {
      h += row('Angolo (°)', numIn('shade.angle', sh.angle || 0, 7.5));
      h += row('Passo (mm)', numIn('shade.spacing', sh.spacing || 1.5, 0.25, 'min="0.2"'));
      h += row('Spessore (mm)', numIn('shade.width', sh.width || 0.15, 0.05, 'min="0.02"'));
      h += row('Colore', `<input type="color" data-k="shade.color" value="${sh.color || '#000000'}">`);
      h += `<label class="check"><input type="checkbox" data-k="shade.cross" ${sh.cross ? 'checked' : ''}> Incrociato</label>`;
    }
    h += `<label class="check"><input type="checkbox" data-k="_outline" ${s.outline !== false ? 'checked' : ''}> Contorno visibile</label>`;
    return h;
  }

  function styleControls(shapes) {
    const s0 = shapes[0].style || {};
    const same = (k) => shapes.every(s => s.style && s.style[k] === s0[k]) ? s0[k] : '';
    let h = '<div class="sub">Tipo di linea</div>';
    h += `<div class="preset-grid">${presetChips(same('preset'))}</div>`;
    h += '<div class="sub">Dettagli dello stile</div>';
    h += row('Tratto', `<select data-k="style.dash">${opt('', '—', same('dash'))}${Object.entries(R.DASHES).map(([k, d]) => opt(k, d.label, same('dash'))).join('')}</select>`);
    h += row('Spessore (mm)', numIn('style.width', same('width'), 0.05, 'min="0.01"'));
    h += row('Colore', `<input type="color" data-k="style.color" value="${same('color') || '#000000'}">`);
    const openShapes = shapes.filter(s => s.type !== 'polygon' || !s.closed);
    if (openShapes.length === shapes.length) {
      h += row('Freccia inizio', `<select data-k="style.arrowStart">${opt('', '—', same('arrowStart'))}${Object.entries(R.ARROWS).map(([k, l]) => opt(k, l, same('arrowStart'))).join('')}</select>`);
      h += row('Freccia fine', `<select data-k="style.arrowEnd">${opt('', '—', same('arrowEnd'))}${Object.entries(R.ARROWS).map(([k, l]) => opt(k, l, same('arrowEnd'))).join('')}</select>`);
      h += row('Dim. punta (mm)', numIn('style.arrowSize', same('arrowSize'), 0.25, 'min="0.5"'));
    }
    return h;
  }
  const xy = (label, k, p) => `<div class="sub">${label}</div><div class="xy"><span>x</span>${numIn(k + '.x', p.x, 0.5)}<span>y</span>${numIn(k + '.y', p.y, 0.5)}</div>`;

  let propsEvt = false;
  function renderProps() {
    if (!propsEvt) { propsEvt = true; queueMicrotask(() => { propsEvt = false; document.dispatchEvent(new CustomEvent('od:selection', { detail: { shapes: selectedShapes() } })); }); }
    const box = $('#props');
    const sel = selectedShapes();
    if (!sel.length) {
      $('#props-title').textContent = 'Pagina e documento';
      box.innerHTML = docProps();
      return;
    }
    const TYPE_NAMES = { line: 'Linea', arc: 'Arco', bezier: 'Curva di Bézier', polygon: 'Poligono', text: 'Testo', symbol: 'Simbolo', point: 'Punto', dim: 'Quota', frame: 'Riquadro del passo', image: 'Immagine', detail: 'Dettaglio' };
    $('#props-title').textContent = sel.length === 1 ? (sel[0].type === 'symbol' ? 'Simbolo: ' + ((SYM.get(sel[0].symbol) || {}).name || '') : (sel[0].type === 'polygon' && !sel[0].closed ? 'Linea con nodi' : TYPE_NAMES[sel[0].type])) : `${sel.length} oggetti selezionati`;
    let h = `<div class="btn-row">
      <button data-cmd="duplicate" title="Ctrl+D">Duplica</button>
      <button data-cmd="delete" class="danger" title="Canc">Elimina</button></div>
      <div class="btn-row">
      <button data-cmd="toFront" title="Porta in primo piano">⤒ Primo piano</button>
      <button data-cmd="toBack" title="Porta sullo sfondo">⤓ Sfondo</button></div>
      <div class="btn-row">
      <button data-cmd="mirrorH" title="Specchia orizzontalmente">⇋ Specchia</button>
      <button data-cmd="mirrorV" title="Specchia verticalmente">⇅ Specchia</button>
      <button data-cmd="rotL" title="Ruota in senso antiorario del passo angolare">⟲ ${settings.angleStep}°</button>
      <button data-cmd="rotR" title="Ruota in senso orario del passo angolare">⟳ ${settings.angleStep}°</button></div>`;
    h += '<!--NODE-->';
    const withStyle = sel.filter(s => s.style);
    if (withStyle.length === sel.length) h += styleControls(sel);
    if (withStyle.length) h += `<div class="btn-row"><button data-cmd="invertVM" title="Scambia valle e monte (M)">⇄ Valle ↔ Monte</button></div>`;
    h += `<div class="sub">Ridimensiona</div><div class="btn-row scale-row"><button data-scale="0.5">50%</button><button data-scale="0.9">−10%</button><button data-scale="1.1">+10%</button><button data-scale="2">200%</button><input type="number" id="scale-pct" value="100" min="1" step="5" title="Percentuale"><button data-scale="custom" title="Applica la percentuale">%</button></div>`;
    if (sel.some(s => s.type === 'circle') && sel.length > 1) h += `<div class="btn-row"><button data-cmd="clipCircle" title="Taglia gli oggetti selezionati lungo il cerchio e tiene solo la parte interna">◯ Ritaglia dentro il cerchio</button></div>`;
    if (sel.some(s => s.type === 'polygon' && s.closed && s.fill && s.fill !== 'none')) h += `<div class="btn-row"><button data-cmd="invertSide" title="Scambia lato bianco e lato colorato">◐ Bianco ↔ Colorato</button></div>`;
    if (sel.length === 1) {
      const s = sel[0];
      if (s.type === 'line') {
        h += xy('Inizio', 'p1', s.p1) + xy('Fine', 'p2', s.p2);
        h += row('Lunghezza (mm)', numIn('_length', G.dist(s.p1, s.p2), 0.5, 'min="0"'));
        h += row('Angolo (°)', numIn('_angle', G.dispAngle(s.p1, s.p2), 0.5));
        h += `<div class="btn-row"><button data-cmd="addMidNode" title="Aggiunge un nodo a metà della linea">+ Nodo al centro</button><button data-cmd="reverse">Inverti verso</button></div>`;
      } else if (s.type === 'arc') {
        h += xy('Inizio', 'p1', s.p1) + xy('Fine', 'p2', s.p2);
        const g = G.arcGeom(s.p1, s.p2, s.bulge);
        h += row('Ampiezza (°)', numIn('_span', g ? G.deg(g.span) : 0, 1));
        h += row('Raggio (mm)', `<input type="number" value="${g ? fmt(g.r, 3) : ''}" disabled>`);
        h += `<div class="btn-row"><button data-cmd="flipArc">Inverti curvatura</button><button data-cmd="reverse">Inverti verso</button></div>`;
      } else if (s.type === 'bezier') {
        h += xy('Inizio', 'p1', s.p1) + xy('Controllo 1', 'c1', s.c1) + xy('Controllo 2', 'c2', s.c2) + xy('Fine', 'p2', s.p2);
        h += `<div class="btn-row"><button data-cmd="reverse">Inverti verso</button></div>`;
      } else if (s.type === 'circle') {
        const fm = !s.fill || s.fill === 'none' ? 'none' : s.fill === 'hatch' ? 'hatch' : s.fill.toLowerCase() === '#ffffff' ? 'white' : 'color';
        h += xy('Centro', 'c', s.c);
        h += row('Raggio (mm)', numIn('r', s.r, 0.5, 'min="0.1"'));
        h += row('Diametro (mm)', numIn('_diam', 2 * s.r, 0.5, 'min="0.2"'));
        h += row('Riempimento', `<select data-k="_fill" data-rerender="1">${opt('none', 'Nessuno', fm)}${opt('white', 'Bianco', fm)}${opt('color', 'Colore', fm)}${opt('hatch', 'Retinato (lato colorato)', fm)}</select>`);
        if (fm === 'color') h += row('Colore', `<input type="color" data-k="fill" value="${s.fill}">`);
        h += shadeControls(s);
        h += `<div class="btn-row"><button data-cmd="clipCircle" title="Taglia lungo il cerchio tutto ciò che lo attraversa e tiene solo la parte interna">◯ Ritaglia dentro il cerchio</button></div>`;
        h += `<p class="hint">Ritaglia: con solo il cerchio selezionato agisce su tutto il riquadro del passo che lo contiene (o sulla pagina) e toglie ciò che sta fuori; con altri oggetti selezionati, solo su quelli. Si annulla con Ctrl+Z.</p>`;
      } else if (s.type === 'polygon') {
        const fm = !s.fill || s.fill === 'none' ? 'none' : s.fill.toLowerCase() === '#ffffff' ? 'white' : 'color';
        h += `<div class="sub">${s.closed ? 'Carta' : 'Nodi'}</div>`;
        h += `<label class="check"><input type="checkbox" data-k="closed" data-rerender="1" ${s.closed ? 'checked' : ''}> Forma chiusa</label>`;
        if (s.closed) {
          const fm2 = s.fill === 'hatch' ? 'hatch' : fm;
          h += row('Riempimento', `<select data-k="_fill" data-rerender="1">${opt('none', 'Nessuno', fm2)}${opt('white', 'Bianco', fm2)}${opt('color', 'Colore', fm2)}${opt('hatch', 'Retinato (lato colorato)', fm2)}</select>`);
          if (fm === 'color') h += row('Colore', `<input type="color" data-k="fill" value="${s.fill}">`);
          h += shadeControls(s);
        }
        if (s.closed && s.points.length === 4) {
          const gr = s.grid || {};
          h += `<div class="sub">Griglia di piega (guida agganciabile)</div>`;
          h += row('Divisioni n×n', `<select data-k="_gridN">${[0, 2, 3, 4, 5, 6, 7, 8, 10, 12, 16, 24, 32].map(n => opt(String(n), n ? n + '×' + n : 'Nessuna', String(gr.n || 0))).join('')}</select>`);
          h += `<label class="check"><input type="checkbox" data-k="_gridDiag" ${gr.diag ? 'checked' : ''}> Diagonali delle celle (box pleating)</label>`;
          h += `<label class="check"><input type="checkbox" data-k="_gridRays" ${gr.rays ? 'checked' : ''}> Raggi a 22,5° da angoli e punti medi</label>`;
        }
        let tot = 0; const pl = G.shapePolyline(s); for (let i = 0; i < pl.length - 1; i++) tot += G.dist(pl[i], pl[i + 1]);
        h += `<p class="hint">${s.points.length} nodi · lunghezza ${fmt(tot, 2)} mm. Trascina un nodo per piegare la linea; clic su un nodo per selezionarlo. Doppio clic sulla linea = nuovo nodo.</p>`;
        const nd = getNode();
        if (nd && nd.s === s) {
          const mainH = h; h = '';
          h += `<div class="sub">Nodo ${nd.i + 1} di ${s.points.length}</div>`;
          h += `<div class="xy"><span>x</span>${numIn('_node.x', s.points[nd.i].x, 0.5)}<span>y</span>${numIn('_node.y', s.points[nd.i].y, 0.5)}</div>`;
          if (nodeCanBend(nd) || (s.closed)) {
            const turn = nodeTurn(s, nd.i);
            h += row('Angolo al nodo (°)', numIn('_nodeAngle', Math.min(turn, 360 - turn), 0.5, `min="0" max="180"${nodeCanBend(nd) ? '' : ' disabled'}`));
          }
          if (nodeCanBend(nd)) h += `<div class="btn-row"><button data-cmd="bendL" title="Ruota in senso antiorario il tratto dopo il nodo">⟲ Piega ${settings.angleStep}°</button><button data-cmd="bendR" title="Ruota in senso orario il tratto dopo il nodo">⟳ Piega ${settings.angleStep}°</button></div>`;
          h += `<div class="btn-row"><button data-cmd="splitAtNode">✂ Spezza qui</button><button data-cmd="delNode" class="danger" title="Canc">Elimina nodo</button></div>`;
          h = mainH.replace('<!--NODE-->', h);
        }
        h += `<div class="btn-row">${s.points.length > 2 || s.closed ? '<button data-cmd="splitAllNodes">✂ Spezza a tutti i nodi</button>' : ''}<button data-cmd="reverse">Inverti verso</button></div>`;
      } else if (s.type === 'text') {
        h += `<label class="row col">Testo<textarea data-k="text" rows="3">${esc(s.text)}</textarea></label>`;
        h += row('Dimensione (mm)', numIn('size', s.size || 5, 0.5, 'min="0.5"'));
        h += row('Colore', `<input type="color" data-k="color" value="${s.color || '#000000'}">`);
        h += `<label class="check"><input type="checkbox" data-k="bold" ${s.bold ? 'checked' : ''}> Grassetto</label>`;
        h += row('Allineamento', `<select data-k="anchor">${opt('start', 'Sinistra', s.anchor)}${opt('middle', 'Centro', s.anchor)}${opt('end', 'Destra', s.anchor)}</select>`);
        h += xy('Posizione', '_pos', { x: s.x, y: s.y });
      } else if (s.type === 'symbol') {
        const def = SYM.get(s.symbol) || {};
        h += `<div class="sub">Cambia simbolo</div><div class="sym-swap">${symbolChips([s])}</div>`;
        h += '<div class="sub">Simbolo</div>';
        h += row('Rotazione (°)', numIn('rotation', s.rotation || 0, settings.angleStep || 1));
        h += row('Scala', numIn('scale', s.scale || 1, 0.05, 'min="0.05"'));
        h += `<label class="check"><input type="checkbox" data-k="flipX" ${s.flipX ? 'checked' : ''}> Specchiato</label>`;
        h += row('Colore', `<input type="color" data-k="color" value="${s.color || '#000000'}">`);
        h += row('Spessore (mm)', numIn('width', s.width || 0.35, 0.05, 'min="0.01"'));
        for (const p of def.params || []) {
          const v = (s.params || {})[p.key];
          if (p.type === 'text') h += row(p.label, `<input type="text" data-k="params.${p.key}" value="${esc(v == null ? p.default : v)}">`);
          else h += row(p.label, numIn('params.' + p.key, v == null ? p.default : v, 1, `min="${p.min}" max="${p.max}"`));
        }
        h += xy('Posizione', '_pos', { x: s.x, y: s.y });
      } else if (s.type === 'dim') {
        const col = s.color || '#333333';
        h += `<div class="sub">${s.kind === 'ang' ? 'Quota angolare' : 'Quota lineare'}</div>`;
        h += row('Testo (vuoto = misura)', `<input type="text" data-k="text" value="${esc(s.text || '')}">`);
        if (s.kind !== 'ang') h += row('Distanza dalla linea', numIn('off', s.off == null ? 8 : s.off, 1));
        else h += row('Raggio arco (mm)', numIn('r', s.r || 10, 1, 'min="1"'));
        h += row('Dimensione testo', numIn('size', s.size || 3, 0.5, 'min="1"'));
        h += row('Colore', `<input type="color" data-k="color" value="${col}">`);
        h += row('Spessore (mm)', numIn('width', s.width || 0.2, 0.05, 'min="0.01"'));
        h += `<p class="hint">${s.kind === 'ang' ? 'Angolo' : 'Misura'}: ${s.kind === 'ang' ? fmt(G.deg(Math.acos(Math.max(-1, Math.min(1, G.dot(G.norm(G.sub(s.a, s.v)), G.norm(G.sub(s.b, s.v))))))), 3) + '°' : esc(EXT.measureLabel ? EXT.measureLabel(G.dist(s.p1, s.p2)) : fmt(G.dist(s.p1, s.p2), 3) + ' mm')}. Le unità (mm o frazioni del lato) si scelgono nelle proprietà del documento.</p>`;
      } else if (s.type === 'frame') {
        const num = R.frameNumbers(st.doc)[s.id];
        h += `<div class="sub">Passo ${num != null ? num : '(non numerato)'}</div>`;
        h += row('Didascalia', `<input type="text" data-k="label" value="${esc(s.label || '')}">`);
        h += `<label class="check"><input type="checkbox" data-k="numbered" data-rerender="1" ${s.numbered !== false ? 'checked' : ''}> Numerato</label>`;
        h += `<label class="check"><input type="checkbox" data-k="border" ${s.border !== false ? 'checked' : ''}> Bordo visibile</label>`;
        h += `<label class="check"><input type="checkbox" data-k="clip" ${s.clip !== false ? 'checked' : ''}> Ritaglia il contenuto al riquadro</label>`;
        h += row('Dimensione numero', numIn('numSize', s.numSize || 6, 0.5, 'min="1"'));
        h += row('Raggio angoli', numIn('radius', s.radius || 0, 0.5, 'min="0"'));
        h += row('Spessore (mm)', numIn('width', s.width || 0.3, 0.05, 'min="0.01"'));
        h += xy('Posizione', 'p', s.p);
        h += `<div class="xy"><span>L</span>${numIn('w', s.w, 1, 'min="1"')}<span>A</span>${numIn('h', s.h, 1, 'min="1"')}</div>`;
        h += `<div class="btn-row"><button data-cmd="copyToNextFrame" title="Copia il contenuto nel riquadro con il numero successivo">Copia nel passo successivo →</button></div>`;
        h += `<p class="hint">La numerazione è automatica. Numero iniziale: proprietà del documento.</p>`;
      } else if (s.type === 'image') {
        h += row('Opacità', numIn('opacity', s.opacity == null ? 1 : s.opacity, 0.1, 'min="0.05" max="1"'));
        h += xy('Posizione', 'p', s.p);
        h += `<div class="xy"><span>L</span>${numIn('w', s.w, 1, 'min="1"')}<span>A</span>${numIn('h', s.h, 1, 'min="1"')}</div>`;
        h += `<p class="hint">Trascina gli angoli per ridimensionare (Ctrl = proporzioni libere). Usa "Sfondo" per metterla dietro al disegno.</p>`;
      } else if (s.type === 'detail') {
        h += row('Ingrandimento ×', numIn('_zoom', s.tr / s.sr, 0.25, 'min="1"'));
        h += row('Raggio zona (mm)', numIn('sr', s.sr, 0.5, 'min="0.5"'));
        h += row('Colore', `<input type="color" data-k="color" value="${s.color || '#000000'}">`);
        h += row('Spessore (mm)', numIn('width', s.width || 0.35, 0.05, 'min="0.01"'));
        h += xy('Zona', 's', s.s) + xy('Ingrandimento', 't', s.t);
      } else if (s.type === 'point') {
        h += xy('Posizione', '_pos', { x: s.x, y: s.y });
        h += `<p class="hint">I punti di riferimento sono visibili in rosso nell'editor; nell'SVG vengono esportati solo se attivato nelle impostazioni del documento.</p>`;
      }
    }
    box.innerHTML = h;
  }

  function docProps() {
    const d = st.doc, L = d.settings.layout;
    const sizes = Object.keys(PAGE_SIZES).map(k => opt(k, `${k} (${PAGE_SIZES[k][0]}×${PAGE_SIZES[k][1]} mm)`, d.page.size)).join('') + opt('Custom', 'Personalizzata', d.page.size);
    return `
      <label class="row col">Titolo del diagramma <input type="text" data-k="doc.title" value="${esc(d.title || '')}"></label>
      <label class="row col">Nome pagina corrente <input type="text" data-k="doc.pageName" value="${esc(page().name || '')}"></label>
      <div class="sub">Formato pagina (tutte le pagine)</div>
      ${row('Formato', `<select data-k="doc.size">${sizes}</select>`)}
      ${row('Orientamento', `<select data-k="doc.orientation">${opt('portrait', 'Verticale', d.page.orientation)}${opt('landscape', 'Orizzontale', d.page.orientation)}</select>`)}
      <div class="xy"><span>L</span>${numIn('doc.width', d.page.width, 1, 'min="10"')}<span>A</span>${numIn('doc.height', d.page.height, 1, 'min="10"')}</div>
      <div class="sub">Griglia dei passi (guida, non esportata)</div>
      <label class="check"><input type="checkbox" data-k="doc.layout.show" ${L.show ? 'checked' : ''}> Mostra riquadri dei passi</label>
      <div class="xy"><span>col</span>${numIn('doc.layout.cols', L.cols, 1, 'min="1" max="12"')}<span>righe</span>${numIn('doc.layout.rows', L.rows, 1, 'min="1" max="12"')}</div>
      ${row('Margine (mm)', numIn('doc.layout.margin', L.margin, 1, 'min="0"'))}
      <div class="sub">Esportazione</div>
      <label class="check"><input type="checkbox" data-k="doc.exportPoints" ${d.settings.exportPoints ? 'checked' : ''}> Esporta i punti di riferimento</label>
      <label class="check"><input type="checkbox" data-k="doc.exportBackground" ${d.settings.exportBackground !== false ? 'checked' : ''}> Sfondo bianco nella pagina</label>
      ${row('Scala tratteggi', numIn('doc.dashScale', d.settings.dashScale || 1, 0.1, 'min="0.1"'))}
      <div class="sub">Misure e passi</div>
      ${row('Unità delle quote', `<select data-k="doc.unit">${opt('mm', 'Millimetri', d.settings.unit || 'mm')}${opt('side', 'Frazioni del lato (lato = 1)', d.settings.unit || 'mm')}</select>`)}
      ${row('Lato carta (mm, 0 = auto)', numIn('doc.refSide', d.settings.refSide || 0, 1, 'min="0"'))}
      <p class="hint">Con 0 il lato di riferimento è il primo lato del primo quadrato/quadrilatero della pagina${R.refSide(d, page()) ? ` (ora ${fmt(R.refSide(d, page()), 2)} mm)` : ''}.</p>
      ${row('Primo numero dei passi', numIn('doc.stepStart', d.settings.stepStart || 1, 1, 'min="0"'))}
      ${row('Colore lato colorato', `<input type="color" data-k="doc.colorSide" value="${d.settings.colorSide || '#9cc3e6'}">`)}
      <div class="btn-row"><button data-cmd="framesFromLayout" title="Crea un riquadro numerato per ogni cella della griglia dei passi">Riquadri dalla griglia</button></div>
      <div class="sub">Crease pattern</div>
      <div class="btn-row"><button data-cmd="cpCheck" class="${st.cpCheck ? 'on' : ''}" title="Verifica Maekawa e Kawasaki ai vertici interni">${st.cpCheck ? '✓ Verifica attiva' : 'Verifica piegabilità'}</button></div>
      <p class="hint">Nessun oggetto selezionato. Seleziona un oggetto per modificarne le proprietà.</p>`;
  }

  let propSession = false;
  function setPath(obj, path, v) {
    const parts = path.split('.');
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
    o[parts[parts.length - 1]] = v;
  }

  function applyProp(el) {
    const k = el.dataset.k;
    if (!k) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.type === 'number') { v = parseFloat(v); if (!isFinite(v)) return; }
    if (!propSession) { pushHistory(); propSession = true; }
    if (k.startsWith('doc.')) { applyDocProp(k.slice(4), v, el); return; }
    for (const s of selectedShapes()) applyShapeProp(s, k, v);
    invalidate(); renderCanvas(); scheduleThumbs(); markDirty();
    if (el.dataset.rerender) renderProps();
  }

  function applyShapeProp(s, k, v) {
    if (k === '_preset') {
      if (!s.style || !v) return;
      const size = s.style.arrowSize;
      s.style = R.makeStyle(v); s.style.arrowSize = size || 3;
      return;
    }
    if (k.startsWith('style.')) {
      if (!s.style || v === '') return;
      setPath(s, k, v); s.style.preset = '';
      return;
    }
    if (k === '_length' && s.type === 'line') { if (v <= 0) return; s.p2 = G.add(s.p1, G.mul(G.dirFromDisp(G.dispAngle(s.p1, s.p2)), v)); return; }
    if (k === '_angle' && s.type === 'line') { const L = G.dist(s.p1, s.p2); s.p2 = G.add(s.p1, G.mul(G.dirFromDisp(v), L)); return; }
    if (k === '_span' && s.type === 'arc') { const sp = Math.max(-359, Math.min(359, v)); s.bulge = G.bulgeForSpan(G.rad(sp)); return; }
    if (k === '_shade') { if (!(s.type === 'circle' || (s.type === 'polygon' && s.closed))) return; if (v) s.shade = s.shade || { angle: 45, spacing: 1.5, width: 0.15, color: '#000000', cross: false }; else delete s.shade; return; }
    if (k === '_outline') { if (v) delete s.outline; else s.outline = false; return; }
    if (k === 'r' && s.type === 'circle') { if (v > 0) s.r = v; return; }
    if (k === '_diam' && s.type === 'circle') { if (v > 0) s.r = v / 2; return; }
    if (k === '_fill' && (s.type === 'polygon' || s.type === 'circle')) { s.fill = v === 'none' ? 'none' : v === 'white' ? '#ffffff' : v === 'hatch' ? 'hatch' : (s.fill && s.fill !== 'none' && s.fill !== 'hatch' && s.fill.toLowerCase() !== '#ffffff' ? s.fill : st.fillColor); return; }
    if (k === '_gridN' || k === '_gridDiag' || k === '_gridRays') {
      if (s.type !== 'polygon') return;
      s.grid = Object.assign({ n: 0, diag: false, rays: false }, s.grid || {});
      if (k === '_gridN') s.grid.n = parseInt(v, 10) || 0; else if (k === '_gridDiag') s.grid.diag = !!v; else s.grid.rays = !!v;
      if (!s.grid.n && !s.grid.rays) delete s.grid;
      return;
    }
    if (k === '_zoom' && s.type === 'detail') { if (v >= 1) s.tr = s.sr * v; return; }
    if (k === 'sr' && s.type === 'detail') { if (v > 0) { const z = s.tr / s.sr; s.sr = v; s.tr = v * z; } return; }
    if (k.startsWith('_node.') || k === '_nodeAngle') {
      const nd = getNode(); if (!nd || nd.s !== s) return;
      if (k === '_node.x') s.points[nd.i].x = v;
      else if (k === '_node.y') s.points[nd.i].y = v;
      else if (nodeCanBend(nd)) {
        const cur = nodeTurn(s, nd.i);
        const target = cur <= 180 ? Math.max(0, Math.min(180, v)) : 360 - Math.max(0, Math.min(180, v));
        rotateAfterNode(s, nd.i, target - cur);
      }
      return;
    }
    if (k.startsWith('_pos.')) { if (k === '_pos.x') s.x = v; else s.y = v; return; }
    if (k.startsWith('params.')) { if (s.type !== 'symbol') return; s.params = s.params || {}; s.params[k.slice(7)] = v; return; }
    setPath(s, k, v);
  }

  function applyDocProp(k, v, el) {
    const d = st.doc;
    let rerender = false;
    switch (k) {
      case 'title': d.title = v; break;
      case 'pageName': page().name = v; break;
      case 'size': {
        d.page.size = v;
        if (PAGE_SIZES[v]) {
          const [a, b] = PAGE_SIZES[v];
          d.page.width = d.page.orientation === 'landscape' ? Math.max(a, b) : Math.min(a, b);
          d.page.height = d.page.orientation === 'landscape' ? Math.min(a, b) : Math.max(a, b);
        }
        rerender = true; break;
      }
      case 'orientation': {
        d.page.orientation = v;
        const a = d.page.width, b = d.page.height;
        d.page.width = v === 'landscape' ? Math.max(a, b) : Math.min(a, b);
        d.page.height = v === 'landscape' ? Math.min(a, b) : Math.max(a, b);
        rerender = true; break;
      }
      case 'width': case 'height': if (v >= 10) { d.page[k] = v; d.page.size = 'Custom'; } break;
      case 'layout.show': case 'layout.cols': case 'layout.rows': case 'layout.margin': setPath(d.settings, k, v); break;
      case 'exportPoints': case 'exportBackground': case 'dashScale': d.settings[k] = v; break;
      case 'unit': case 'colorSide': d.settings[k] = v; break;
      case 'refSide': case 'stepStart': if (v >= 0) d.settings[k] = v; break;
    }
    markDirty();
    renderCanvas(); scheduleThumbs();
    if (rerender) { renderProps(); renderPages(); zoomFit(); }
    else if (k === 'pageName') renderPages();
    void el;
  }

  const propsBox = $('#props');
  propsBox.addEventListener('input', (e) => { if (e.target.matches('textarea, input[type=text], input[type=number], input[type=color]')) applyProp(e.target); });
  propsBox.addEventListener('change', (e) => {
    if (!e.target.matches('textarea, input[type=text], input[type=number], input[type=color]')) applyProp(e.target);
    propSession = false;
    // aggiorna campi derivati (lunghezza, angolo...) dopo il commit
    if (e.target.dataset.k && /^(_|p1|p2|c1|c2)/.test(e.target.dataset.k)) renderProps();
  });
  propsBox.addEventListener('focusout', () => { propSession = false; });
  propsBox.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cmd], button[data-preset], button[data-swap-sym], button[data-scale]'); if (!b) return;
    if (b.dataset.scale) { const k = b.dataset.scale === 'custom' ? (parseFloat(($('#scale-pct') || {}).value) || 100) / 100 : parseFloat(b.dataset.scale); if (k > 0 && k !== 1) scaleSelection(k); return; }
    if (b.dataset.preset) applyPreset(b.dataset.preset);
    else if (b.dataset.swapSym) swapSymbol(b.dataset.swapSym);
    else runCmd(b.dataset.cmd);
  });

  // ------------------------------------------------------------------
  // Tavolozza dei simboli
  // ------------------------------------------------------------------
  function buildPalette() {
    let h = '', cat = '';
    for (const s of SYM.list) {
      if (s.cat !== cat) { cat = s.cat; h += `<div class="palette-cat">${esc(cat)}</div>`; }
      h += `<div class="sym" draggable="true" data-sym="${s.id}" title="${esc(s.name)} — trascina nel diagramma o fai clic">${SYM.preview(s.id, 44)}<span>${esc(s.name)}</span></div>`;
    }
    const pal = $('#palette');
    pal.innerHTML = h;
    pal.addEventListener('dragstart', (e) => {
      const it = e.target.closest('.sym'); if (!it) return;
      e.dataTransfer.setData('application/x-origami-symbol', it.dataset.sym);
      e.dataTransfer.setData('text/plain', it.dataset.sym);
      e.dataTransfer.effectAllowed = 'copy';
    });
    pal.addEventListener('click', (e) => {
      const it = e.target.closest('.sym'); if (!it) return;
      const r = svg.getBoundingClientRect();
      let p = screenToWorld(r.width / 2, r.height / 2);
      const { width: W, height: H } = st.doc.page;
      p = { x: Math.max(10, Math.min(W - 10, p.x)), y: Math.max(10, Math.min(H - 10, p.y)) };
      placeSymbol(it.dataset.sym, p);
    });
    wrap.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].includes('application/x-origami-symbol')) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; wrap.classList.add('dragover');
    });
    wrap.addEventListener('dragleave', (e) => { if (!wrap.contains(e.relatedTarget)) wrap.classList.remove('dragover'); });
    wrap.addEventListener('drop', (e) => {
      wrap.classList.remove('dragover');
      const id = e.dataTransfer.getData('application/x-origami-symbol');
      if (!id || !SYM.get(id)) return;
      e.preventDefault();
      const s = evtScreen(e);
      st.mouse.alt = e.altKey;
      const raw = screenToWorld(s.x, s.y);
      const snap = findSnap(raw, null);
      placeSymbol(id, snap && snap.kind !== 'on' ? snap.p : raw);
    });
  }

  function placeSymbol(symId, p) {
    pushHistory();
    const s = addShape({ type: 'symbol', symbol: symId, x: p.x, y: p.y, rotation: 0, scale: 1, flipX: false, color: '#000000', width: 0.35, fill: '#ffffff', params: SYM.defaultParams(symId) });
    if (st.tool !== 'select') setTool('select');
    st.sel = new Set([s.id]);
    renderAll();
  }

  // ------------------------------------------------------------------
  // Pagine
  // ------------------------------------------------------------------
  function renderPages() {
    const { width: W, height: H } = st.doc.page;
    const tw = 54, th = Math.round(tw * H / W);
    const o = { doc: st.doc, exportMode: true, exportPoints: false, dashScale: st.doc.settings.dashScale };
    $('#pages-list').innerHTML = st.doc.pages.map((p, i) =>
      `<div class="page-thumb ${i === st.pageIdx ? 'on' : ''}" data-page="${i}" title="${esc(p.name)}">
        <svg width="${tw}" height="${th}" viewBox="0 0 ${W} ${H}">${R.pageContent(p, Object.assign({ idPrefix: 'th' + i }, o))}</svg>${i + 1}. ${esc(p.name.length > 12 ? p.name.slice(0, 11) + '…' : p.name)}</div>`).join('');
    $('#pages-list .page-thumb.on') && $('#pages-list .page-thumb.on').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  let thumbTimer = null;
  function scheduleThumbs() { clearTimeout(thumbTimer); thumbTimer = setTimeout(renderPages, 250); }

  $('#pages-list').addEventListener('click', (e) => {
    const t = e.target.closest('.page-thumb'); if (!t) return;
    gotoPage(Number(t.dataset.page));
  });
  function gotoPage(i) {
    if (i < 0 || i >= st.doc.pages.length) return;
    st.pageIdx = i; st.sel.clear(); st.drawing = null; invalidate(); renderAll();
  }
  function addPage(dup) {
    pushHistory();
    const p = dup ? clone(page()) : newPage(st.doc.pages.length + 1);
    if (dup) { p.id = uid(); p.name = page().name + ' (copia)'; p.shapes.forEach(s => { s.id = uid(); }); }
    st.doc.pages.splice(st.pageIdx + 1, 0, p);
    gotoPage(st.pageIdx + 1);
  }
  async function deletePage() {
    if (st.doc.pages.length <= 1) { toast('Il documento deve avere almeno una pagina'); return; }
    if (page().shapes.length && !(await confirmDialog(`Eliminare la pagina "${esc(page().name)}" e il suo contenuto?`, 'Elimina'))) return;
    pushHistory();
    st.doc.pages.splice(st.pageIdx, 1);
    gotoPage(Math.max(0, st.pageIdx - 1));
  }
  function movePage(dir) {
    const i = st.pageIdx, j = i + dir;
    if (j < 0 || j >= st.doc.pages.length) return;
    pushHistory();
    const ps = st.doc.pages;
    [ps[i], ps[j]] = [ps[j], ps[i]];
    gotoPage(j);
  }

  // ------------------------------------------------------------------
  // File: progetto, esportazione SVG
  // ------------------------------------------------------------------
  function download(name, content, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  const PROJECT_FILTERS = [{ name: 'Progetto Origami Diagrammer', extensions: ['origami'] }];
  const SVG_FILTERS = [{ name: 'Immagine SVG', extensions: ['svg'] }];

  async function saveProject(saveAs) {
    const content = JSON.stringify(st.doc, null, 1);
    if (native) {
      try {
        const p = await native.saveFile({ content, filePath: saveAs ? null : st.filePath, defaultPath: baseName() + '.origami', filters: PROJECT_FILTERS });
        if (!p) return;
        st.filePath = p; markDirty(false); toast('Progetto salvato');
      } catch (err) { toast('Errore nel salvataggio: ' + err.message); }
    } else {
      download(baseName() + '.origami', content, 'application/json');
      markDirty(false);
    }
  }

  function loadFromText(text, path) {
    try {
      const d = normalizeDoc(JSON.parse(text));
      st.doc = d; st.pageIdx = 0; st.sel.clear(); st.undo = []; st.redo = []; st.drawing = null;
      st.filePath = path || null;
      invalidate(); markDirty(false); renderAll(); zoomFit();
      toast('Progetto aperto');
    } catch (err) { toast('Impossibile aprire il file: ' + err.message); }
  }

  async function openProject() {
    if (st.dirty && !(await confirmDialog('Ci sono modifiche non salvate. Aprire un altro progetto?', 'Apri'))) return;
    if (native) {
      const r = await native.openFile({ filters: PROJECT_FILTERS.concat([{ name: 'Tutti i file', extensions: ['*'] }]) });
      if (r) loadFromText(r.content, r.path);
    } else {
      const fi = $('#file-input');
      fi.value = '';
      fi.onchange = () => { const f = fi.files[0]; if (!f) return; f.text().then(t => loadFromText(t, null)); };
      fi.click();
    }
  }

  async function newProject() {
    if (st.dirty && !(await confirmDialog('Ci sono modifiche non salvate. Creare un nuovo progetto?', 'Nuovo'))) return;
    st.doc = newDoc(); st.pageIdx = 0; st.sel.clear(); st.undo = []; st.redo = []; st.filePath = null; st.drawing = null;
    invalidate(); markDirty(false); renderAll(); zoomFit();
  }

  async function saveSvg(name, content) {
    if (native) {
      try {
        const p = await native.saveFile({ content, defaultPath: name, filters: SVG_FILTERS });
        if (p) toast('SVG esportato: ' + p.split(/[\\/]/).pop());
      } catch (err) { toast('Errore: ' + err.message); }
    } else download(name, content, 'image/svg+xml');
  }
  const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, '_').trim();

  function exportPdfDialog() {
    const n = st.doc.pages.length;
    openModal(`
      <h2>Esporta in PDF</h2>
      <label class="opt"><input type="radio" name="pdf" value="all" checked><div><b>Tutte le pagine (${n})</b>
        <small>Un unico PDF con una pagina per ogni pagina del diagramma, formato ${st.doc.page.width}×${st.doc.page.height} mm.</small></div></label>
      <label class="opt"><input type="radio" name="pdf" value="current"><div><b>Solo la pagina corrente</b>
        <small>${esc(page().name || '')}</small></div></label>
      <p class="hint">Il PDF è vettoriale: linee nitide a qualsiasi ingrandimento e testo selezionabile. Le guide e i punti di riferimento seguono le impostazioni di esportazione del documento.</p>
      <div class="actions"><button data-modal="cancel">Annulla</button><button class="accent" data-modal="ok">Esporta PDF</button></div>`,
      async (ok) => {
        if (!ok) return;
        const all = ($('#modal input[name=pdf]:checked') || {}).value !== 'current';
        closeModal();
        const pages = all ? st.doc.pages : [page()];
        const html = R.pdfHtml(st.doc, pages);
        const name = all ? `${baseName()}.pdf` : `${baseName()}-${safeName(page().name) || 'pagina-' + (st.pageIdx + 1)}.pdf`;
        if (native && native.exportPdf) {
          try {
            toast('Creazione del PDF…');
            const p = await native.exportPdf({ html, defaultPath: name });
            if (p) toast('PDF esportato: ' + p.split(/[\\/]/).pop());
          } catch (err) { toast('Errore nella creazione del PDF: ' + err.message); }
        } else {
          // Versione browser: stampa tramite un iframe nascosto (scegliere "Salva come PDF")
          const fr = document.createElement('iframe');
          fr.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-10px;top:-10px';
          document.body.appendChild(fr);
          fr.srcdoc = html;
          fr.onload = () => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 2000); };
        }
      });
  }

  function exportPage() {
    const p = page();
    saveSvg(`${baseName()}-${safeName(p.name) || 'pagina-' + (st.pageIdx + 1)}.svg`, R.exportPage(st.doc, p));
  }

  function exportMultiDialog() {
    openModal(`
      <h2>Esporta tutte le pagine (${st.doc.pages.length})</h2>
      <label class="opt"><input type="radio" name="exp" value="inkscape" checked><div><b>Un unico SVG multipagina</b>
        <small>Pagine vere leggibili da Inkscape 1.2+ (una pagina per livello). Altri programmi mostrano la prima pagina.</small></div></label>
      <label class="opt"><input type="radio" name="exp" value="stack"><div><b>Un unico SVG con le pagine impilate</b>
        <small>Tutte le pagine una sotto l'altra in un solo foglio: compatibile con qualsiasi programma e browser.</small></div></label>
      <label class="opt"><input type="radio" name="exp" value="files"><div><b>Un file SVG per ogni pagina</b>
        <small>Scegli una cartella: verranno creati ${esc(baseName())}-01.svg, -02.svg, …</small></div></label>
      <div class="actions"><button data-modal="cancel">Annulla</button><button class="accent" data-modal="ok">Esporta</button></div>`,
      async (ok) => {
        if (!ok) return;
        const mode = ($('#modal input[name=exp]:checked') || {}).value;
        closeModal();
        if (mode === 'files') {
          const files = st.doc.pages.map((p, i) => ({ name: `${baseName()}-${String(i + 1).padStart(2, '0')}.svg`, content: R.exportPage(st.doc, p) }));
          if (native) {
            try { const dir = await native.saveFilesToFolder({ files }); if (dir) toast(`${files.length} file SVG salvati`); }
            catch (err) { toast('Errore: ' + err.message); }
          } else files.forEach((f, i) => setTimeout(() => download(f.name, f.content, 'image/svg+xml'), i * 300));
        } else {
          saveSvg(`${baseName()}${mode === 'stack' ? '-pagine' : '-multipagina'}.svg`, R.exportMulti(st.doc, mode));
        }
      });
  }

  // ------------------------------------------------------------------
  // Finestre modali, messaggi, guida
  // ------------------------------------------------------------------
  let modalCb = null;
  function openModal(html, cb) {
    $('#modal-content').innerHTML = html;
    $('#modal').classList.remove('hidden');
    modalCb = cb || null;
    const okb = $('#modal [data-modal=ok]'); if (okb) okb.focus();
  }
  function closeModal(result) {
    if ($('#modal').classList.contains('hidden')) return;
    $('#modal').classList.add('hidden');
    const cb = modalCb; modalCb = null;
    if (cb && result !== undefined) cb(result);
  }
  $('#modal').addEventListener('click', (e) => {
    const b = e.target.closest('[data-modal]');
    if (b) {
      const ok = b.dataset.modal === 'ok';
      const cb = modalCb;
      if (ok && cb) { modalCb = null; cb(true); if (!$('#modal').classList.contains('hidden') && !modalCb) $('#modal').classList.add('hidden'); }
      else closeModal(false);
    } else if (e.target.id === 'modal') closeModal(false);
  });
  function confirmDialog(msg, okLabel) {
    return new Promise((resolve) => {
      openModal(`<h2>Conferma</h2><p>${msg}</p><div class="actions"><button data-modal="cancel">Annulla</button><button class="accent" data-modal="ok">${esc(okLabel || 'OK')}</button></div>`,
        (ok) => { $('#modal').classList.add('hidden'); resolve(!!ok); });
    });
  }
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  // ------------------------------------------------------------------
  // Aiuto: menu, guida rapida e guide illustrate (src/guide, create da docs/copia-guide.js)
  // ------------------------------------------------------------------
  const GUIDES = {
    assiomi: { title: 'Gli assiomi di Huzita–Hatori', desc: 'Che cosa sono e come usarli con lo strumento Costruisci' },
    basi: { title: 'Le basi di partenza', desc: 'Libro, aquilone, bomba d\'acqua, preliminare, pesce, uccello…: schemi, passi e come disegnarle' }
  };
  let guideKey = null;
  function showHelp() {
    openModal(`<h2>Aiuto</h2><div class="help-menu">
        <button data-help="quick"><b>Guida rapida</b><small>Tasti, gesti e comandi principali</small></button>
        ${Object.entries(GUIDES).map(([k, g]) => `<button data-help="${k}"><b>${esc(g.title)}</b><small>${esc(g.desc)}</small></button>`).join('')}
      </div>
      <div class="actions"><button data-modal="cancel">Chiudi</button></div>`);
  }
  $('#modal').addEventListener('click', (e) => {
    if (e.target.closest('[data-help-back]')) { showHelp(); return; }
    const b = e.target.closest('[data-help]');
    if (!b) return;
    const k = b.dataset.help;
    if (k === 'quick') showQuickHelp(); else { closeModal(false); openGuide(k); }
  });
  function openGuide(k) {
    const g = GUIDES[k];
    if (!g) return;
    guideKey = k;
    $('#guide-title').textContent = g.title;
    $('#guide-frame').src = `guide/${k}/index.html`;
    $('#guide').classList.remove('hidden');
  }
  function closeGuide() {
    if ($('#guide').classList.contains('hidden')) return false;
    $('#guide').classList.add('hidden');
    $('#guide-frame').src = 'about:blank';
    guideKey = null;
    return true;
  }
  const guideOpen = () => !$('#guide').classList.contains('hidden');
  // Esc dentro la guida (l'iframe riceve i tasti quando ha il fuoco)
  $('#guide-frame').addEventListener('load', () => {
    try { $('#guide-frame').contentWindow.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeGuide(); }); } catch (err) { /* ignora */ }
  });
  $('#guide-close').addEventListener('click', closeGuide);
  function loadGuideProject(k) {
    const have = () => window.OD_GUIDE_PROJECTS && window.OD_GUIDE_PROJECTS[k];
    if (have()) return Promise.resolve(have());
    return new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = `guide/${k}/progetto.js`;
      sc.onload = () => (have() ? resolve(have()) : reject(new Error('progetto mancante')));
      sc.onerror = () => reject(new Error('file non trovato'));
      document.head.appendChild(sc);
    });
  }
  $('#guide-open').addEventListener('click', async () => {
    const k = guideKey;
    if (!k) return;
    if (st.dirty && !(await confirmDialog('Ci sono modifiche non salvate. Aprire le figure della guida al loro posto?', 'Apri'))) return;
    try {
      const text = await loadGuideProject(k);
      closeGuide();
      loadFromText(text, null);
    } catch (err) { toast('Impossibile aprire le figure: ' + err.message); }
  });

  function showQuickHelp() {
    const touchRows = document.documentElement.classList.contains('mobile') ? [
      ['Due dita', 'Sposta la vista e ingrandisci (pizzica)'],
      ['∠ (pulsante)', 'Blocco angolo: equivale a tenere premuto Ctrl'],
      ['⊕ (pulsante)', 'Selezione multipla: equivale a Maiusc'],
      ['⌀ (pulsante)', 'Disattiva l\'aggancio: equivale ad Alt'],
      ['✓ / ✕ / cestino', 'Termina (Invio) / annulla (Esc) / elimina (Canc)'],
      ['Opzioni / Simboli', 'Aprono i pannelli laterali: opzioni dello strumento, aggancio, simboli e proprietà'],
      ['Pressione prolungata', 'Menu: copia, taglia, incolla nel punto indicato, duplica, elimina'],
      ['Tasto Indietro', 'Chiude pannelli e finestre; dalla schermata principale esce dall\'app']
    ] : [];
    const rows = touchRows.concat([
      ['V L C B R P N D I K T', 'Strumenti: seleziona, linea, arco, Bézier, rettangolo, poligono, nodo, dividi, bisettrice, punto, testo'],
      ['Q G O X F S Z', 'Misura, costruisci (assiomi), piega di coniglio, taglia/estendi, piega il lembo, riquadro del passo, dettaglio'],
      ['M', 'Inverte valle ↔ monte nella selezione'],
      ['Ctrl+I / Ctrl+G', 'Importa immagine o SVG / esporta PNG'],
      ['Ctrl (tenuto)', 'Blocca l\'angolo ai multipli del passo (e agli angoli aggiuntivi). Sulle curve blocca la tangente; sul rettangolo crea un quadrato; durante lo spostamento vincola la direzione'],
      ['Alt (tenuto)', 'Disattiva l\'aggancio ai punti'],
      ['Maiusc + clic', 'Aggiungi / togli dalla selezione'],
      ['Canc', 'Elimina la selezione'],
      ['Frecce', 'Sposta di 1 mm (Maiusc 5 mm, Alt 0,1 mm)'],
      ['Ctrl+C / X / V / D', 'Copia / taglia / incolla / duplica (si può incollare su un\'altra pagina). Il punto sotto il cursore al momento della copia è il punto base; Ctrl+V lo porta sotto il cursore (con aggancio)'],
      ['Tasto destro', 'Menu: copia o taglia con il punto base nel punto indicato, incolla qui, incolla nella posizione originale (Ctrl+Maiusc+V)'],
      ['Pulsante Incolla', 'L\'anteprima segue il puntatore: clic per posarla nel punto voluto (Ctrl blocca la direzione, Esc annulla)'],
      ['Ctrl+Z / Ctrl+Y', 'Annulla / ripeti'],
      ['Ctrl+S / Ctrl+O / Ctrl+N', 'Salva / apri / nuovo progetto'],
      ['Ctrl+E / Ctrl+Maiusc+E', 'Esporta SVG pagina / multipagina'],
      ['Ctrl+P', 'Esporta in PDF (tutte le pagine o solo quella corrente)'],
      ['Rotellina', 'Zoom (Maiusc = scorrimento orizzontale)'],
      ['Tasto centrale o Spazio + trascina', 'Sposta la vista'],
      ['+ / − / 0', 'Zoom avanti / indietro / adatta pagina'],
      ['N / doppio clic su una linea', 'Aggiunge un nodo: trascinalo per piegare la linea, Canc per eliminarlo, "Spezza qui" per dividerla'],
      ['Invio / tasto destro', 'Termina poligono o Bézier'],
      ['Esc', 'Annulla il disegno in corso / deseleziona']
    ]);
    openModal(`<h2>Guida rapida</h2><table>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>
      <p class="hint">Simboli: trascinali dalla tavolozza a destra. Selezionato un simbolo, usa la maniglia verde per ruotarlo (Ctrl = a passi) e quella quadrata per scalarlo.</p>
      <div class="actions"><button data-help-back>← Aiuto</button><button class="accent" data-modal="cancel">Chiudi</button></div>`);
  }

  // ------------------------------------------------------------------
  // Comandi
  // ------------------------------------------------------------------
  const CMDS = {
    new: newProject, open: openProject, save: () => saveProject(false), saveAs: () => saveProject(true),
    exportPage, exportMulti: exportMultiDialog, exportPdf: exportPdfDialog, undo, redo,
    copy: () => copySelection(), cut: () => cutSelection(), paste: startPaste, pasteInPlace: () => pasteAt(null),
    zoomIn: () => { const r = svg.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); },
    zoomOut: () => { const r = svg.getBoundingClientRect(); zoomAt(0.8, r.width / 2, r.height / 2); },
    zoomFit, help: showHelp,
    addPage: () => addPage(false), dupPage: () => addPage(true), delPage: deletePage,
    pageLeft: () => movePage(-1), pageRight: () => movePage(1),
    duplicate: () => duplicateSelection(), delete: deleteSelection,
    toFront: () => reorder('front'), toBack: () => reorder('back'),
    mirrorH: () => transformSelection('mirrorH'), mirrorV: () => transformSelection('mirrorV'),
    rotL: () => transformSelection('rotate', Number(settings.angleStep) || 90),
    rotR: () => transformSelection('rotate', -(Number(settings.angleStep) || 90)),
    addMidNode, splitAtNode, splitAllNodes, delNode: deleteNode,
    bendL: () => bendAtNode(Number(settings.angleStep) || 90),
    bendR: () => bendAtNode(-(Number(settings.angleStep) || 90)),
    flipArc: () => { pushHistory(); for (const s of selectedShapes()) if (s.type === 'arc') s.bulge = -s.bulge; invalidate(); renderAll(); },
    reverse: () => {
      pushHistory();
      for (const s of selectedShapes()) {
        if (s.type === 'line' || s.type === 'arc') { [s.p1, s.p2] = [s.p2, s.p1]; if (s.type === 'arc') s.bulge = -s.bulge; }
        else if (s.type === 'bezier') { [s.p1, s.p2] = [s.p2, s.p1]; [s.c1, s.c2] = [s.c2, s.c1]; }
        else if (s.type === 'polygon') s.points.reverse();
        if (s.style) [s.style.arrowStart, s.style.arrowEnd] = [s.style.arrowEnd, s.style.arrowStart];
      }
      invalidate(); renderAll();
    }
  };
  Object.assign(CMDS, EXT.cmds, { importDialog: () => EXT.cmds.importDialog(), exportPng: () => EXT.cmds.exportPng() });
  function runCmd(name) { if (CMDS[name]) CMDS[name](); }
  $('#toolbar').addEventListener('click', (e) => { const b = e.target.closest('button[data-cmd]'); if (b) runCmd(b.dataset.cmd); });
  $('#pages-bar').addEventListener('click', (e) => { const b = e.target.closest('button[data-cmd]'); if (b) runCmd(b.dataset.cmd); });

  // ------------------------------------------------------------------
  // Avvio
  // ------------------------------------------------------------------
  // API interna per gli strumenti aggiuntivi (tools-ext.js)
  OD.X = {
    st, settings, G, R, native, page, findShape, selectedShapes, resolvePoint, findSnap, getSnapData, invalidate, pushHistory, addShape, replaceShape,
    renderCanvas, renderOverlay, renderProps, renderAll, renderToolOptions, scheduleThumbs, toast, setMeasure, newShapeStyle, angleCands,
    uid, clone, fmt, esc, divideTargetAt, lineUnder, castRay, bothWays, worldToScreen, screenDist, setTool, markDirty, runCmd, gotoPage,
    openModal, closeModal, baseName, safeName
  };

  buildTools();
  buildPalette();
  bindSettings();
  setTool('select');
  renderAll();
  requestAnimationFrame(zoomFit);
  window.addEventListener('resize', () => renderCanvas());
  if (native) native.onOpenPath(async (p) => {
    if (st.dirty && !(await confirmDialog('Ci sono modifiche non salvate. Aprire il file?', 'Apri'))) return;
    const r = await native.readPath(p); loadFromText(r.content, r.path);
  });
  if (!native) window.addEventListener('beforeunload', (e) => { if (st.dirty) { e.preventDefault(); e.returnValue = ''; } });

  // Interfaccia minima per test automatici e debug
  window.OD.app = { st, settings, setTool, renderAll, exportPage: () => R.exportPage(st.doc, page()), exportMulti: (m) => R.exportMulti(st.doc, m), pdfHtml: (all) => R.pdfHtml(st.doc, all === false ? [page()] : st.doc.pages), loadFromText, zoomFit, runCmd, ext: EXT,
    zoomAt, applyView, refreshMove, showCtxMenu, hideCtxMenu, scaleSelection, scaleShape, applyPreset, swapSymbol, presetChips, symbolChips, closeModal, confirmDialog, toast, showHelp, showQuickHelp, openGuide, closeGuide, guideOpen, isDirty: () => st.dirty, docJson: () => JSON.stringify(st.doc),
    restoreDoc: (text) => { loadFromText(text, null); markDirty(true); }, svg };
})();
