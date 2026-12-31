// Strumenti e comandi aggiuntivi: misure, costruzioni (assiomi), piega di coniglio, taglia/estendi,
// piega del lembo, riquadri dei passi, dettaglio, griglie di piega, verifica di piegabilità,
// importazione (immagini, SVG) ed esportazione PNG.
// Usa l'API interna dell'editor esposta come OD.X (disponibile a runtime).
(function () {
  const G = OD.G, R = OD.R;
  const ext = OD.ext = { tools: [], cmds: {}, overlays: [] };
  const X = () => OD.X;

  // ------------------------------------------------------------------
  // Utilità comuni
  // ------------------------------------------------------------------
  const seg3 = (id, items, cur, attr) => `<div class="seg" id="${id}">${items.map(([v, l, t]) => `<button data-${attr}="${v}" class="${cur === v ? 'on' : ''}"${t ? ` title="${t}"` : ''}>${l}</button>`).join('')}</div>`;
  const extendOptions = (o) => `<div class="sub">Prolunga fino a</div>` +
    seg3('ext-ext', [['paper', 'Bordo carta'], ['line', 'Prima linea'], ['fixed', 'Fissa']], o.extend, 'ext') +
    `<label class="row">Lunghezza fissa (mm) <input type="number" data-opt="len" min="1" step="1" value="${o.len}"></label>`;

  // Scelta di un elemento: 'pt' (punto agganciato) o 'line' (linea/lato dritto)
  function pickAt(kind, raw) {
    const x = X();
    if (kind === 'line') {
      const l = x.lineUnder(raw);
      return l && l.kind === 'line' ? { kind: 'line', a: l.a, b: l.b, q: l.q, id: l.id, L: G.lineThrough(l.a, l.b) } : null;
    }
    const r = x.resolvePoint(raw, null);
    x.st.snapInfo = r.snap;
    return { kind: 'pt', p: r.p };
  }
  function drawPick(k, px, h, hover) {
    if (k.kind === 'line') return `<line x1="${k.a.x}" y1="${k.a.y}" x2="${k.b.x}" y2="${k.b.y}" stroke="#2f6fde" stroke-opacity="${hover ? 0.25 : 0.45}" stroke-width="${5 * px}" pointer-events="none"/>`;
    return h.dot(k.p, hover ? '#93b4ee' : '#2f6fde');
  }
  const label = (p, txt, px, col) => `<text x="${p.x + 8 * px}" y="${p.y - 8 * px}" font-size="${12 * px}" font-family="Segoe UI, Arial, sans-serif" fill="${col || '#1f2933'}" stroke="#ffffff" stroke-width="${3 * px}" paint-order="stroke" pointer-events="none">${R.esc(txt)}</text>`;
  function reflectShape(s, L) {
    G.mapShapePoints(s, p => G.reflect(L, p));
    if (s.type === 'arc') s.bulge = -s.bulge;
    if (s.type === 'symbol') {
      const a = G.dispAngleOfVec(L.d);
      s.flipX = !s.flipX;
      s.rotation = Math.round(G.mod360(2 * a - (s.rotation || 0) - 180) * 1e4) / 1e4;
    }
    return s;
  }
  function swapSide(s) {
    if (s.type !== 'polygon' || !s.closed || !s.fill || s.fill === 'none') return;
    const cs = X().st.doc.settings.colorSide || '#9cc3e6';
    s.fill = s.fill.toLowerCase() === '#ffffff' ? cs : '#ffffff';
  }
  ext.swapSide = swapSide;
  ext.reflectShape = reflectShape;

  // Etichetta di misura: mm + frazione del lato (se c'è un lato di riferimento)
  function measureLabel(mm) {
    const x = X();
    let t = `${x.fmt(mm, 3)} mm`;
    const ref = R.refSide(x.st.doc, x.page());
    if (ref > 0) {
      const r = mm / ref, rec = R.recognizeRatio(r);
      t += ` = ${x.fmt(r, 4)} lato${rec ? ' (' + rec + ')' : ''}`;
    }
    return t;
  }
  ext.measureLabel = measureLabel;

  function register(t) { ext.tools.push(t); }

  // ------------------------------------------------------------------
  // MISURA (Q): distanza, angolo da tre punti, angolo tra due linee; crea quote opzionali
  // ------------------------------------------------------------------
  const MEAS_SEQ = { dist: ['pt', 'pt'], angle: ['pt', 'pt', 'pt'], lines: ['line', 'line'] };
  const meas = { mode: 'dist', dim: false };
  function measCompute(picks) {
    if (meas.mode === 'dist') {
      const [a, b] = picks.map(k => k.p);
      return { kind: 'dist', a, b, len: G.dist(a, b), ang: G.dispAngle(a, b) };
    }
    let V, A, B;
    if (meas.mode === 'angle') { [A, V, B] = picks.map(k => k.p); }
    else {
      const [l1, l2] = picks;
      V = G.lineIntersect(l1.L, l2.L);
      if (!V) return { kind: 'par', dist: G.distToLine(l2.L, l1.q), a: l1.q, b: G.projOnLine(l2.L, l1.q) };
      A = G.dist(l1.q, V) > 1e-6 ? l1.q : G.add(V, l1.L.d);
      B = G.dist(l2.q, V) > 1e-6 ? l2.q : G.add(V, l2.L.d);
    }
    const u = G.sub(A, V), v = G.sub(B, V);
    if (G.len(u) < 1e-9 || G.len(v) < 1e-9) return null;
    const deg = G.deg(Math.acos(Math.max(-1, Math.min(1, G.dot(G.norm(u), G.norm(v))))));
    return { kind: 'ang', V, A, B, deg };
  }
  function measText(r) {
    if (!r) return '';
    if (r.kind === 'dist') return `${measureLabel(r.len)} · direzione ${X().fmt(r.ang, 3)}°`;
    if (r.kind === 'par') return `Linee parallele, distanza ${measureLabel(r.dist)}`;
    return `Angolo ${X().fmt(r.deg, 3)}° (supplementare ${X().fmt(180 - r.deg, 3)}°)`;
  }
  register({
    id: 'measure', label: 'Misura', key: 'Q',
    icon: '<path d="M3 17 L17 3 L21 7 L7 21 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 13 l2 2 M10 10 l2 2 M13 7 l2 2" stroke="currentColor" stroke-width="1.4"/>',
    hint: 'Misura distanze e angoli (in mm e in frazioni del lato della carta). Con "Crea quota" la misura diventa un\'annotazione del diagramma.',
    options: () => `<h3>Misura</h3>` + seg3('meas-mode', [['dist', 'Distanza'], ['angle', 'Angolo'], ['lines', 'Due linee']], meas.mode, 'mmode') +
      `<p class="hint">${{ dist: 'Clic su due punti.', angle: 'Clic su un punto, sul vertice e su un altro punto.', lines: 'Clic su due linee: angolo tra le due (o distanza, se parallele).' }[meas.mode]}</p>
      <label class="check"><input type="checkbox" data-opt="mdim" ${meas.dim ? 'checked' : ''}> Crea quota nel diagramma</label>
      <p class="hint">Unità di riferimento e lato della carta: pannello Proprietà della pagina (nessuna selezione).</p>`,
    onClick: (x, b) => { if (b.dataset.mmode) { meas.mode = b.dataset.mmode; x.st.drawing = null; return true; } },
    onInput: (x, el) => { if (el.dataset.opt === 'mdim') meas.dim = el.checked; },
    move: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'measure' ? x.st.drawing : (x.st.drawing = { tool: 'measure', picks: [] });
      const seq = MEAS_SEQ[meas.mode];
      x.st.snapInfo = null;
      d.hover = pickAt(seq[Math.min(d.picks.length, seq.length - 1)], raw);
      const trial = d.hover && d.picks.length < seq.length ? d.picks.concat([d.hover]) : d.picks;
      d.res = trial.length === seq.length ? measCompute(trial) : (d.done || null);
      x.setMeasure(d.res ? measText(d.res) : 'Misura: scegli ' + ({ dist: ['il primo punto', 'il secondo punto'], angle: ['un punto', 'il vertice', 'il secondo punto'], lines: ['la prima linea', 'la seconda linea'] }[meas.mode][d.picks.length] || ''));
      x.renderOverlay();
    },
    down: (x, raw) => {
      let d = x.st.drawing && x.st.drawing.tool === 'measure' ? x.st.drawing : (x.st.drawing = { tool: 'measure', picks: [] });
      const seq = MEAS_SEQ[meas.mode];
      if (d.picks.length >= seq.length) d = x.st.drawing = { tool: 'measure', picks: [] };
      const k = pickAt(seq[d.picks.length], raw);
      if (!k) return;
      d.picks.push(k);
      if (d.picks.length < seq.length) return;
      const r = measCompute(d.picks);
      d.done = r; d.res = r;
      if (r && meas.dim) {
        x.pushHistory();
        if (r.kind === 'dist') x.addShape({ type: 'dim', kind: 'lin', p1: G.clone(r.a), p2: G.clone(r.b), off: 8, size: 3, color: '#333333', width: 0.2, text: '' });
        else if (r.kind === 'ang') x.addShape({ type: 'dim', kind: 'ang', v: G.clone(r.V), a: G.clone(r.A), b: G.clone(r.B), r: Math.min(12, 0.6 * Math.min(G.dist(r.V, r.A), G.dist(r.V, r.B))), size: 3, color: '#333333', width: 0.2, text: '' });
        x.renderCanvas(); x.scheduleThumbs();
      }
      if (r) x.toast(measText(r));
      x.setMeasure(measText(r));
    },
    preview: (x, d, px, h) => {
      let o = '';
      const seq = MEAS_SEQ[meas.mode];
      const show = d.picks.length >= seq.length ? d.picks : d.picks.concat(d.hover ? [d.hover] : []);
      show.forEach((k, i) => { o += drawPick(k, px, h, i >= d.picks.length); });
      const r = d.res;
      if (r && r.kind === 'dist') { o += h.thin(r.a, r.b) + label(G.lerp(r.a, r.b, 0.5), measureLabel(r.len), px, '#c0392b'); }
      if (r && r.kind === 'par') { o += h.thin(r.a, r.b) + label(G.lerp(r.a, r.b, 0.5), measureLabel(r.dist), px, '#c0392b'); }
      if (r && r.kind === 'ang') {
        o += h.thin(r.V, r.A) + h.thin(r.V, r.B);
        const rr = 14 * px * 3;
        const ua = G.norm(G.sub(r.A, r.V)), ub = G.norm(G.sub(r.B, r.V));
        const a1 = Math.atan2(ua.y, ua.x); let sp = Math.atan2(ub.y, ub.x) - a1;
        while (sp <= -Math.PI) sp += 2 * Math.PI; while (sp > Math.PI) sp -= 2 * Math.PI;
        const p0 = G.add(r.V, G.mul(ua, rr)), p1 = G.add(r.V, G.mul(ub, rr));
        o += `<path d="M ${p0.x} ${p0.y} A ${rr} ${rr} 0 0 ${sp > 0 ? 1 : 0} ${p1.x} ${p1.y}" fill="none" stroke="#c0392b" stroke-width="${1.5 * px}" pointer-events="none"/>`;
        o += label(G.add(r.V, G.mul(G.norm(G.add(ua, ub)), rr)), `${x.fmt(r.deg, 2)}°`, px, '#c0392b');
      }
      return o;
    }
  });

  // ------------------------------------------------------------------
  // COSTRUZIONI (G): i sette assiomi di Huzita–Hatori + parallela
  // ------------------------------------------------------------------
  const AX = {
    a1: { label: '1 · Per due punti', seq: ['pt', 'pt'], hints: ['il primo punto', 'il secondo punto'] },
    a2: { label: '2 · Punto su punto', seq: ['pt', 'pt'], hints: ['il punto da portare', 'il punto di arrivo'] },
    a3: { label: '3 · Linea su linea', seq: ['line', 'line'], hints: ['la prima linea', 'la seconda linea'] },
    a4: { label: '4 · Perpendicolare per un punto', seq: ['line', 'pt'], hints: ['la linea', 'il punto per cui passa'] },
    a5: { label: '5 · Punto su linea, per un punto', seq: ['pt', 'line', 'pt'], hints: ['il punto da portare', 'la linea di arrivo', 'il punto per cui passa la piega'] },
    a6: { label: '6 · Due punti su due linee', seq: ['pt', 'line', 'pt', 'line'], hints: ['il primo punto', 'la sua linea di arrivo', 'il secondo punto', 'la sua linea di arrivo'] },
    a7: { label: '7 · Punto su linea, ⟂ a una linea', seq: ['pt', 'line', 'line'], hints: ['il punto da portare', 'la linea di arrivo', 'la linea a cui la piega è perpendicolare'] },
    par: { label: 'Parallela a una linea', seq: ['line', 'pt'], hints: ['la linea', 'un punto (lato e, senza distanza, passaggio)'] }
  };
  const cons = { mode: 'a2', extend: 'paper', len: 60, dist: '' };
  function axSolve(picks) {
    const v = picks.map(k => k.kind === 'pt' ? k.p : k.L);
    const fn = G.axioms[cons.mode];
    if (cons.mode === 'par') { let dd = NaN; try { dd = cons.dist === '' ? NaN : G.evalExpr(cons.dist); } catch (e) { dd = NaN; } return fn(v[0], v[1], dd); }
    return fn.apply(null, v);
  }
  function axSegment(F, picks) {
    const pts = picks.map(k => k.kind === 'pt' ? k.p : k.q);
    const c = pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), { x: 0, y: 0 });
    const m = G.projOnLine(F, c);
    const x = X();
    return { p1: x.castRay(m, G.mul(F.d, -1), cons.extend, cons.len), p2: x.castRay(m, F.d, cons.extend, cons.len) };
  }
  function nearestSol(sols, raw) { let b = 0, bd = Infinity; sols.forEach((F, i) => { const d = G.distToLine(F, raw); if (d < bd) { bd = d; b = i; } }); return b; }
  function axCommit(x, d, F) {
    const sg = axSegment(F, d.picks);
    x.st.drawing = { tool: 'construct', picks: [] };
    if (G.dist(sg.p1, sg.p2) < 1e-6) { x.toast('La piega non attraversa nulla'); return; }
    x.pushHistory();
    x.addShape({ type: 'line', p1: sg.p1, p2: sg.p2, style: x.newShapeStyle() });
    x.renderCanvas(); x.scheduleThumbs();
  }
  register({
    id: 'construct', label: 'Costruisci', key: 'G', styleChips: true,
    icon: '<path d="M3 21 L21 3" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2"/><circle cx="7" cy="8" r="2.2" fill="#2f6fde"/><circle cx="16" cy="17" r="2.2" fill="none" stroke="#2f6fde" stroke-width="1.6"/>',
    hint: 'Pieghe costruite con gli assiomi dell\'origami (Huzita–Hatori). Scegli la costruzione nel pannello; se ci sono più soluzioni, clicca vicino a quella voluta.',
    options: () => `<h3>Costruzione</h3><label class="row col"><select data-opt="axmode">${Object.entries(AX).map(([k, a]) => `<option value="${k}"${cons.mode === k ? ' selected' : ''}>${a.label}</option>`).join('')}</select></label>
      ${cons.mode === 'par' ? `<label class="row">Distanza (mm, vuoto = per il punto) <input type="text" data-opt="pdist" value="${R.esc(cons.dist)}" placeholder="es. 10"></label>` : ''}
      ${extendOptions(cons)}`,
    onClick: (x, b) => { if (b.dataset.ext) { cons.extend = b.dataset.ext; return true; } },
    onInput: (x, el) => {
      if (el.dataset.opt === 'axmode') { cons.mode = el.value; x.st.drawing = null; x.renderToolOptions(); }
      if (el.dataset.opt === 'len') cons.len = parseFloat(el.value) || 60;
      if (el.dataset.opt === 'pdist') cons.dist = el.value;
    },
    move: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'construct' ? x.st.drawing : (x.st.drawing = { tool: 'construct', picks: [] });
      const ax = AX[cons.mode];
      x.st.snapInfo = null;
      d.raw = raw;
      if (d.choose) { d.sel = nearestSol(d.sols, raw); x.setMeasure(`${d.sols.length} soluzioni: clic vicino a quella voluta`); x.renderOverlay(); return; }
      d.hover = pickAt(ax.seq[d.picks.length], raw);
      const trial = d.hover ? d.picks.concat([d.hover]) : d.picks;
      d.sols = trial.length === ax.seq.length ? axSolve(trial) : [];
      d.trial = trial;
      d.sel = d.sols.length ? nearestSol(d.sols, raw) : -1;
      x.setMeasure(trial.length === ax.seq.length ? (d.sols.length ? `${d.sols.length} soluzion${d.sols.length === 1 ? 'e' : 'i'}` : 'Nessuna soluzione') : `${ax.label}: scegli ${ax.hints[d.picks.length]}`);
      x.renderOverlay();
    },
    down: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'construct' ? x.st.drawing : (x.st.drawing = { tool: 'construct', picks: [] });
      const ax = AX[cons.mode];
      if (d.choose) { axCommit(x, d, d.sols[nearestSol(d.sols, raw)]); return; }
      const k = pickAt(ax.seq[d.picks.length], raw);
      if (!k) return;
      d.picks.push(k);
      if (d.picks.length < ax.seq.length) return;
      const sols = axSolve(d.picks);
      if (!sols.length) { x.toast('Nessuna soluzione per questa costruzione'); x.st.drawing = { tool: 'construct', picks: [] }; return; }
      if (sols.length === 1) { axCommit(x, d, sols[0]); return; }
      d.choose = true; d.sols = sols; d.sel = nearestSol(sols, raw);
      x.setMeasure(`${sols.length} soluzioni: clic vicino a quella voluta`);
    },
    preview: (x, d, px, h) => {
      let o = '';
      const show = d.choose ? d.picks : d.picks.concat(d.hover ? [d.hover] : []);
      show.forEach((k, i) => { o += drawPick(k, px, h, i >= d.picks.length); });
      const picks = d.choose ? d.picks : (d.trial || d.picks);
      (d.sols || []).forEach((F, i) => {
        const sg = axSegment(F, picks);
        if (i === d.sel) o += h.pv({ type: 'line', p1: sg.p1, p2: sg.p2, style: x.newShapeStyle() });
        else o += h.thin(sg.p1, sg.p2);
      });
      return o;
    }
  });

  // ------------------------------------------------------------------
  // PIEGA DI CONIGLIO (O): tre bisettrici all'incentro (valle) + piega a monte verso un lato
  // ------------------------------------------------------------------
  const rabbit = { mountain: true };
  function rabbitGeom(A, B, C, raw) {
    const a = G.dist(B, C), b = G.dist(A, C), c = G.dist(A, B), p = a + b + c;
    if (p < 1e-9 || Math.abs(G.cross(G.sub(B, A), G.sub(C, A))) < 1e-9) return null;
    const I = { x: (a * A.x + b * B.x + c * C.x) / p, y: (a * A.y + b * B.y + c * C.y) / p };
    const sides = [[A, B], [B, C], [C, A]];
    let best = 0, bd = Infinity;
    if (raw) sides.forEach(([u, v], i) => { const dd = G.nearestOnSeg(raw, u, v).d; if (dd < bd) { bd = dd; best = i; } });
    const [u, v] = sides[best];
    const foot = G.nearestOnSeg(I, u, v).p;
    return { I, foot, verts: [A, B, C] };
  }
  register({
    id: 'rabbit', label: 'Coniglio', key: 'O',
    icon: '<path d="M3 20 L21 20 L12 4 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 20 L12 14 L21 20 M12 4 L12 14" stroke="#2f6fde" stroke-width="1.5" stroke-dasharray="2.5 1.5"/>',
    hint: 'Piega di coniglio: clic sui tre vertici del triangolo, poi clic vicino al lato verso cui va la piega a monte.',
    options: () => `<h3>Piega di coniglio</h3><p class="hint">1–3) vertici del triangolo (si agganciano ai punti)  4) clic vicino al lato verso cui si piega il lembo.</p>
      <label class="check"><input type="checkbox" data-opt="rmount" ${rabbit.mountain ? 'checked' : ''}> Aggiungi la piega a monte</label>`,
    onInput: (x, el) => { if (el.dataset.opt === 'rmount') rabbit.mountain = el.checked; },
    move: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'rabbit' ? x.st.drawing : (x.st.drawing = { tool: 'rabbit', picks: [] });
      x.st.snapInfo = null;
      d.hover = d.picks.length < 3 ? pickAt('pt', raw) : null;
      const pts = d.picks.map(k => k.p).concat(d.hover ? [d.hover.p] : []);
      d.g = pts.length === 3 ? rabbitGeom(pts[0], pts[1], pts[2], d.picks.length === 3 ? raw : null) : null;
      x.setMeasure(d.picks.length < 3 ? `Coniglio: vertice ${d.picks.length + 1} di 3` : 'Clic vicino al lato verso cui si piega il lembo');
      x.renderOverlay();
    },
    down: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'rabbit' ? x.st.drawing : (x.st.drawing = { tool: 'rabbit', picks: [] });
      if (d.picks.length < 3) {
        const k = pickAt('pt', raw);
        if (d.picks.some(q => G.dist(q.p, k.p) < 1e-6)) return;
        d.picks.push(k);
        if (d.picks.length === 3 && !rabbitGeom(d.picks[0].p, d.picks[1].p, d.picks[2].p)) { x.toast('I tre punti non formano un triangolo'); x.st.drawing = null; }
        return;
      }
      const g = rabbitGeom(d.picks[0].p, d.picks[1].p, d.picks[2].p, raw);
      x.st.drawing = { tool: 'rabbit', picks: [] };
      x.pushHistory();
      for (const v of g.verts) x.addShape({ type: 'line', p1: G.clone(v), p2: G.clone(g.I), style: R.makeStyle('valley') });
      if (rabbit.mountain && G.dist(g.I, g.foot) > 1e-6) x.addShape({ type: 'line', p1: G.clone(g.I), p2: G.clone(g.foot), style: R.makeStyle('mountain') });
      x.renderCanvas(); x.scheduleThumbs();
      x.toast('Piega di coniglio creata');
    },
    preview: (x, d, px, h) => {
      let o = '';
      d.picks.forEach(k => { o += h.dot(k.p); });
      if (d.hover) o += h.dot(d.hover.p, '#93b4ee');
      const pts = d.picks.map(k => k.p).concat(d.hover ? [d.hover.p] : []);
      for (let i = 0; i < pts.length - 1; i++) o += h.thin(pts[i], pts[i + 1]);
      if (pts.length === 3) o += h.thin(pts[2], pts[0]);
      if (d.g) {
        for (const v of d.g.verts) o += h.pv({ type: 'line', p1: v, p2: d.g.I, style: R.makeStyle('valley') });
        if (rabbit.mountain && d.picks.length === 3) o += h.pv({ type: 'line', p1: d.g.I, p2: d.g.foot, style: R.makeStyle('mountain') });
        o += h.dot(d.g.I, '#2e7d32');
      }
      return o;
    }
  });

  // ------------------------------------------------------------------
  // TAGLIA / ESTENDI (X)
  // ------------------------------------------------------------------
  const trim = { mode: 'trim' };
  function cutParams(s) {
    const x = X();
    const own = String(s.id);
    const segs = x.getSnapData(null).segs.filter(sg => !sg.guide && String(sg.id).split(':')[0] !== own);
    const ts = [];
    for (const sg of segs) {
      if (s.type === 'line') {
        const r = G.segIntersect(s.p1, s.p2, sg.a, sg.b);
        if (r) ts.push(r.t);
      } else {
        for (const t of G.curveLineParams(s, G.lineThrough(sg.a, sg.b))) {
          if (G.nearestOnSeg(G.shapePoint(s, t), sg.a, sg.b).d < 1e-5) ts.push(t);
        }
      }
    }
    return ts.filter(t => t > 1e-7 && t < 1 - 1e-7).sort((a, b) => a - b);
  }
  function trimPlan(s, raw) {
    if (!G.isCurve(s)) return null;
    const tc = G.nearestOnShape(s, raw).t;
    const ts = cutParams(s);
    let ta = 0, tb = 1;
    for (const t of ts) { if (t < tc) ta = t; else if (t > tc) { tb = t; break; } }
    return { s, ta, tb };
  }
  function extendPlan(s, raw) {
    const x = X();
    let end, from, idx = null;
    if (s.type === 'line') {
      const atEnd = G.dist(raw, s.p2) < G.dist(raw, s.p1);
      end = atEnd ? s.p2 : s.p1; from = atEnd ? s.p1 : s.p2; idx = atEnd ? 'p2' : 'p1';
    } else if (s.type === 'polygon' && !s.closed) {
      const n = s.points.length, atEnd = G.dist(raw, s.points[n - 1]) < G.dist(raw, s.points[0]);
      end = atEnd ? s.points[n - 1] : s.points[0]; from = atEnd ? s.points[n - 2] : s.points[1]; idx = atEnd ? n - 1 : 0;
    } else return null;
    const d = G.norm(G.sub(end, from));
    let best = null;
    for (const sg of x.getSnapData(null).segs) {
      if (sg.guide || String(sg.id).split(':')[0] === String(s.id)) continue;
      const h = G.raySegIntersect(end, d, sg.a, sg.b);
      if (h && h.t > 1e-6 && (!best || h.t < best.t)) best = h;
    }
    return best ? { s, idx, from: end, to: best.p } : { s, none: true };
  }
  register({
    id: 'trim', label: 'Taglia/Est.', key: 'X',
    icon: '<path d="M3 12 L21 12" stroke="currentColor" stroke-width="1.8"/><path d="M9 4 L9 20 M15 4 L15 20" stroke="currentColor" stroke-width="1.2"/><path d="M9.5 12 L14.5 12" stroke="#d0342c" stroke-width="3"/>',
    hint: 'Taglia: clic sul tratto da eliminare (fino alle intersezioni più vicine). Estendi: clic vicino all\'estremo da allungare fino alla linea successiva.',
    options: () => `<h3>Taglia / Estendi</h3>` + seg3('trim-mode', [['trim', 'Taglia'], ['extend', 'Estendi']], trim.mode, 'tmode') +
      `<p class="hint">${trim.mode === 'trim' ? 'Clic sul tratto da rimuovere: linee, archi e Bézier vengono accorciati fino alle intersezioni più vicine.' : 'Clic vicino all\'estremo di una linea (o di una linea con nodi): viene allungata fino alla prima linea che incontra.'} Maiusc+clic usa la modalità opposta.</p>`,
    onClick: (x, b) => { if (b.dataset.tmode) { trim.mode = b.dataset.tmode; return true; } },
    move: (x, raw) => {
      x.st.snapInfo = null;
      const s = x.divideTargetAt(raw);
      const mode = x.st.mouse.shift ? (trim.mode === 'trim' ? 'extend' : 'trim') : trim.mode;
      x.st.drawing = { tool: 'trim', plan: s ? (mode === 'trim' ? trimPlan(s, raw) : extendPlan(s, raw)) : null, mode };
      const pl = x.st.drawing.plan;
      x.setMeasure(!pl ? '' : pl.none ? 'Nessuna linea da raggiungere' : mode === 'extend' ? `Estendi di ${x.fmt(G.dist(pl.from, pl.to), 2)} mm` : 'Clic per tagliare il tratto evidenziato');
      x.renderOverlay();
    },
    down: (x, raw) => {
      const s = x.divideTargetAt(raw);
      if (!s) return;
      const mode = x.st.mouse.shift ? (trim.mode === 'trim' ? 'extend' : 'trim') : trim.mode;
      if (mode === 'trim') {
        const pl = trimPlan(s, raw);
        if (!pl) { x.toast('Taglia funziona su linee, archi e Bézier'); return; }
        x.pushHistory();
        if (pl.ta <= 0 && pl.tb >= 1) { x.page().shapes = x.page().shapes.filter(o => o !== s); x.st.sel.delete(s.id); }
        else {
          const cuts = [pl.ta, pl.tb].filter(t => t > 0 && t < 1);
          const parts = G.splitShape(s, cuts);
          const keep = parts.filter((p, i) => { const lo = [0].concat(cuts)[i], hi = cuts.concat([1])[i]; return !(lo >= pl.ta - 1e-9 && hi <= pl.tb + 1e-9); });
          x.replaceShape(s, keep);
        }
        x.st.sel.clear();
      } else {
        const pl = extendPlan(s, raw);
        if (!pl) { x.toast('Estendi funziona su linee e linee con nodi'); return; }
        if (pl.none) { x.toast('Nessuna linea da raggiungere in quella direzione'); return; }
        x.pushHistory();
        if (typeof pl.idx === 'string') s[pl.idx] = G.clone(pl.to); else s.points[pl.idx] = G.clone(pl.to);
      }
      x.invalidate(); x.st.drawing = null; x.renderCanvas(); x.scheduleThumbs();
    },
    preview: (x, d, px, h) => {
      const pl = d.plan;
      if (!pl || pl.none) return '';
      if (d.mode === 'extend') return `<line x1="${pl.from.x}" y1="${pl.from.y}" x2="${pl.to.x}" y2="${pl.to.y}" stroke="#2e7d32" stroke-width="${3 * px}" stroke-dasharray="${5 * px} ${3 * px}" pointer-events="none"/>` + h.dot(pl.to, '#2e7d32');
      const parts = G.splitShape(pl.s, [pl.ta, pl.tb].filter(t => t > 0 && t < 1));
      const cuts = [pl.ta, pl.tb].filter(t => t > 0 && t < 1);
      let o = '';
      parts.forEach((p, i) => { const lo = [0].concat(cuts)[i], hi = cuts.concat([1])[i]; if (lo >= pl.ta - 1e-9 && hi <= pl.tb + 1e-9) o += `<path d="${R.pathD(p)}" fill="none" stroke="#d0342c" stroke-opacity="0.6" stroke-width="${5 * px}" pointer-events="none"/>`; });
      return o;
    }
  });

  // ------------------------------------------------------------------
  // PIEGA IL LEMBO (F): ritaglia lungo la piega e ribalta la parte scelta
  // ------------------------------------------------------------------
  const flap = { action: 'fold', swap: true, part: 'region' };

  // ---- regione del lembo: la faccia delimitata dai bordi della carta e dalla piega che contiene il punto
  const isEdgeShape = (s) => s.style && s.style.preset === 'edge';
  function flapBoundary(x, L, frame) {
    const segs = [];
    const addPoly = (pts) => { for (let i = 0; i < pts.length - 1; i++) if (G.dist(pts[i], pts[i + 1]) > 1e-9) segs.push([pts[i], pts[i + 1]]); };
    for (const s of x.page().shapes) {
      if (frame && !frameContains(frame, s)) continue;
      if (s.type === 'polygon' && s.closed) { if (isEdgeShape(s) || (s.fill && s.fill !== 'none')) addPoly(G.shapePolyline(s)); }
      else if ((s.type === 'polygon' || G.isCurve(s)) && isEdgeShape(s)) addPoly(G.shapePolyline(s, 32));
    }
    // la piega, prolungata oltre i bordi
    segs.push([G.add(L.p, G.mul(L.d, -1e4)), G.add(L.p, G.mul(L.d, 1e4))]);
    return segs;
  }
  function flapRegion(x, L, frame, p) { return faceAt(flapBoundary(x, L, frame), p); }
  // Faccia (area chiusa) che contiene p nella disposizione planare dei segmenti
  function faceAt(segs, p) {
    // spezza i segmenti nelle intersezioni e costruisce il grafo planare
    const cuts = segs.map(() => [0, 1]);
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const h = G.segIntersect(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
      if (h) { cuts[i].push(h.t); cuts[j].push(h.u); }
    }
    const V = [], key = new Map(), adj = [];
    const vid = (q) => {
      const k = Math.round(q.x * 1e4) + ',' + Math.round(q.y * 1e4);
      if (!key.has(k)) { key.set(k, V.length); V.push(q); adj.push([]); }
      return key.get(k);
    };
    const E = [];
    segs.forEach(([a, b], i) => {
      const ts = [...new Set(cuts[i].map(t => Math.min(1, Math.max(0, t))))].sort((u, v) => u - v);
      for (let k = 0; k < ts.length - 1; k++) {
        const u = vid(G.lerp(a, b, ts[k])), v = vid(G.lerp(a, b, ts[k + 1]));
        if (u === v || adj[u].includes(v)) continue;
        adj[u].push(v); adj[v].push(u); E.push([u, v]);
      }
    });
    const ang = (u, v) => Math.atan2(V[v].y - V[u].y, V[v].x - V[u].x);
    // il prossimo lato tiene la faccia a sinistra (svolta più stretta verso sinistra)
    const next = (u, v) => {
      const r = ang(v, u); let best = null, bd = Infinity;
      for (const w of adj[v]) {
        let d = r - ang(v, w); while (d <= 1e-12) d += 2 * Math.PI; if (w === u) d = 2 * Math.PI + 1;
        if (d < bd) { bd = d; best = w; }
      }
      return best;
    };
    const dir = G.norm({ x: 1, y: 0.3183 });
    const hits = [];
    for (const [u, v] of E) { const h = G.raySegIntersect(p, dir, V[u], V[v]); if (h) hits.push({ t: h.t, u, v }); }
    hits.sort((a, b) => a.t - b.t);
    for (const h of hits.slice(0, 40)) {
      let a = h.u, b = h.v;
      if (G.cross(G.sub(V[b], V[a]), G.sub(p, V[a])) < 0) [a, b] = [b, a];
      const cyc = [a]; let u = a, v = b, ok = false;
      for (let n = 0; n < 4000; n++) {
        cyc.push(v);
        const w = next(u, v); u = v; v = w;
        if (u === a && v === b) { ok = true; break; }
      }
      if (!ok) continue;
      cyc.pop();
      const pts = cyc.map(i => V[i]);
      if (polyArea(pts) > 1e-6 && pointInPoly(p, pts)) return pts;
    }
    return null;
  }
  function pointInPoly(p, pts) {
    let inn = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inn = !inn;
    }
    return inn;
  }
  function onPolyBoundary(p, pts, eps) {
    for (let i = 0; i < pts.length; i++) if (G.dist(p, G.nearestOnSeg(p, pts[i], pts[(i + 1) % pts.length]).p) < eps) return true;
    return false;
  }
  // Lembo come regione: si sposta solo ciò che sta nella faccia F
  function flapRegionPlan(x, L, foldId, sgn, frame, F, scope) {
    const remove = new Set(), keepRepl = new Map(), moved = [];
    const inF = (q) => Math.abs(G.sideOf(L, q)) > 1e-6 && (pointInPoly(q, F) || onPolyBoundary(q, F, 1e-4));
    const aF = Math.abs(polyArea(F)), cF = F.reduce((a, q) => ({ x: a.x + q.x / F.length, y: a.y + q.y / F.length }), { x: 0, y: 0 });
    const inner = pointInPoly(cF, F) ? cF : null;
    const flipped = (o) => { reflectShape(o, L); if (flap.swap && o.type === 'polygon' && o.closed) swapSide(o); return o; };
    const paper = scope.filter(s => s.type === 'polygon' && s.closed && pointInPoly(inner || F[0], s.points));
    const top = paper[paper.length - 1];
    for (const s of scope) {
      if (s.type === 'polygon' && s.closed) {
        if (!paper.includes(s)) { if (s.points.every(inF)) { remove.add(s.id); moved.push(flipped(Object.assign(x.clone(s), { id: x.uid() }))); } continue; }
        const half = G.clipClosed(s.points, L, sgn);
        if (half.length >= 3 && Math.abs(Math.abs(polyArea(half)) - aF) < Math.max(1e-4, aF * 1e-4)) {
          // il lembo è tutta la parte di questo poligono oltre la piega: si taglia come prima
          const keep = G.clipClosed(s.points, L, -sgn);
          if (keep.length >= 3 && Math.abs(polyArea(keep)) > 1e-6) keepRepl.set(s.id, [Object.assign(x.clone(s), { points: keep })]); else remove.add(s.id);
          moved.push(flipped(Object.assign(x.clone(s), { id: x.uid(), points: half })));
        } else if (s === top) {
          // lembo dentro la carta (delimitato da bordi interni): sotto resta lo strato inferiore
          moved.push(flipped(Object.assign(x.clone(s), { id: x.uid(), points: F.map(G.clone) })));
        }
        continue;
      }
      if (s.type === 'polygon' || G.isCurve(s)) {
        const curves = s.type === 'polygon' ? s.points.slice(0, -1).map((q, i) => ({ type: 'line', p1: q, p2: s.points[i + 1] })) : [s];
        const pieces = [];
        for (const c of curves) {
          const ts = G.curveLineParams(c, L);
          for (let i = 0; i < F.length; i++) {
            const a = F[i], b = F[(i + 1) % F.length];
            for (const t of G.curveLineParams(c, G.lineThrough(a, b))) { const q = G.shapePoint(c, t); if (G.dist(q, G.nearestOnSeg(q, a, b).p) < 1e-6) ts.push(t); }
          }
          const tt = ts.filter(t => t > 1e-6 && t < 1 - 1e-6).sort((u, v) => u - v).filter((t, i, arr) => !i || t - arr[i - 1] > 1e-6);
          const parts = G.splitShape(JSON.parse(JSON.stringify(c)), tt).map(pc => ({ pc, mv: inF(G.shapePoint(pc, 0.5)) }));
          // i tratti consecutivi che restano (o si spostano) insieme non vanno spezzati
          for (const q of parts) {
            const last = pieces[pieces.length - 1];
            if (last && last.c === c && last.mv === q.mv && c.type === 'line') last.pc.p2 = q.pc.p2;
            else pieces.push(Object.assign(q, { c }));
          }
        }
        if (!pieces.some(q => q.mv)) continue;
        const keepS = [], out = [];
        if (s.type === 'polygon') {
          // spezzata aperta: i tratti consecutivi con la stessa sorte restano un'unica spezzata
          for (const q of pieces) {
            const g = out[out.length - 1];
            if (g && g.mv === q.mv && G.dist(g.pts[g.pts.length - 1], q.pc.p1) < 1e-6) g.pts.push(q.pc.p2);
            else out.push({ mv: q.mv, pts: [q.pc.p1, q.pc.p2] });
          }
          for (const g of out) { const o = Object.assign(x.clone(s), { id: x.uid(), points: g.pts, closed: false }); if (g.mv) moved.push(flipped(o)); else keepS.push(o); }
        } else for (const q of pieces) { const o = Object.assign(x.clone(s), q.pc, { id: x.uid() }); if (q.mv) moved.push(flipped(o)); else keepS.push(o); }
        keepRepl.set(s.id, keepS);
        continue;
      }
      if (s.x != null && inF({ x: s.x, y: s.y })) { remove.add(s.id); moved.push(flipped(Object.assign(x.clone(s), { id: x.uid() }))); }
    }
    return { remove, keepRepl, moved, region: F };
  }
  // Se la piega è dentro un riquadro del passo, il lembo riguarda solo gli oggetti di quel riquadro
  function flapScope(x, foldId, frame) {
    const sel = x.st.sel.size ? x.selectedShapes() : x.page().shapes;
    return sel.filter(s => String(s.id) !== String(foldId).split(':')[0] || s.type === 'polygon')
      .filter(s => !['frame', 'dim', 'image', 'detail'].includes(s.type))
      .filter(s => !frame || frameContains(frame, s));
  }
  // Calcola le forme risultanti (senza modificare il documento)
  function flapPlan(x, L, foldId, sgn, frame, at) {
    const scope = flapScope(x, foldId, frame);
    if (flap.action === 'fold' && flap.part === 'region' && at) {
      const F = flapRegion(x, L, frame, at);
      if (F) return flapRegionPlan(x, L, foldId, sgn, frame, F, scope);
    }
    const remove = new Set(), keepRepl = new Map(), moved = [];
    const sideOfPt = (p) => G.sideOf(L, p) * sgn;
    for (const s0 of scope) {
      const s = s0;
      if (flap.action !== 'fold') {
        const c = reflectShape(x.clone(s), L);
        if (flap.swap) swapSide(c);
        if (flap.action === 'mirror') { c.id = x.uid(); moved.push(c); } else keepRepl.set(s.id, [c]);
        continue;
      }
      if (s.type === 'polygon' && s.closed) {
        const keep = G.clipClosed(s.points, L, -sgn), mov = G.clipClosed(s.points, L, sgn);
        if (mov.length >= 3 && G.clipClosed(s.points, L, sgn).length && Math.abs(polyArea(mov)) > 1e-6) {
          if (keep.length >= 3 && Math.abs(polyArea(keep)) > 1e-6) keepRepl.set(s.id, [Object.assign(x.clone(s), { points: keep })]);
          else remove.add(s.id);
          const c = Object.assign(x.clone(s), { id: x.uid(), points: mov });
          reflectShape(c, L); if (flap.swap) swapSide(c);
          moved.push(c);
        }
      } else if (s.type === 'polygon') {
        const pieces = G.splitOpenByLine(s.points, L);
        if (!pieces.some(pc => pc.side === sgn)) continue;
        const keepS = [], mk = (pts) => { const o = Object.assign(x.clone(s), { id: x.uid(), points: pts }); return o; };
        for (const pc of pieces) {
          const o = mk(pc.pts);
          if (pc.side === sgn) moved.push(reflectShape(o, L)); else keepS.push(o);
        }
        keepRepl.set(s.id, keepS);
      } else if (G.isCurve(s)) {
        const ts = G.curveLineParams(s, L);
        const parts = G.splitShape(x.clone(s), ts);
        const keepS = [];
        let any = false;
        for (const p of parts) {
          const m = G.shapePoint(p, 0.5);
          if (sideOfPt(m) > 1e-9) { p.id = x.uid(); moved.push(reflectShape(p, L)); any = true; }
          else { p.id = p.id || x.uid(); keepS.push(p); }
        }
        if (any) keepRepl.set(s.id, keepS.map(p => (p.id ? p : Object.assign(p, { id: x.uid() }))));
      } else {
        const c = { x: s.x, y: s.y };
        if (sideOfPt(c) > 1e-9) { remove.add(s.id); moved.push(reflectShape(Object.assign(x.clone(s), { id: x.uid() }), L)); }
      }
    }
    return { remove, keepRepl, moved };
  }
  // riquadro del passo che contiene il punto (il più piccolo, se annidati)
  function frameAt(x, p) {
    let best = null;
    for (const f of x.page().shapes) {
      if (f.type !== 'frame' || p.x < f.p.x || p.x > f.p.x + f.w || p.y < f.p.y || p.y > f.p.y + f.h) continue;
      if (!best || f.w * f.h < best.w * best.h) best = f;
    }
    return best;
  }
  function frameContains(fr, s) {
    if (s.type === 'frame') return false;
    const b = R.shapeBBox(s), c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    return c.x >= fr.p.x && c.x <= fr.p.x + fr.w && c.y >= fr.p.y && c.y <= fr.p.y + fr.h;
  }
  const frameName = (x, fr) => { const o = R.framesInOrder(x.st.doc).find(e => e.s.id === fr.id); return o ? `riquadro ${o.n}` : 'riquadro'; };
  function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].x * q.y - q.x * p[i].y; } return a / 2; }
  function flapSide(d, raw) { const v = G.sideOf(d.L, raw); return v >= 0 ? 1 : -1; }
  register({
    id: 'flap', label: 'Piega lembo', key: 'F', keepSel: true,
    icon: '<path d="M3 3 L21 3 L21 21 L3 21 Z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3 21 L21 3" stroke="#2f6fde" stroke-width="1.6" stroke-dasharray="3 2"/><path d="M3 3 L21 3 L3 21 Z" fill="#9cc3e6" stroke="currentColor" stroke-width="1"/>',
    hint: 'Piega un lembo: clic sulla linea di piega, poi clic dentro il lembo (si evidenzia l\'area chiusa dal bordo della carta e dalla piega). Agisce solo sul riquadro del passo in cui si trova la piega (e, se c\'è, sulla selezione al suo interno).',
    options: (x) => `<h3>Piega il lembo</h3>` + seg3('flap-act', [['fold', 'Piega', 'Taglia lungo la piega e ribalta la parte scelta'], ['mirror', 'Copia', 'Aggiunge una copia specchiata'], ['move', 'Ribalta', 'Specchia gli oggetti senza tagliarli']], flap.action, 'fact') +
      (flap.action === 'fold' ? `<h3 style="margin-top:8px">Parte da piegare</h3>` + seg3('flap-part', [['region', 'Regione', 'Solo l\'area chiusa dal bordo della carta e dalla piega, dove clicchi'], ['side', 'Tutto il lato', 'Tutto ciò che sta da quella parte della piega']], flap.part, 'fpart') : '') +
      `<label class="check"><input type="checkbox" data-opt="fswap" ${flap.swap ? 'checked' : ''}> Inverti lato bianco / colorato</label>
      <p class="hint">Oggetti interessati: ${x.st.sel.size ? `<b>${x.st.sel.size} selezionati</b>, ` : ''}solo quelli del <b>riquadro del passo</b> in cui si trova la piega (tutta la pagina se non è in un riquadro). 1) clic sulla piega (linea o lato)  2) clic ${flap.action === 'fold' && flap.part === 'region' ? 'dentro il lembo: si evidenzia l\'area chiusa dal bordo della carta (poligoni e linee "Bordo carta") e dalla piega; con oggetti selezionati si piegano solo quelli' : 'dalla parte del lembo'}.</p>`,
    onClick: (x, b) => { if (b.dataset.fact) { flap.action = b.dataset.fact; return true; } if (b.dataset.fpart) { flap.part = b.dataset.fpart; return true; } },
    onInput: (x, el) => { if (el.dataset.opt === 'fswap') flap.swap = el.checked; },
    move: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'flap' ? x.st.drawing : (x.st.drawing = { tool: 'flap' });
      x.st.snapInfo = null;
      if (!d.L) { d.hover = pickAt('line', raw); d.plan = null; x.setMeasure('Scegli la linea di piega'); }
      else {
        d.side = flapSide(d, raw);
        d.plan = flapPlan(x, d.L, d.foldId, d.side, d.frame, raw);
        x.setMeasure(`${d.plan.region ? 'Regione evidenziata · ' : ''}${d.plan.moved.length + d.plan.keepRepl.size} oggetti interessati${d.frame ? ' nel ' + frameName(x, d.frame) : ''} · clic per confermare`);
      }
      x.renderOverlay();
    },
    down: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'flap' ? x.st.drawing : (x.st.drawing = { tool: 'flap' });
      if (!d.L) {
        const k = pickAt('line', raw);
        if (!k) return;
        d.L = k.L; d.foldId = k.id; d.fold = k; d.hover = null;
        d.frame = frameAt(x, k.q || raw) || frameAt(x, raw);
        return;
      }
      const plan = flapPlan(x, d.L, d.foldId, flapSide(d, raw), d.frame, raw);
      x.st.drawing = { tool: 'flap' };
      if (!plan.moved.length && !plan.keepRepl.size) { x.toast('Niente da piegare da quella parte'); x.renderOverlay(); return; }
      x.pushHistory();
      const pg = x.page(), out = [];
      for (const s of pg.shapes) {
        if (plan.remove.has(s.id)) continue;
        if (plan.keepRepl.has(s.id)) out.push(...plan.keepRepl.get(s.id));
        else out.push(s);
      }
      pg.shapes = out.concat(plan.moved);
      x.st.sel = new Set(plan.moved.map(s => s.id));
      x.invalidate(); x.renderAll();
      x.toast(flap.action === 'fold' ? 'Lembo piegato' : flap.action === 'mirror' ? 'Copia specchiata creata' : 'Oggetti ribaltati');
    },
    preview: (x, d, px, h) => {
      let o = '';
      if (!d.L) return d.hover ? drawPick(d.hover, px, h, true) : '';
      if (d.frame) { const f = d.frame, m = 1.5 * px; o += `<rect x="${f.p.x - m}" y="${f.p.y - m}" width="${f.w + 2 * m}" height="${f.h + 2 * m}" fill="#2f6fde" fill-opacity="0.04" stroke="#2f6fde" stroke-width="${2 * px}" stroke-dasharray="${6 * px} ${3 * px}" pointer-events="none"/>`; }
      if (d.plan && d.plan.region) o += `<polygon points="${d.plan.region.map(q => `${R.f(q.x)},${R.f(q.y)}`).join(' ')}" fill="#2f6fde" fill-opacity="0.28" stroke="#2f6fde" stroke-width="${2.5 * px}" pointer-events="none"/>`;
      o += drawPick(d.fold, px, h, false);
      if (d.plan) for (const s of d.plan.moved.concat(...d.plan.keepRepl.values())) {
        if (s.type === 'polygon' || G.isCurve(s)) o += `<path d="${R.pathD(s)}" fill="${s.type === 'polygon' && s.closed && s.fill && s.fill !== 'none' ? '#2f6fde' : 'none'}" fill-opacity="0.12" stroke="#2f6fde" stroke-opacity="0.7" stroke-width="${1.5 * px}" pointer-events="none"/>`;
        else o += h.dot({ x: s.x, y: s.y }, '#2f6fde');
      }
      return o;
    }
  });

  // ------------------------------------------------------------------
  // RIQUADRO DEL PASSO (S) e DETTAGLIO (Z)
  // ------------------------------------------------------------------
  register({
    id: 'frame', label: 'Riquadro', key: 'S',
    icon: '<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="6" y="11" font-size="7" font-weight="bold" fill="currentColor" font-family="Arial">1</text>',
    hint: 'Trascina per creare il riquadro di un passo: viene numerato automaticamente e ritaglia il proprio contenuto.',
    options: () => `<h3>Riquadri dei passi</h3><p class="hint">Trascina (o clicca due angoli) per creare un riquadro. La numerazione è automatica in tutto il documento (per pagina, dall'alto in basso e da sinistra a destra).</p>
      <div class="btn-row"><button data-cmd="framesFromLayout">Crea riquadri dalla griglia</button></div>`,
    onClick: (x, b) => { if (b.dataset.cmd) { x.runCmd(b.dataset.cmd); return false; } },
    move: (x, raw) => {
      const d = x.st.drawing;
      const r = x.resolvePoint(raw, null);
      x.st.snapInfo = r.snap;
      if (d && d.tool === 'frame') { d.p2 = r.p; x.setMeasure(`${x.fmt(Math.abs(d.p2.x - d.p1.x), 2)} × ${x.fmt(Math.abs(d.p2.y - d.p1.y), 2)} mm`); }
      x.renderOverlay();
    },
    down: (x, raw) => {
      const d = x.st.drawing;
      const r = x.resolvePoint(raw, null);
      if (!d || d.tool !== 'frame') { x.st.drawing = { tool: 'frame', p1: r.p, p2: r.p, downS: x.st.mouse.s }; return; }
      finishFrame(x);
    },
    up: (x) => { const d = x.st.drawing; if (d && d.tool === 'frame' && d.downS && x.screenDist(d.downS, x.st.mouse.s) > 5) finishFrame(x); else if (d) d.downS = null; },
    preview: (x, d, px) => {
      if (!d.p1) return '';
      const a = d.p1, b = d.p2;
      return `<rect x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(a.x - b.x)}" height="${Math.abs(a.y - b.y)}" fill="none" stroke="#000" stroke-width="0.3" pointer-events="none"/>`;
    }
  });
  function finishFrame(x) {
    const d = x.st.drawing; x.st.drawing = null;
    const w = Math.abs(d.p2.x - d.p1.x), h = Math.abs(d.p2.y - d.p1.y);
    if (w < 2 || h < 2) { x.renderOverlay(); return; }
    x.pushHistory();
    x.addShape(newFrame({ x: Math.min(d.p1.x, d.p2.x), y: Math.min(d.p1.y, d.p2.y) }, w, h), true);
    x.renderAll();
  }
  const newFrame = (p, w, h) => ({ type: 'frame', p, w, h, border: true, clip: true, numbered: true, color: '#000000', width: 0.3, radius: 1.5, numSize: 6, label: '' });

  const det = { zoom: 2.5 };
  register({
    id: 'detail', label: 'Dettaglio', key: 'Z',
    icon: '<circle cx="7" cy="15" r="3.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="16" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M9.5 12.5 L11.5 11" stroke="currentColor" stroke-width="1.2"/>',
    hint: 'Dettaglio ingrandito: 1) centro della zona  2) raggio  3) dove mostrare l\'ingrandimento.',
    options: () => `<h3>Dettaglio</h3><label class="row">Ingrandimento × <input type="number" data-opt="dzoom" min="1.1" step="0.5" value="${det.zoom}"></label>
      <p class="hint">Il cerchio ingrandito mostra il contenuto reale della pagina e si aggiorna da solo. Trascina le maniglie per regolarlo.</p>`,
    onInput: (x, el) => { if (el.dataset.opt === 'dzoom') det.zoom = Math.max(1.1, parseFloat(el.value) || 2.5); },
    move: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'detail' ? x.st.drawing : null;
      const r = x.resolvePoint(raw, null);
      x.st.snapInfo = r.snap;
      if (d) { if (d.stage === 1) d.sr = Math.max(1, G.dist(d.s, raw)); else d.t = raw; }
      x.renderOverlay();
    },
    down: (x, raw) => {
      const d = x.st.drawing && x.st.drawing.tool === 'detail' ? x.st.drawing : null;
      if (!d) { const r = x.resolvePoint(raw, null); x.st.drawing = { tool: 'detail', stage: 1, s: r.p, sr: 1 }; return; }
      if (d.stage === 1) { d.stage = 2; d.t = raw; return; }
      x.st.drawing = null;
      x.pushHistory();
      x.addShape({ type: 'detail', s: G.clone(d.s), sr: d.sr, t: G.clone(raw), tr: d.sr * det.zoom, color: '#000000', width: 0.35 }, true);
      x.setTool('select');
    },
    preview: (x, d, px, h) => {
      let o = `<circle cx="${d.s.x}" cy="${d.s.y}" r="${d.sr}" fill="none" stroke="#2f6fde" stroke-width="${1.5 * px}" pointer-events="none"/>`;
      if (d.stage === 2 && d.t) o += `<circle cx="${d.t.x}" cy="${d.t.y}" r="${d.sr * det.zoom}" fill="none" stroke="#2f6fde" stroke-width="${1.5 * px}" stroke-dasharray="${4 * px} ${3 * px}" pointer-events="none"/>`;
      return o;
    }
  });

  // ------------------------------------------------------------------
  // Griglie di piega sui quadrilateri (guide agganciabili, non esportate)
  // ------------------------------------------------------------------
  ext.gridSegments = (s) => {
    if (s.type !== 'polygon' || !s.closed || s.points.length !== 4 || !s.grid) return [];
    const g = s.grid, [A, B, C, D] = s.points, out = [];
    const P = (u, v) => G.lerp(G.lerp(A, B, u), G.lerp(D, C, u), v);
    const n = Math.max(0, Math.min(64, Math.round(g.n || 0)));
    if (n >= 2) {
      for (let i = 1; i < n; i++) { out.push([P(i / n, 0), P(i / n, 1)]); out.push([P(0, i / n), P(1, i / n)]); }
      if (g.diag) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        out.push([P(i / n, j / n), P((i + 1) / n, (j + 1) / n)]);
        out.push([P((i + 1) / n, j / n), P(i / n, (j + 1) / n)]);
      }
    }
    if (g.rays) {
      const edges = [[A, B], [B, C], [C, D], [D, A]];
      const hit = (o, d) => { let best = null; for (const [a, b] of edges) { const h = G.raySegIntersect(o, d, a, b); if (h && h.t > 1e-6 && (!best || h.t < best.t)) best = h; } return best; };
      const inside = G.norm(G.sub(G.lerp(A, C, 0.5), A));
      void inside;
      const centroid = { x: (A.x + B.x + C.x + D.x) / 4, y: (A.y + B.y + C.y + D.y) / 4 };
      const fan = (o, baseDir) => {
        for (let k = 1; k < 8; k++) {
          for (const sg of [1, -1]) {
            const d = G.dirFromDisp(G.dispAngleOfVec(baseDir) + sg * k * 22.5);
            if (G.dot(d, G.sub(centroid, o)) <= 1e-9) continue;
            const h = hit(o, d);
            if (h) out.push([o, h.p]);
          }
        }
      };
      for (const [a, b] of edges) { fan(a, G.sub(b, a)); fan(G.lerp(a, b, 0.5), G.sub(b, a)); }
    }
    return out;
  };

  // ------------------------------------------------------------------
  // Verifica di piegabilità in piano (Maekawa e Kawasaki)
  // ------------------------------------------------------------------
  function creaseKind(s) {
    const st = s.style || {};
    if (st.arrowStart && st.arrowStart !== 'none') return null;
    if (st.arrowEnd && st.arrowEnd !== 'none') return null;
    if (st.dash === 'valley') return 'V';
    if (st.dash === 'mountain' || st.dash === 'mountain1') return 'M';
    if (st.preset === 'crease') return 'U';
    return null;
  }
  ext.cpCheck = (page) => {
    const segs = [], boundary = [];
    for (const s of page.shapes) {
      if (s.type === 'polygon' && s.closed) { const pl = G.shapePolyline(s); for (let i = 0; i < pl.length - 1; i++) boundary.push([pl[i], pl[i + 1]]); continue; }
      const k = (s.type === 'line' || s.type === 'polygon') ? creaseKind(s) : null;
      if (!k) continue;
      const pl = G.shapePolyline(s);
      for (let i = 0; i < pl.length - 1; i++) segs.push({ a: pl[i], b: pl[i + 1], k });
    }
    const cand = [];
    for (const sg of segs) cand.push(sg.a, sg.b);
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) { const r = G.segIntersect(segs[i].a, segs[i].b, segs[j].a, segs[j].b); if (r) cand.push(r.p); }
    const verts = [];
    for (const p of cand) if (!verts.some(v => G.dist(v, p) < 1e-4)) verts.push(p);
    const res = [];
    for (const v of verts) {
      if (boundary.some(([a, b]) => G.nearestOnSeg(v, a, b).d < 1e-4)) continue;
      const dirs = [];
      for (const sg of segs) {
        const r = G.nearestOnSeg(v, sg.a, sg.b);
        if (r.d > 1e-4) continue;
        if (G.dist(v, sg.a) > 1e-4) dirs.push({ ang: G.dispAngle(v, sg.a), k: sg.k });
        if (G.dist(v, sg.b) > 1e-4) dirs.push({ ang: G.dispAngle(v, sg.b), k: sg.k });
      }
      // direzioni coincidenti (pieghe sovrapposte) contano una volta
      const uniq = [];
      for (const d of dirs.sort((a, b) => a.ang - b.ang)) if (!uniq.some(u => G.angDiff(u.ang, d.ang) < 1e-3)) uniq.push(d);
      if (uniq.length < 2) { res.push({ p: v, ok: false, msg: 'piega che termina all\'interno della carta' }); continue; }
      if (uniq.length === 2 && Math.abs(G.angDiff(uniq[0].ang, uniq[1].ang) - 180) < 1e-3 && uniq[0].k === uniq[1].k) continue; // linea che prosegue
      const msgs = [];
      const n = uniq.length;
      if (n % 2) msgs.push(`numero dispari di pieghe (${n})`);
      else {
        let alt = 0;
        for (let i = 0; i < n; i++) { const a = uniq[i].ang, b = uniq[(i + 1) % n].ang; const sec = G.mod360(b - a); if (i % 2 === 0) alt += sec; }
        if (Math.abs(alt - 180) > 0.01) msgs.push(`Kawasaki: somma angoli alterni ${Math.round(alt * 100) / 100}° invece di 180°`);
      }
      const M = uniq.filter(d => d.k === 'M').length, V = uniq.filter(d => d.k === 'V').length;
      if (!uniq.some(d => d.k === 'U') && Math.abs(M - V) !== 2) msgs.push(`Maekawa: monte ${M}, valle ${V} (la differenza deve essere 2)`);
      res.push({ p: v, ok: !msgs.length, msg: msgs.join('; ') || `${n} pieghe, ok` });
    }
    return res;
  };
  ext.overlays.push((x, px) => {
    if (!x.st.cpCheck) return '';
    const res = ext.cpCheck(x.page());
    let o = '';
    for (const r of res) {
      const c = r.ok ? '#2e7d32' : '#d0342c';
      o += `<circle cx="${r.p.x}" cy="${r.p.y}" r="${7 * px}" fill="${c}" fill-opacity="0.18" stroke="${c}" stroke-width="${2 * px}" pointer-events="none"><title>${R.esc(r.msg)}</title></circle>`;
      if (!r.ok) o += label(r.p, r.msg, px, c);
    }
    return o;
  });

  // ------------------------------------------------------------------
  // Comandi
  // ------------------------------------------------------------------
  const SWAPDASH = { valley: 'mountain', mountain: 'valley', mountain1: 'valley' };
  const SWAPHEAD = { valley: 'mountain', mountain: 'valley' };
  const SWAPPRESET = { valley: 'mountain', mountain: 'valley', arrowValley: 'arrowMountain', arrowMountain: 'arrowValley' };
  ext.cmds.invertVM = () => {
    const x = X(), sel = x.selectedShapes().filter(s => s.style);
    if (!sel.length) { x.toast('Seleziona le pieghe da invertire'); return; }
    x.pushHistory();
    let n = 0;
    for (const s of sel) {
      const st = s.style, before = JSON.stringify(st);
      if (SWAPDASH[st.dash]) st.dash = SWAPDASH[st.dash];
      if (SWAPHEAD[st.arrowStart]) st.arrowStart = SWAPHEAD[st.arrowStart];
      if (SWAPHEAD[st.arrowEnd]) st.arrowEnd = SWAPHEAD[st.arrowEnd];
      if (SWAPPRESET[st.preset]) st.preset = SWAPPRESET[st.preset];
      if (JSON.stringify(st) !== before) n++;
    }
    x.renderCanvas(); x.renderProps(); x.scheduleThumbs();
    x.toast(n ? `Invertite ${n} pieghe (valle ↔ monte)` : 'Nessuna piega a valle o a monte nella selezione');
  };
  // ------------------------------------------------------------------
  // AREA OMBREGGIATA (A): riempimento a linee, con o senza contorno
  // ------------------------------------------------------------------
  const area = { mode: 'region', angle: 45, spacing: 1.5, width: 0.15, color: '#000000', cross: false, outline: false, under: 'none' };
  function areaSegs(x, at) {
    const fr = frameAt(x, at), segs = [];
    for (const s of x.page().shapes) {
      if (fr && !frameContains(fr, s)) continue;
      if (!(G.isCurve(s) || s.type === 'polygon' || s.type === 'circle')) continue;
      const pl = G.shapePolyline(s, 48);
      for (let i = 0; i < pl.length - 1; i++) if (G.dist(pl[i], pl[i + 1]) > 1e-9) segs.push([pl[i], pl[i + 1]]);
    }
    return segs;
  }
  function areaShape(x, pts) {
    return {
      type: 'polygon', closed: true, points: pts.map(G.clone), fill: area.under === 'white' ? '#ffffff' : 'none', outline: area.outline,
      style: R.makeStyle('edge'), shade: { angle: area.angle, spacing: area.spacing, width: area.width, color: area.color, cross: area.cross }
    };
  }
  function addArea(x, pts) {
    x.pushHistory();
    const o = areaShape(x, pts); o.id = x.uid();
    // l'area va sotto le linee: subito dopo la carta (poligoni chiusi pieni), prima del resto
    const sh = x.page().shapes;
    let at = 0; sh.forEach((s, i) => { if (s.type === 'polygon' && s.closed && !s.shade && s.fill && s.fill !== 'none') at = i + 1; });
    sh.splice(at, 0, o);
    x.invalidate(); x.renderAll();
  }
  register({
    id: 'area', label: 'Area', key: 'A',
    icon: '<path d="M4 6 L20 4 L18 20 L5 17 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 1.5"/><path d="M6 15 L15 6 M8 18 L18 8 M5 11 L11 5 M12 18.5 L18.5 12" stroke="currentColor" stroke-width="1.2"/>',
    hint: 'Area ombreggiata: clic dentro un\'area chiusa da linee (Regione) oppure disegna il contorno punto per punto (Contorno; clic sul primo punto o doppio clic per chiudere).',
    options: (x) => `<h3>Area ombreggiata</h3>` +
      seg3('area-mode', [['region', 'Regione', 'Clic dentro un\'area chiusa da linee'], ['draw', 'Contorno', 'Disegna il contorno punto per punto']], area.mode, 'amode') +
      `<div class="row"><label>Angolo (°)</label><input type="number" data-opt="aangle" value="${area.angle}" step="7.5"></div>
      <div class="chips">${[0, 22.5, 45, 67.5, 90, 135].map(a => `<button data-aang="${a}" class="${area.angle === a ? 'on' : ''}">${a}°</button>`).join('')}</div>
      <div class="row"><label>Passo (mm)</label><input type="number" data-opt="aspacing" value="${area.spacing}" step="0.25" min="0.2"></div>
      <div class="row"><label>Spessore (mm)</label><input type="number" data-opt="awidth" value="${area.width}" step="0.05" min="0.02"></div>
      <div class="row"><label>Colore</label><input type="color" data-opt="acolor" value="${area.color}"></div>
      <label class="check"><input type="checkbox" data-opt="across" ${area.cross ? 'checked' : ''}> Incrociato</label>
      <label class="check"><input type="checkbox" data-opt="aoutline" ${area.outline ? 'checked' : ''}> Con contorno</label>
      <label class="check"><input type="checkbox" data-opt="aunder" ${area.under === 'white' ? 'checked' : ''}> Fondo bianco (copre ciò che sta sotto)</label>
      <p class="hint">${area.mode === 'region' ? 'Passa sopra il disegno: si evidenzia l\'area chiusa dalle linee; clic per ombreggiarla.' : 'Clic per aggiungere i punti; clic sul primo punto (o doppio clic) per chiudere. Esc annulla.'} Dopo, i parametri si cambiano nelle proprietà dell'area.</p>`,
    onClick: (x, b) => {
      if (b.dataset.amode) { area.mode = b.dataset.amode; x.st.drawing = null; return true; }
      if (b.dataset.aang) { area.angle = parseFloat(b.dataset.aang); return true; }
    },
    onInput: (x, el) => {
      const o = el.dataset.opt, v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? parseFloat(el.value) : el.value;
      if (o === 'aangle' && isFinite(v)) area.angle = v;
      else if (o === 'aspacing' && v > 0) area.spacing = v;
      else if (o === 'awidth' && v > 0) area.width = v;
      else if (o === 'acolor') area.color = v;
      else if (o === 'across') area.cross = v;
      else if (o === 'aoutline') area.outline = v;
      else if (o === 'aunder') area.under = v ? 'white' : 'none';
    },
    move: (x, raw) => {
      if (area.mode === 'region') {
        x.st.snapInfo = null;
        const F = faceAt(areaSegs(x, raw), raw);
        x.st.drawing = { tool: 'area', face: F };
        x.setMeasure(F ? `Area ${x.fmt(Math.abs(polyArea(F)), 1)} mm² · clic per ombreggiare` : 'Nessuna area chiusa qui');
      } else {
        const d = x.st.drawing && x.st.drawing.tool === 'area' && x.st.drawing.pts ? x.st.drawing : null;
        const r = x.resolvePoint(raw, d ? d.pts[d.pts.length - 1] : null); x.st.snapInfo = r.snap;
        if (d) d.cur = r.p;
      }
      x.renderOverlay();
    },
    down: (x, raw) => {
      if (area.mode === 'region') {
        const F = faceAt(areaSegs(x, raw), raw);
        if (!F) { x.toast('Nessuna area chiusa qui: chiudi il contorno con delle linee, o usa "Contorno"'); return; }
        addArea(x, F); x.st.drawing = { tool: 'area', face: null };
        x.toast('Area ombreggiata');
        return;
      }
      const r = x.resolvePoint(raw, null);
      let d = x.st.drawing && x.st.drawing.tool === 'area' && x.st.drawing.pts ? x.st.drawing : null;
      if (!d) { x.st.drawing = { tool: 'area', pts: [r.p], cur: r.p }; return; }
      const first = d.pts[0];
      const closeIt = d.pts.length >= 3 && x.screenDist(x.worldToScreen(r.p), x.worldToScreen(first)) < 10;
      const last = d.pts[d.pts.length - 1];
      if (closeIt || (d.pts.length >= 3 && x.screenDist(x.worldToScreen(r.p), x.worldToScreen(last)) < 4)) {
        x.st.drawing = null; addArea(x, d.pts); x.toast('Area ombreggiata'); return;
      }
      d.pts.push(r.p);
    },
    preview: (x, d, px, h) => {
      const ring = d.face || (d.pts ? d.pts.concat([d.cur]) : null);
      if (!ring || ring.length < 2) return '';
      let o = '';
      if (ring.length >= 3) {
        const sd = R.shadeD(ring, { angle: area.angle, spacing: area.spacing, cross: area.cross });
        o += `<polygon points="${ring.map(q => `${R.f(q.x)},${R.f(q.y)}`).join(' ')}" fill="#2f6fde" fill-opacity="0.10" stroke="none" pointer-events="none"/>`;
        if (sd) o += `<path d="${sd}" stroke="${area.color}" stroke-width="${area.width}" fill="none" pointer-events="none"/>`;
      }
      o += `<polyline points="${ring.map(q => `${R.f(q.x)},${R.f(q.y)}`).join(' ')}${d.face ? ` ${R.f(ring[0].x)},${R.f(ring[0].y)}` : ''}" fill="none" stroke="#2f6fde" stroke-width="${2 * px}" stroke-dasharray="${4 * px} ${3 * px}" pointer-events="none"/>`;
      if (d.pts) o += d.pts.map(q => h.dot(q)).join('');
      return o;
    }
  });

  // ------------------------------------------------------------------
  // PROSPETTIVA (W): deforma la selezione spostando i 4 angoli del suo riquadro
  // ------------------------------------------------------------------
  const persp = { amount: 30 };
  // omografia che porta i 4 punti src nei 4 punti dst
  function homography(src, dst) {
    const A = [], bv = [];
    for (let i = 0; i < 4; i++) {
      const { x, y } = src[i], u = dst[i].x, v = dst[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); bv.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); bv.push(v);
    }
    const n = 8;
    for (let c = 0; c < n; c++) {
      let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-12) return null;
      [A[c], A[piv]] = [A[piv], A[c]]; [bv[c], bv[piv]] = [bv[piv], bv[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < n; j++) A[r][j] -= k * A[c][j]; bv[r] -= k * bv[c]; }
    }
    const h = bv.map((v, i) => v / A[i][i]);
    return (p) => { const w = h[6] * p.x + h[7] * p.y + 1; return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w }; };
  }
  function perspShape(x, s, H) {
    const c = x.clone(s);
    if (s.type === 'arc') { const pts = G.shapePolyline(s, 48).map(H); const o = Object.assign(c, { type: 'polygon', closed: false, points: pts }); delete o.p1; delete o.p2; delete o.bulge; return o; }
    if (s.type === 'circle') { const pts = G.shapePolyline(s, 96).slice(0, -1).map(H); const o = Object.assign(c, { type: 'polygon', closed: true, points: pts }); delete o.c; delete o.r; return o; }
    if (s.type === 'symbol' || s.type === 'text') {
      const p = { x: s.x, y: s.y }, q = H(p), e = 1, k = Math.sqrt(Math.abs(G.cross(G.sub(H({ x: p.x + e, y: p.y }), q), G.sub(H({ x: p.x, y: p.y + e }), q))));
      c.x = q.x; c.y = q.y;
      if (s.type === 'symbol') c.scale = x.fmt((s.scale || 1) * k, 4); else c.size = x.fmt((s.size || 5) * k, 3);
      return c;
    }
    if (['frame', 'detail', 'image'].includes(s.type)) return c;
    G.mapShapePoints(c, H);
    return c;
  }
  function perspState(x) {
    const d = x.st.drawing;
    const ids = [...x.st.sel].sort().join(',');
    if (d && d.tool === 'persp' && d.ids === ids) return d;
    const sel = x.selectedShapes().filter(s => !['frame', 'detail', 'image'].includes(s.type));
    if (!sel.length) { x.st.drawing = null; return null; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of sel) { const b = R.shapeBBox(s); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    if (x1 - x0 < 1e-6) x1 = x0 + 1; if (y1 - y0 < 1e-6) y1 = y0 + 1;
    const src = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    x.st.drawing = { tool: 'persp', ids, src, dst: src.map(G.clone), drag: -1 };
    return x.st.drawing;
  }
  function perspPreset(x, kind) {
    const d = perspState(x); if (!d) return;
    const [a, b, c, e] = d.src, w = b.x - a.x, h = e.y - a.y, k = persp.amount / 100;
    const dst = d.src.map(G.clone);
    if (kind === 'back') { dst[0].x += w * k / 2; dst[1].x -= w * k / 2; dst[0].y += h * k / 2; dst[1].y += h * k / 2; }
    if (kind === 'front') { dst[3].x += w * k / 2; dst[2].x -= w * k / 2; dst[3].y -= h * k / 2; dst[2].y -= h * k / 2; }
    if (kind === 'left') { dst[0].y += h * k / 2; dst[3].y -= h * k / 2; dst[0].x += w * k / 2; dst[3].x += w * k / 2; }
    if (kind === 'right') { dst[1].y += h * k / 2; dst[2].y -= h * k / 2; dst[1].x -= w * k / 2; dst[2].x -= w * k / 2; }
    d.dst = dst;
  }
  function perspApply(x) {
    const d = perspState(x); if (!d) { x.toast('Seleziona prima gli oggetti da mettere in prospettiva'); return; }
    if (d.dst.every((q, i) => G.dist(q, d.src[i]) < 1e-9)) { x.toast('Sposta gli angoli o scegli un\'inclinazione'); return; }
    const H = homography(d.src, d.dst); if (!H) { x.toast('Angoli non validi'); return; }
    x.pushHistory();
    const pg = x.page(), ids = new Set(d.ids.split(','));
    pg.shapes = pg.shapes.map(s => ids.has(String(s.id)) ? perspShape(x, s, H) : s);
    x.st.drawing = null;
    x.invalidate(); x.renderAll();
    x.toast('Prospettiva applicata');
  }
  register({
    id: 'persp', label: 'Prospettiva', key: 'W', keepSel: true,
    icon: '<path d="M7 5 L17 5 L21 19 L3 19 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 5 L12 19 M5 12 L19 12" stroke="currentColor" stroke-width="1" stroke-dasharray="2 1.5"/><circle cx="7" cy="5" r="1.7" fill="#2f6fde"/><circle cx="17" cy="5" r="1.7" fill="#2f6fde"/>',
    hint: 'Prospettiva: seleziona gli oggetti, poi trascina i 4 angoli del riquadro (o scegli un\'inclinazione) e premi Applica o Invio. Esc annulla.',
    options: (x) => {
      const d = perspState(x);
      return `<h3>Prospettiva</h3>` + (d ? `<p class="hint">Trascina i 4 angoli blu del riquadro della selezione, oppure:</p>
        <div class="row"><label>Inclinazione (%)</label><input type="number" data-opt="pamount" value="${persp.amount}" min="1" max="90" step="5"></div>
        <div class="btn-row"><button data-pp="back" title="Il lato in alto si allontana">⏶ Indietro</button><button data-pp="front" title="Il lato in basso si allontana">⏷ Avanti</button></div>
        <div class="btn-row"><button data-pp="left" title="Il lato sinistro si allontana">⏴ Sinistra</button><button data-pp="right" title="Il lato destro si allontana">⏵ Destra</button></div>
        <div class="btn-row"><button data-pp="reset">Ripristina</button><button data-pp="apply" class="primary">Applica</button></div>
        <p class="hint">Archi e cerchi diventano spezzate; simboli e testi seguono la posizione e la dimensione.</p>`
        : '<p class="hint">Seleziona prima gli oggetti (strumento Seleziona), poi torna qui.</p>');
    },
    onClick: (x, b) => {
      const k = b.dataset.pp; if (!k) return;
      if (k === 'apply') { perspApply(x); return true; }
      const d = perspState(x); if (!d) return true;
      if (k === 'reset') d.dst = d.src.map(G.clone); else perspPreset(x, k);
      x.renderOverlay(); return true;
    },
    onInput: (x, el) => { if (el.dataset.opt === 'pamount') { const v = parseFloat(el.value); if (v > 0 && v < 100) persp.amount = v; } },
    enter: (x) => perspApply(x),
    move: (x, raw) => {
      const d = perspState(x); if (!d) return;
      if (d.drag >= 0) { const r = x.resolvePoint(raw, null); d.dst[d.drag] = r.p; x.st.snapInfo = r.snap; }
      x.renderOverlay();
    },
    down: (x, raw) => {
      const d = perspState(x); if (!d) { x.toast('Seleziona prima gli oggetti'); return; }
      const tol = (x.st.touch ? 26 : 12);
      let bi = -1, bd = Infinity;
      d.dst.forEach((q, i) => { const dd = x.screenDist(x.worldToScreen(q), x.worldToScreen(raw)); if (dd < bd) { bd = dd; bi = i; } });
      d.drag = bd < tol ? bi : -1;
    },
    up: (x) => { const d = x.st.drawing; if (d && d.tool === 'persp') { d.drag = -1; x.st.snapInfo = null; x.renderOverlay(); } },
    preview: (x, d, px, h) => {
      if (!d.dst) return '';
      const H = homography(d.src, d.dst);
      let o = '';
      if (H) for (const s of x.selectedShapes()) o += h.pv(perspShape(x, s, H));
      o += `<polygon points="${d.dst.map(q => `${R.f(q.x)},${R.f(q.y)}`).join(' ')}" fill="#2f6fde" fill-opacity="0.05" stroke="#2f6fde" stroke-width="${1.5 * px}" stroke-dasharray="${5 * px} ${3 * px}" pointer-events="none"/>`;
      const hr = (x.st.touch ? 9 : 5) * px;
      d.dst.forEach(q => { o += `<circle cx="${R.f(q.x)}" cy="${R.f(q.y)}" r="${hr}" fill="#2f6fde" stroke="#fff" stroke-width="${px}" pointer-events="none"/>`; });
      return o;
    }
  });

  // ------------------------------------------------------------------
  // RITAGLIA DENTRO IL CERCHIO: taglia lungo il cerchio e tiene solo la parte interna
  // ------------------------------------------------------------------
  function circleParams(s, C) {
    // parametri dove la curva attraversa il cerchio (campionamento + bisezione)
    const g = (t) => G.dist(G.shapePoint(s, t), C.c) - C.r, N = 256, out = [];
    let t0 = 0, g0 = g(0);
    for (let i = 1; i <= N; i++) {
      const t1 = i / N, g1 = g(t1);
      if (g0 === 0) out.push(t0);
      else if (g0 * g1 < 0) {
        let a = t0, b = t1, ga = g0;
        for (let k = 0; k < 50; k++) { const m = (a + b) / 2, gm = g(m); if (ga * gm <= 0) b = m; else { a = m; ga = gm; } }
        out.push((a + b) / 2);
      }
      t0 = t1; g0 = g1;
    }
    return out.filter(t => t > 1e-7 && t < 1 - 1e-7);
  }
  function circleArcParams(s, C) {
    // archi di un altro cerchio: angoli d'intersezione
    const d = G.dist(s.c, C.c);
    if (d >= s.r + C.r || d <= Math.abs(s.r - C.r) || d < 1e-9) return null;
    const a = (s.r * s.r - C.r * C.r + d * d) / (2 * d), base = Math.atan2(C.c.y - s.c.y, C.c.x - s.c.x), h = Math.acos(Math.max(-1, Math.min(1, a / s.r)));
    return [base - h, base + h];
  }
  ext.cmds.clipCircle = () => {
    const x = X(), sel = x.selectedShapes();
    const circles = sel.filter(s => s.type === 'circle');
    if (!circles.length) { x.toast('Seleziona un cerchio'); return; }
    // il cerchio di taglio è l'ultimo selezionato tra i cerchi (di solito l'unico)
    const C = circles[circles.length - 1];
    const inside = (p) => G.dist(p, C.c) <= C.r + 1e-7;
    const fr = x.page().shapes.find(f => f.type === 'frame' && frameContains(f, C));
    let targets = sel.length > 1 ? sel.filter(s => s !== C) : x.page().shapes.filter(s => s !== C && (fr ? frameContains(fr, s) : true));
    targets = targets.filter(s => !['frame', 'detail', 'image'].includes(s.type));
    if (!targets.length) { x.toast('Niente da ritagliare'); return; }
    // poligono che approssima il cerchio (convesso, orientato), per ritagliare la carta
    const N = 128, cp = [];
    for (let i = 0; i < N; i++) { const a = 2 * Math.PI * i / N; cp.push({ x: C.c.x + C.r * Math.cos(a), y: C.c.y + C.r * Math.sin(a) }); }
    const repl = new Map();
    let changed = 0;
    for (const s of targets) {
      if (s.type === 'polygon' && s.closed) {
        if (s.points.every(inside)) continue;
        let pts = s.points;
        for (let i = 0; i < N && pts.length >= 3; i++) {
          const L = G.lineThrough(cp[i], cp[(i + 1) % N]);
          pts = G.clipClosed(pts, L, G.sideOf(L, C.c) > 0 ? 1 : -1);
        }
        const o = Object.assign(x.clone(s), { points: pts }); delete o.grid;
        repl.set(s.id, pts.length >= 3 && Math.abs(polyArea(pts)) > 1e-6 ? [o] : []); changed++;
      } else if (G.isCurve(s)) {
        const ts = circleParams(s, C);
        if (!ts.length) { if (!inside(G.shapePoint(s, 0.5))) { repl.set(s.id, []); changed++; } continue; }
        const keep = G.splitShape(x.clone(s), ts).filter(p => inside(G.shapePoint(p, 0.5))).map(p => Object.assign(p, { id: x.uid() }));
        repl.set(s.id, keep); changed++;
      } else if (s.type === 'polygon') {
        const groups = [];
        for (let i = 0; i < s.points.length - 1; i++) {
          const seg = { type: 'line', p1: s.points[i], p2: s.points[i + 1] };
          for (const p of G.splitShape(JSON.parse(JSON.stringify(seg)), circleParams(seg, C))) {
            if (!inside(G.shapePoint(p, 0.5))) { groups.push(null); continue; }
            const g = groups[groups.length - 1];
            if (g && G.dist(g[g.length - 1], p.p1) < 1e-7) g.push(p.p2); else groups.push([p.p1, p.p2]);
          }
        }
        const keep = groups.filter(Boolean).map(g => Object.assign(x.clone(s), { id: x.uid(), points: g, closed: false }));
        if (keep.length === 1 && keep[0].points.length === s.points.length) continue;
        repl.set(s.id, keep); changed++;
      } else if (s.type === 'circle') {
        if (G.dist(s.c, C.c) + s.r <= C.r + 1e-7) continue;
        const ang = circleArcParams(s, C);
        if (!ang) { if (G.dist(s.c, C.c) + C.r > s.r + 1e-7 || !inside(s.c)) { repl.set(s.id, []); changed++; } continue; }
        // la parte del cerchio interna a C, come arco
        const P = (a) => ({ x: s.c.x + s.r * Math.cos(a), y: s.c.y + s.r * Math.sin(a) });
        let [a0, a1] = ang; if (!inside(P((a0 + a1) / 2))) a1 -= 2 * Math.PI;
        const arc = { type: 'arc', id: x.uid(), p1: P(a0), p2: P(a1), bulge: 0, style: x.clone(s.style || R.makeStyle('edge')) };
        arc.bulge = G.bulgeFromPoint(arc.p1, arc.p2, P((a0 + a1) / 2));
        repl.set(s.id, [arc]); changed++;
      } else if (s.type === 'dim') {
        const kp = G.shapeKeyPoints(s);
        if (!kp.every(inside)) { repl.set(s.id, []); changed++; }
      } else if (s.x != null && !inside({ x: s.x, y: s.y })) { repl.set(s.id, []); changed++; }
    }
    if (!changed) { x.toast('Tutto è già dentro il cerchio'); return; }
    x.pushHistory();
    const pg = x.page(), out = [];
    for (const s of pg.shapes) { if (repl.has(s.id)) out.push(...repl.get(s.id)); else out.push(s); }
    pg.shapes = out;
    x.st.sel = new Set([C.id]);
    x.invalidate(); x.renderAll();
    x.toast(`Ritagliati ${changed} oggetti dentro il cerchio`);
  };

  ext.cmds.invertSide = () => {
    const x = X(), sel = x.selectedShapes().filter(s => s.type === 'polygon' && s.closed);
    if (!sel.length) { x.toast('Seleziona una o più forme di carta'); return; }
    x.pushHistory();
    sel.forEach(swapSide);
    x.renderCanvas(); x.renderProps(); x.scheduleThumbs();
  };
  ext.cmds.cpCheck = () => {
    const x = X();
    x.st.cpCheck = !x.st.cpCheck;
    if (x.st.cpCheck) {
      const r = ext.cpCheck(x.page()), bad = r.filter(q => !q.ok).length;
      x.toast(r.length ? (bad ? `Verifica: ${bad} vertici su ${r.length} non piegabili in piano` : `Verifica: tutti i ${r.length} vertici interni sono piegabili in piano`) : 'Nessun vertice interno da verificare (servono pieghe a valle/monte)');
    }
    x.renderOverlay(); x.renderProps();
  };
  ext.cmds.framesFromLayout = () => {
    const x = X(), d = x.st.doc, L = d.settings.layout, W = d.page.width, H = d.page.height;
    const m = Number(L.margin) || 0, cols = Math.max(1, L.cols | 0), rows = Math.max(1, L.rows | 0), gap = 4;
    const cw = (W - 2 * m - (cols - 1) * gap) / cols, rh = (H - 2 * m - (rows - 1) * gap) / rows;
    x.pushHistory();
    const ids = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const s = x.addShape(newFrame({ x: m + i * (cw + gap), y: m + j * (rh + gap) }, cw, rh));
      ids.push(s.id);
    }
    x.st.sel = new Set(ids);
    x.renderAll();
    x.toast(`${ids.length} riquadri creati`);
  };
  // Copia il contenuto del riquadro selezionato nel riquadro successivo (anche su un'altra pagina)
  ext.cmds.copyToNextFrame = () => {
    const x = X(), fr = x.selectedShapes().find(s => s.type === 'frame');
    if (!fr) { x.toast('Seleziona un riquadro'); return; }
    const order = R.framesInOrder(x.st.doc);
    const i = order.findIndex(o => o.s.id === fr.id);
    if (i < 0 || i === order.length - 1) { x.toast('Non c\'è un riquadro successivo: creane uno'); return; }
    const next = order[i + 1];
    const inside = x.page().shapes.filter(s => frameContains(fr, s));
    if (!inside.length) { x.toast('Il riquadro è vuoto'); return; }
    x.pushHistory();
    const dx = next.s.p.x - fr.p.x, dy = next.s.p.y - fr.p.y;
    const copies = inside.map(s => { const c = x.clone(s); c.id = x.uid(); G.mapShapePoints(c, p => ({ x: p.x + dx, y: p.y + dy })); return c; });
    x.st.doc.pages[next.pi].shapes.push(...copies);
    if (next.pi !== x.st.pageIdx) x.gotoPage(next.pi);
    x.st.sel = new Set(copies.map(c => c.id));
    x.invalidate(); x.renderAll();
    x.toast(`Passo ${next.n}: copiati ${copies.length} oggetti`);
  };

  // ---------- Importazione ----------
  function readFileBrowser(accept, asDataUrl) {
    return new Promise((resolve) => {
      const fi = document.createElement('input');
      fi.type = 'file'; fi.accept = accept;
      fi.onchange = () => {
        const f = fi.files[0]; if (!f) return resolve(null);
        const rd = new FileReader();
        rd.onload = () => resolve({ name: f.name, data: rd.result });
        if (asDataUrl) rd.readAsDataURL(f); else rd.readAsText(f);
      };
      fi.click();
    });
  }
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' };
  ext.importImageData = (href) => new Promise((resolve) => {
    const x = X();
    const img = new Image();
    img.onload = () => {
      const W = x.st.doc.page.width, maxW = Math.min(120, W - 20), maxH = 120;
      const k = Math.min(maxW / (img.naturalWidth || 1), maxH / (img.naturalHeight || 1));
      const w = (img.naturalWidth || 100) * k, h = (img.naturalHeight || 100) * k;
      x.pushHistory();
      const s = x.addShape({ type: 'image', p: { x: (W - w) / 2, y: 20 }, w, h, href, opacity: 1 }, true);
      x.setTool('select'); x.st.sel = new Set([s.id]); x.renderAll();
      resolve(s);
    };
    img.onerror = () => { x.toast('Immagine non leggibile'); resolve(null); };
    img.src = href;
  });
  ext.cmds.importImage = async () => {
    const x = X();
    if (x.native && x.native.openBinary) {
      const r = await x.native.openBinary({ filters: [{ name: 'Immagini', extensions: Object.keys(MIME) }] });
      if (!r) return;
      const extn = r.path.split('.').pop().toLowerCase();
      await ext.importImageData(`data:${MIME[extn] || 'image/png'};base64,${r.base64}`);
    } else {
      const r = await readFileBrowser('image/*', true);
      if (r) await ext.importImageData(r.data);
    }
  };

  // Converte un documento SVG in forme dell'editor (unità convertite in mm)
  ext.svgToShapes = (text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new Error('SVG non valido');
    const toMM = (v) => {
      const m = /^\s*([\d.+-eE]+)\s*(mm|cm|in|pt|pc|px)?\s*$/.exec(v || '');
      if (!m) return null;
      const k = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96 }[m[2] || 'px'];
      return parseFloat(m[1]) * k;
    };
    const vb = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    const wmm = toMM(root.getAttribute('width')), hmm = toMM(root.getAttribute('height'));
    let scale = 25.4 / 96;
    if (vb.length === 4 && vb[2] > 0) scale = wmm ? wmm / vb[2] : (hmm ? hmm / vb[3] : 25.4 / 96);
    else if (wmm && parseFloat(root.getAttribute('width'))) scale = wmm / parseFloat(root.getAttribute('width'));
    // inserisce l'SVG nascosto per leggere trasformazioni e stili calcolati
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-10000px;top:-10000px;width:10px;height:10px;overflow:hidden;opacity:0;pointer-events:none';
    root.querySelectorAll('script, foreignObject, image, use, iframe, animate, set').forEach(el => el.remove());
    root.querySelectorAll('*').forEach(el => { for (const a of Array.from(el.attributes)) if (/^on/i.test(a.name)) el.removeAttribute(a.name); });
    const svgEl = document.importNode(root, true);
    if (vb.length === 4) { svgEl.setAttribute('width', vb[2]); svgEl.setAttribute('height', vb[3]); }
    svgEl.removeAttribute('style');
    host.appendChild(svgEl); document.body.appendChild(host);
    const out = [];
    try {
      const els = svgEl.querySelectorAll('line, polyline, polygon, rect, path, circle, ellipse, text');
      for (const el of els) {
        if (el.closest('defs, clipPath, mask, pattern, marker, symbol')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const m = el.getCTM();
        const T = (x, y) => { const p = m ? { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f } : { x, y }; return { x: p.x * scale, y: p.y * scale }; };
        const num = (a) => parseFloat(el.getAttribute(a)) || 0;
        const stroke = cs.stroke && cs.stroke !== 'none' ? cs.stroke : null;
        const fill = cs.fill && cs.fill !== 'none' && !/url\(/.test(cs.fill) ? cs.fill : null;
        const dashed = cs.strokeDasharray && cs.strokeDasharray !== 'none';
        const rgb = (c) => { const q = /rgba?\(([^)]+)\)/.exec(c || ''); return q ? q[1].split(',').map(Number) : [0, 0, 0]; };
        const hex = (c) => { const [r, g, b] = rgb(c); return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); };
        const styleFor = (closed) => {
          const [r, g, b] = rgb(stroke);
          let key;
          if (r > 150 && g < 110 && b < 110) key = 'mountain';           // rosso = monte (convenzione dei crease pattern)
          else if (b > 150 && r < 110) key = 'valley';                    // blu = valle
          else if (dashed) key = 'valley';
          else if (Math.abs(r - g) < 20 && Math.abs(g - b) < 20 && r > 90) key = 'crease';
          else key = closed ? 'edge' : 'crease';
          const st = R.makeStyle(key);
          if (key === 'crease' && r > 90) st.color = hex(stroke);
          const sw = parseFloat(cs.strokeWidth);
          if (sw > 0 && m && (el.closest('[stroke-width]') || /stroke-width/.test(el.getAttribute('style') || ''))) st.width = Math.max(0.1, Math.min(2, sw * scale * Math.hypot(m.a, m.b)));
          return st;
        };
        const fillOf = () => fill ? (hex(fill) === '#ffffff' ? '#ffffff' : hex(fill)) : 'none';
        const tag = el.nodeName.toLowerCase();
        const addPoly = (pts, closed) => {
          if (pts.length < 2) return;
          if (!closed && pts.length === 2) out.push({ type: 'line', p1: pts[0], p2: pts[1], style: styleFor(false) });
          else out.push({ type: 'polygon', points: pts, closed, fill: closed ? fillOf() : 'none', style: styleFor(closed) });
        };
        if (tag === 'line') addPoly([T(num('x1'), num('y1')), T(num('x2'), num('y2'))], false);
        else if (tag === 'polyline' || tag === 'polygon') {
          const v = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
          const pts = []; for (let i = 0; i + 1 < v.length; i += 2) pts.push(T(v[i], v[i + 1]));
          addPoly(pts, tag === 'polygon');
        } else if (tag === 'rect') {
          const x0 = num('x'), y0 = num('y'), w = num('width'), h = num('height');
          if (w > 0 && h > 0) addPoly([T(x0, y0), T(x0 + w, y0), T(x0 + w, y0 + h), T(x0, y0 + h)], true);
        } else if (tag === 'text') {
          const p = T(num('x'), num('y'));
          const fs = parseFloat(cs.fontSize) || 12;
          out.push({ type: 'text', x: p.x, y: p.y, text: el.textContent.trim(), size: Math.max(1, fs * scale * (m ? Math.hypot(m.a, m.b) : 1)), color: fill ? hex(fill) : '#000000', bold: /bold|[6-9]00/.test(cs.fontWeight), anchor: cs.textAnchor === 'middle' ? 'middle' : cs.textAnchor === 'end' ? 'end' : 'start' });
        } else {
          let d = el.getAttribute('d');
          if (tag === 'circle' || tag === 'ellipse') {
            const cx = num('cx'), cy = num('cy'), rx = tag === 'circle' ? num('r') : num('rx'), ry = tag === 'circle' ? num('r') : num('ry');
            d = `M ${cx + rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx} ${cy + ry} A ${rx} ${ry} 0 0 1 ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx} ${cy - ry} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy} Z`;
          }
          for (const sub of G.parseSvgPath(d || '')) {
            if (sub.segs.every(sg => sg.type === 'L')) {
              const pts = [T(sub.segs[0].a.x, sub.segs[0].a.y)].concat(sub.segs.map(sg => T(sg.b.x, sg.b.y)));
              if (sub.closed && pts.length > 2 && G.dist(pts[0], pts[pts.length - 1]) < 1e-9) pts.pop();
              addPoly(pts, sub.closed && pts.length >= 3);
            } else {
              for (const sg of sub.segs) {
                if (sg.type === 'L') { const a = T(sg.a.x, sg.a.y), b = T(sg.b.x, sg.b.y); if (G.dist(a, b) > 1e-9) out.push({ type: 'line', p1: a, p2: b, style: styleFor(false) }); }
                else out.push({ type: 'bezier', p1: T(sg.a.x, sg.a.y), c1: T(sg.c1.x, sg.c1.y), c2: T(sg.c2.x, sg.c2.y), p2: T(sg.b.x, sg.b.y), style: styleFor(sub.closed) });
              }
            }
          }
        }
      }
    } finally { host.remove(); }
    return out;
  };
  ext.importSvgText = (text) => {
    const x = X();
    let shapes;
    try { shapes = ext.svgToShapes(text); } catch (e) { x.toast('Importazione non riuscita: ' + e.message); return 0; }
    if (!shapes.length) { x.toast('Nessun elemento grafico trovato nel file'); return 0; }
    x.pushHistory();
    const ids = [];
    for (const s of shapes) { x.addShape(s); ids.push(s.id); }
    x.setTool('select');
    x.st.sel = new Set(ids);
    x.invalidate(); x.renderAll();
    x.toast(`Importati ${shapes.length} elementi`);
    return shapes.length;
  };
  ext.cmds.importSvg = async () => {
    const x = X();
    if (x.native) {
      const r = await x.native.openFile({ filters: [{ name: 'Immagine SVG', extensions: ['svg'] }] });
      if (r) ext.importSvgText(r.content);
    } else {
      const r = await readFileBrowser('.svg,image/svg+xml', false);
      if (r) ext.importSvgText(r.data);
    }
  };
  ext.cmds.importDialog = () => {
    const x = X();
    x.openModal(`<h2>Importa</h2>
      <label class="opt"><input type="radio" name="imp" value="image" checked><div><b>Immagine</b> (PNG, JPG, GIF, WebP)
        <small>Per esempio la foto del modello finito o un disegno da ricalcare. Si può rendere semitrasparente e portare sullo sfondo.</small></div></label>
      <label class="opt"><input type="radio" name="imp" value="svg"><div><b>Disegno SVG</b>
        <small>Linee, poligoni, curve e testi diventano oggetti modificabili. Nei crease pattern il rosso diventa monte e il blu valle.</small></div></label>
      <div class="actions"><button data-modal="cancel">Annulla</button><button class="accent" data-modal="ok">Scegli il file…</button></div>`,
      (ok) => { if (!ok) return; const v = (document.querySelector('#modal input[name=imp]:checked') || {}).value; x.closeModal(); (v === 'svg' ? ext.cmds.importSvg : ext.cmds.importImage)(); });
  };

  // ---------- Esportazione PNG ----------
  ext.pagePng = (pageIdx, dpi) => new Promise((resolve, reject) => {
    const x = X(), doc = x.st.doc;
    const svg = R.exportPage(doc, doc.pages[pageIdx]);
    const img = new Image();
    img.onload = () => {
      const w = Math.round(doc.page.width / 25.4 * dpi), h = Math.round(doc.page.height / 25.4 * dpi);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(cv.toDataURL('image/png').split(',')[1]);
    };
    img.onerror = () => reject(new Error('rendering non riuscito'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
  function b64ToBlob(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: 'image/png' }); }
  ext.cmds.exportPng = () => {
    const x = X(), n = x.st.doc.pages.length;
    x.openModal(`<h2>Esporta PNG</h2>
      <label class="opt"><input type="radio" name="png" value="current" checked><div><b>Pagina corrente</b><small>${R.esc(x.page().name || '')}</small></div></label>
      <label class="opt"><input type="radio" name="png" value="all"><div><b>Tutte le pagine (${n})</b><small>Un file PNG per pagina, in una cartella.</small></div></label>
      <label class="row">Risoluzione <select id="png-dpi"><option value="96">96 dpi (schermo)</option><option value="150" selected>150 dpi (web)</option><option value="300">300 dpi (stampa)</option><option value="600">600 dpi (alta qualità)</option></select></label>
      <div class="actions"><button data-modal="cancel">Annulla</button><button class="accent" data-modal="ok">Esporta PNG</button></div>`,
      async (ok) => {
        if (!ok) return;
        const all = (document.querySelector('#modal input[name=png]:checked') || {}).value === 'all';
        const dpi = Number(document.querySelector('#png-dpi').value) || 150;
        x.closeModal();
        try {
          x.toast('Creazione delle immagini…');
          const idxs = all ? x.st.doc.pages.map((_, i) => i) : [x.st.pageIdx];
          const files = [];
          for (const i of idxs) files.push({ name: all ? `${x.baseName()}-${String(i + 1).padStart(2, '0')}.png` : `${x.baseName()}-${x.safeName(x.page().name) || 'pagina'}.png`, content: await ext.pagePng(i, dpi), base64: true });
          if (x.native) {
            const p = all ? await x.native.saveFilesToFolder({ files }) : await x.native.saveBinary({ base64: files[0].content, defaultPath: files[0].name, filters: [{ name: 'Immagine PNG', extensions: ['png'] }] });
            if (p) x.toast(all ? `${files.length} immagini PNG salvate` : 'PNG esportato');
          } else files.forEach((f, k) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(b64ToBlob(f.content)); a.download = f.name; a.click(); }, k * 300));
        } catch (e) { x.toast('Errore: ' + e.message); }
      });
  };
})();
