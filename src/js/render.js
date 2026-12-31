// Rendering SVG delle forme ed esportazione.
(function () {
  const G = OD.G;
  const R = {};

  const f = (n) => {
    const v = Math.round(n * 1000) / 1000;
    return Object.is(v, -0) ? '0' : String(v);
  };
  R.f = f;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  R.esc = esc;

  // Tipi di tratto (lunghezze in mm, moltiplicate per la "scala tratteggi")
  R.DASHES = {
    solid: { label: 'Continua', pattern: null },
    valley: { label: 'Valle (tratteggio)', pattern: [3, 1.5] },
    mountain: { label: 'Monte (tratto-punto-punto)', pattern: [3, 1, 0.35, 1, 0.35, 1] },
    mountain1: { label: 'Monte (tratto-punto)', pattern: [3, 1, 0.35, 1] },
    xray: { label: 'Punteggiata (x-ray / nascosta)', pattern: [0.01, 1], round: true },
    dashed: { label: 'Tratteggio fine', pattern: [1.2, 0.8] }
  };

  R.ARROWS = {
    none: 'Nessuna',
    valley: 'Piena (valle)',
    mountain: 'Mezza aperta (monte)',
    open: 'Aperta (linee)',
    hollow: 'Vuota (apri / spingi)'
  };

  // Preset di stile per linee e curve
  R.PRESETS = {
    edge: { label: 'Bordo carta', color: '#000000', width: 0.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'none' },
    valley: { label: 'Piega a valle', color: '#000000', width: 0.35, dash: 'valley', arrowStart: 'none', arrowEnd: 'none' },
    mountain: { label: 'Piega a monte', color: '#000000', width: 0.35, dash: 'mountain', arrowStart: 'none', arrowEnd: 'none' },
    crease: { label: 'Piega segnata', color: '#000000', width: 0.2, dash: 'solid', arrowStart: 'none', arrowEnd: 'none' },
    xray: { label: 'X-ray / nascosta', color: '#000000', width: 0.35, dash: 'xray', arrowStart: 'none', arrowEnd: 'none' },
    arrowValley: { label: 'Freccia valle', color: '#000000', width: 0.35, dash: 'solid', arrowStart: 'none', arrowEnd: 'valley' },
    arrowMountain: { label: 'Freccia monte', color: '#000000', width: 0.35, dash: 'solid', arrowStart: 'none', arrowEnd: 'mountain' },
    arrowUnfold: { label: 'Freccia apri', color: '#000000', width: 0.35, dash: 'solid', arrowStart: 'none', arrowEnd: 'hollow' },
    guide: { label: 'Linea guida (grigia)', color: '#9a9a9a', width: 0.2, dash: 'dashed', arrowStart: 'none', arrowEnd: 'none' }
  };

  R.makeStyle = (presetKey) => {
    const p = R.PRESETS[presetKey] || R.PRESETS.valley;
    return { preset: presetKey, color: p.color, width: p.width, dash: p.dash, arrowStart: p.arrowStart, arrowEnd: p.arrowEnd, arrowSize: 3 };
  };

  R.strokeAttrs = (style, dashScale) => {
    const d = R.DASHES[style.dash] || R.DASHES.solid;
    let a = `stroke="${esc(style.color || '#000')}" stroke-width="${f(style.width || 0.3)}" fill="none"`;
    if (d.pattern) {
      const sc = (dashScale || 1) * Math.max(0.6, (style.width || 0.3) / 0.35);
      a += ` stroke-dasharray="${d.pattern.map(v => f(v * sc)).join(' ')}"`;
      a += d.round ? ' stroke-linecap="round"' : ' stroke-linecap="butt"';
    } else {
      a += ' stroke-linecap="round"';
    }
    a += ' stroke-linejoin="round"';
    return a;
  };

  // Punta di freccia: tip = punta, dir = direzione (versore) verso cui punta
  R.arrowHead = (tip, dir, type, size, color, width) => {
    if (!type || type === 'none') return '';
    const L = size, W = size * 0.36;
    const back = G.sub(tip, G.mul(dir, L));
    const n = G.perp(dir);
    const P = (p) => `${f(p.x)},${f(p.y)}`;
    const sw = f(width);
    const col = esc(color);
    switch (type) {
      case 'valley': {
        const a = G.add(back, G.mul(n, W)), b = G.sub(back, G.mul(n, W));
        return `<polygon points="${P(tip)} ${P(a)} ${P(b)}" fill="${col}" stroke="${col}" stroke-width="${sw}" stroke-linejoin="miter"/>`;
      }
      case 'mountain': {
        const a = G.add(back, G.mul(n, W * 1.5));
        const c = G.sub(tip, G.mul(dir, L * 0.82));
        return `<polygon points="${P(tip)} ${P(a)} ${P(c)}" fill="#ffffff" stroke="${col}" stroke-width="${sw}" stroke-linejoin="miter"/>`;
      }
      case 'open': {
        const a = G.add(back, G.mul(n, W * 1.1)), b = G.sub(back, G.mul(n, W * 1.1));
        return `<polyline points="${P(a)} ${P(tip)} ${P(b)}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      case 'hollow': {
        const a = G.add(back, G.mul(n, W * 1.1)), b = G.sub(back, G.mul(n, W * 1.1));
        return `<polygon points="${P(tip)} ${P(a)} ${P(b)}" fill="#ffffff" stroke="${col}" stroke-width="${sw}" stroke-linejoin="miter"/>`;
      }
    }
    return '';
  };

  // Path "d" di una forma
  R.pathD = (s) => {
    const P = (p) => `${f(p.x)} ${f(p.y)}`;
    switch (s.type) {
      case 'line': return `M ${P(s.p1)} L ${P(s.p2)}`;
      case 'arc': {
        const g = G.arcGeom(s.p1, s.p2, s.bulge);
        if (!g) return `M ${P(s.p1)} L ${P(s.p2)}`;
        // archi oltre 180° vengono spezzati in due per robustezza
        if (Math.abs(g.span) > Math.PI * 0.999) {
          const m = G.arcPoint(g, 0.5);
          return `M ${P(s.p1)} A ${f(g.r)} ${f(g.r)} 0 0 ${g.sweep} ${P(m)} A ${f(g.r)} ${f(g.r)} 0 0 ${g.sweep} ${P(s.p2)}`;
        }
        return `M ${P(s.p1)} A ${f(g.r)} ${f(g.r)} 0 ${g.large} ${g.sweep} ${P(s.p2)}`;
      }
      case 'bezier': return `M ${P(s.p1)} C ${P(s.c1)} ${P(s.c2)} ${P(s.p2)}`;
      case 'circle': {
        const a = { x: s.c.x + s.r, y: s.c.y }, b = { x: s.c.x - s.r, y: s.c.y };
        return `M ${P(a)} A ${f(s.r)} ${f(s.r)} 0 1 1 ${P(b)} A ${f(s.r)} ${f(s.r)} 0 1 1 ${P(a)} Z`;
      }
      case 'polygon': {
        if (!s.points.length) return '';
        let d = `M ${P(s.points[0])}`;
        for (let i = 1; i < s.points.length; i++) d += ` L ${P(s.points[i])}`;
        if (s.closed) d += ' Z';
        return d;
      }
    }
    return '';
  };

  // Direzione della punta agli estremi, calcolata sulla corda della lunghezza della punta
  function endDirs(s, size) {
    if (s.type === 'line') {
      const d = G.norm(G.sub(s.p2, s.p1));
      return { start: { tip: s.p1, dir: G.mul(d, -1) }, end: { tip: s.p2, dir: d } };
    }
    if (s.type === 'polygon') {
      const pts = s.points, n = pts.length;
      if (n < 2) return null;
      return {
        start: { tip: pts[0], dir: G.norm(G.sub(pts[0], pts[1])) },
        end: { tip: pts[n - 1], dir: G.norm(G.sub(pts[n - 1], pts[n - 2])) }
      };
    }
    const tb = G.lengthTable(s);
    const fr = tb.total > 1e-9 ? Math.min(0.45, size * 0.8 / tb.total) : 0.1;
    const t0 = G.tAtFraction(s, fr, tb), t1 = G.tAtFraction(s, 1 - fr, tb);
    const a = G.shapePoint(s, 0), b = G.shapePoint(s, 1);
    return {
      start: { tip: a, dir: G.norm(G.sub(a, G.shapePoint(s, t0))) },
      end: { tip: b, dir: G.norm(G.sub(b, G.shapePoint(s, t1))) }
    };
  }

  R.textWidth = (s) => {
    const lines = String(s.text || '').split('\n');
    const longest = Math.max(1, ...lines.map(l => l.length));
    return longest * (s.size || 5) * 0.56;
  };

  R.symbolTransform = (s) => {
    const sc = s.scale || 1;
    return `translate(${f(s.x)} ${f(s.y)}) rotate(${f(-(s.rotation || 0))}) scale(${f(s.flipX ? -sc : sc)} ${f(sc)})`;
  };

  // SVG di una singola forma
  R.shapeSVG = (s, opts) => {
    opts = opts || {};
    const dashScale = opts.dashScale || 1;
    const idAttr = opts.withIds ? ` data-sid="${s.id}"` : '';
    switch (s.type) {
      case 'line': case 'arc': case 'bezier': case 'polygon': case 'circle': {
        const st = s.style || R.makeStyle('edge');
        let fill = 'none';
        if (((s.type === 'polygon' && s.closed) || s.type === 'circle') && s.fill && s.fill !== 'none') fill = s.fill;
        let out = '';
        if (fill === 'hatch') {
          out += `<path d="${R.pathD(s)}" fill="#ffffff" stroke="none"/>`;
          out += `<path d="${R.pathD(s)}" fill="url(#${opts.idPrefix || 'od'}-hatch)" stroke="none"/>`;
        } else if (fill !== 'none') out += `<path d="${R.pathD(s)}" fill="${esc(fill)}" stroke="none"/>`;
        if (s.shade && (s.type === 'circle' || (s.type === 'polygon' && s.closed))) {
          const sh = s.shade, d = R.shadeD(G.shapePolyline(s, 128), sh);
          if (d) out += `<path d="${d}" fill="none" stroke="${esc(sh.color || '#000000')}" stroke-width="${f(sh.width || 0.15)}" stroke-linecap="butt"/>`;
        }
        if (s.outline !== false) out += `<path d="${R.pathD(s)}" ${R.strokeAttrs(st, dashScale)}/>`;
        const size = st.arrowSize || 3;
        const open = s.type !== 'circle' && (s.type !== 'polygon' || !s.closed);
        if (open && ((st.arrowStart && st.arrowStart !== 'none') || (st.arrowEnd && st.arrowEnd !== 'none'))) {
          const e = endDirs(s, size);
          if (e) {
            out += R.arrowHead(e.start.tip, e.start.dir, st.arrowStart, size, st.color, st.width);
            out += R.arrowHead(e.end.tip, e.end.dir, st.arrowEnd, size, st.color, st.width);
          }
        }
        return `<g${idAttr}>${out}</g>`;
      }
      case 'text': {
        const size = s.size || 5;
        const lines = String(s.text || '').split('\n');
        const anchor = s.anchor || 'start';
        const weight = s.bold ? 'bold' : 'normal';
        const tspans = lines.map((l, i) => `<tspan x="${f(s.x)}" y="${f(s.y + i * size * 1.2)}">${esc(l) || ' '}</tspan>`).join('');
        return `<g${idAttr}><text x="${f(s.x)}" y="${f(s.y)}" font-family="${esc(s.font || 'Arial, Helvetica, sans-serif')}" font-size="${f(size)}" font-weight="${weight}" fill="${esc(s.color || '#000')}" text-anchor="${anchor}" xml:space="preserve">${tspans}</text></g>`;
      }
      case 'symbol': {
        const def = OD.Symbols.get(s.symbol);
        if (!def) return '';
        const sc = s.scale || 1;
        const inner = def.draw({ color: s.color || '#000000', sw: (s.width || 0.35) / sc, params: s.params || {}, fill: s.fill || '#ffffff' });
        return `<g${idAttr} transform="${R.symbolTransform(s)}">${inner}</g>`;
      }
      case 'dim': return `<g${idAttr}>${R.dimSVG(s, opts)}</g>`;
      case 'frame': {
        const num = opts.frameNums && opts.frameNums[s.id];
        let o = '';
        if (s.border !== false) o += `<rect x="${f(s.p.x)}" y="${f(s.p.y)}" width="${f(s.w)}" height="${f(s.h)}" rx="${f(s.radius || 0)}" fill="none" stroke="${esc(s.color || '#000000')}" stroke-width="${f(s.width || 0.3)}"/>`;
        if (num != null) o += `<text x="${f(s.p.x + 2)}" y="${f(s.p.y + 2 + (s.numSize || 6) * 0.8)}" font-family="Arial, Helvetica, sans-serif" font-size="${f(s.numSize || 6)}" font-weight="bold" fill="${esc(s.color || '#000000')}">${num}</text>`;
        if (s.label) o += `<text x="${f(s.p.x + s.w / 2)}" y="${f(s.p.y + s.h - 2.5)}" font-family="Arial, Helvetica, sans-serif" font-size="${f(s.labelSize || 3.5)}" text-anchor="middle" fill="${esc(s.color || '#000000')}">${esc(s.label)}</text>`;
        return `<g${idAttr}>${o}</g>`;
      }
      case 'image':
        return `<g${idAttr}><image x="${f(s.p.x)}" y="${f(s.p.y)}" width="${f(s.w)}" height="${f(s.h)}" href="${esc(s.href)}" preserveAspectRatio="none" opacity="${f(s.opacity == null ? 1 : s.opacity)}"/></g>`;
      case 'detail': {
        const col = esc(s.color || '#000000'), sw = f(s.width || 0.35);
        const k = s.tr / (s.sr || 1), u = G.norm(G.sub(s.t, s.s)), n = G.perp(u);
        const cid = `${opts.idPrefix || 'od'}-det-${s.id}`;
        const inner = (opts.pageShapes || []).filter(o => o.type !== 'detail' && o.type !== 'frame')
          .map(o => R.shapeSVG(o, Object.assign({}, opts, { withIds: false }))).join('');
        let o = `<clipPath id="${cid}"><circle cx="${f(s.t.x)}" cy="${f(s.t.y)}" r="${f(s.tr)}"/></clipPath>`;
        o += `<circle cx="${f(s.s.x)}" cy="${f(s.s.y)}" r="${f(s.sr)}" fill="none" stroke="${col}" stroke-width="${sw}"/>`;
        if (G.dist(s.s, s.t) > s.sr + s.tr) {
          for (const sg of [1, -1]) {
            const a = G.add(s.s, G.mul(n, sg * s.sr)), b = G.add(s.t, G.mul(n, sg * s.tr));
            o += `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${col}" stroke-width="${f((s.width || 0.35) * 0.7)}" stroke-dasharray="1.2 0.8"/>`;
          }
        }
        o += `<circle cx="${f(s.t.x)}" cy="${f(s.t.y)}" r="${f(s.tr)}" fill="#ffffff" stroke="none"/>`;
        o += `<g clip-path="url(#${cid})"><g transform="translate(${f(s.t.x)} ${f(s.t.y)}) scale(${f(k)}) translate(${f(-s.s.x)} ${f(-s.s.y)})">${inner}</g></g>`;
        o += `<circle cx="${f(s.t.x)}" cy="${f(s.t.y)}" r="${f(s.tr)}" fill="none" stroke="${col}" stroke-width="${sw}"/>`;
        return `<g${idAttr}>${o}</g>`;
      }
      case 'point': {
        if (opts.exportMode && !opts.exportPoints) return '';
        const r = opts.exportMode ? 0.5 : (opts.pointRadius || 0.6);
        const col = opts.exportMode ? (s.color || '#000') : '#d0342c';
        return `<g${idAttr}><circle cx="${f(s.x)}" cy="${f(s.y)}" r="${f(r)}" fill="${esc(col)}"/></g>`;
      }
    }
    return '';
  };

  // Contenuto di una pagina: definizioni (retinatura, ritagli dei riquadri) + forme.
  // Le forme il cui centro cade in un riquadro con "ritaglia" attivo vengono ritagliate al riquadro.
  R.pageContent = (page, opts) => {
    opts = Object.assign({}, opts || {});
    const pre = opts.idPrefix || 'od';
    opts.idPrefix = pre;
    opts.pageShapes = page.shapes;
    if (opts.doc && !opts.frameNums) opts.frameNums = R.frameNumbers(opts.doc);
    if (opts.doc && !opts.lenFmt) opts.lenFmt = (mm) => R.fmtLen(opts.doc, page, mm);
    const frames = page.shapes.filter(s => s.type === 'frame' && s.clip !== false);
    let defs = '';
    for (const fr of frames) defs += `<clipPath id="${pre}-clip-${fr.id}"><rect x="${f(fr.p.x)}" y="${f(fr.p.y)}" width="${f(fr.w)}" height="${f(fr.h)}"/></clipPath>`;
    const body = page.shapes.map(s => {
      let svg = R.shapeSVG(s, opts);
      if (frames.length && s.type !== 'frame' && svg) {
        const b = R.shapeBBox(s), c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        const fr = frames.find(q => c.x >= q.p.x && c.x <= q.p.x + q.w && c.y >= q.p.y && c.y <= q.p.y + q.h);
        if (fr) svg = `<g clip-path="url(#${pre}-clip-${fr.id})">${svg}</g>`;
      }
      return svg;
    }).join('\n');
    if (body.indexOf(`url(#${pre}-hatch)`) >= 0) defs += R.hatchDef(pre);
    return (defs ? `<defs>${defs}</defs>\n` : '') + body;
  };

  R.hatchDef = (pre) => `<pattern id="${pre}-hatch" patternUnits="userSpaceOnUse" width="1.2" height="1.2" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="1.2" stroke="#7a7a7a" stroke-width="0.22"/></pattern>`;

  // Numerazione automatica dei riquadri: per pagina, poi per righe (alto -> basso), poi sinistra -> destra
  R.frameNumbers = (doc) => {
    const map = {};
    let n = Number(doc.settings && doc.settings.stepStart) || 1;
    for (const pg of doc.pages) {
      const fr = pg.shapes.filter(s => s.type === 'frame' && s.numbered !== false);
      fr.sort((a, b) => (Math.abs(a.p.y - b.p.y) > Math.min(a.h, b.h) / 2 ? a.p.y - b.p.y : a.p.x - b.p.x));
      for (const s of fr) map[s.id] = n++;
    }
    return map;
  };
  R.framesInOrder = (doc) => {
    const nums = R.frameNumbers(doc), out = [];
    doc.pages.forEach((pg, pi) => pg.shapes.forEach(s => { if (s.type === 'frame' && nums[s.id] != null) out.push({ s, pi, n: nums[s.id] }); }));
    return out.sort((a, b) => a.n - b.n);
  };

  // ---------- Unità relative al lato della carta ----------
  const SQ2 = Math.SQRT2, PHI = (1 + Math.sqrt(5)) / 2;
  const SPECIAL = [
    ['√2', SQ2], ['√2/2', SQ2 / 2], ['√2−1', SQ2 - 1], ['2−√2', 2 - SQ2], ['(√2−1)/2', (SQ2 - 1) / 2], ['(2−√2)/2', (2 - SQ2) / 2],
    ['1/φ', 1 / PHI], ['1/φ²', 1 / (PHI * PHI)], ['φ', PHI], ['√3/2', Math.sqrt(3) / 2], ['1/√3', 1 / Math.sqrt(3)], ['√3', Math.sqrt(3)],
    ['2/√3', 2 / Math.sqrt(3)], ['√5/2', Math.sqrt(5) / 2]
  ];
  R.recognizeRatio = (r) => {
    if (!(r > 0)) return '';
    for (let b = 1; b <= 16; b++) {
      const a = Math.round(r * b);
      if (a > 0 && Math.abs(r - a / b) < 1e-4) { const g = (x, y) => y ? g(y, x % y) : x; const k = g(a, b); return b / k === 1 ? String(a / k) : `${a / k}/${b / k}`; }
    }
    for (const [l, v] of SPECIAL) if (Math.abs(r - v) < 1e-4) return l;
    return '';
  };
  // Lato di riferimento: impostato nel documento, oppure il primo lato del primo quadrilatero chiuso della pagina
  R.refSide = (doc, page) => {
    const v = Number(doc.settings && doc.settings.refSide);
    if (v > 0) return v;
    const q = page && page.shapes.find(s => s.type === 'polygon' && s.closed && s.points.length === 4);
    return q ? G.dist(q.points[0], q.points[1]) : 0;
  };
  R.fmtLen = (doc, page, mm, force) => {
    const unit = force || (doc.settings && doc.settings.unit) || 'mm';
    const mmTxt = `${f(Math.round(mm * 100) / 100)} mm`;
    if (unit !== 'side') return mmTxt;
    const ref = R.refSide(doc, page);
    if (!(ref > 0)) return mmTxt;
    const r = mm / ref, rec = R.recognizeRatio(r);
    return rec || (Math.round(r * 10000) / 10000).toString().replace('.', ',');
  };

  // ---------- Quote (lineari e angolari) ----------
  R.dimSVG = (s, opts) => {
    const col = esc(s.color || '#333333'), sw = s.width || 0.2, size = s.size || 3, ah = Math.max(1.2, size * 0.55);
    const textAt = (p, angDeg, txt) => {
      let a = -angDeg; // gradi SVG
      a = ((a % 360) + 360) % 360; if (a > 90 && a < 270) a -= 180;
      return `<text x="${f(p.x)}" y="${f(p.y)}" font-family="Arial, Helvetica, sans-serif" font-size="${f(size)}" text-anchor="middle" fill="${col}" transform="rotate(${f(a)} ${f(p.x)} ${f(p.y)})">${esc(txt)}</text>`;
    };
    let o = '';
    if (s.kind === 'ang') {
      const r = s.r || 8;
      const ua = G.norm(G.sub(s.a, s.v)), ub = G.norm(G.sub(s.b, s.v));
      let a1 = Math.atan2(ua.y, ua.x), a2 = Math.atan2(ub.y, ub.x);
      let span = a2 - a1; while (span <= -Math.PI) span += 2 * Math.PI; while (span > Math.PI) span -= 2 * Math.PI;
      const deg = Math.abs(G.deg(span));
      const P = (t) => ({ x: s.v.x + r * Math.cos(a1 + span * t), y: s.v.y + r * Math.sin(a1 + span * t) });
      const p0 = P(0), p1 = P(1), sweep = span > 0 ? 1 : 0;
      o += `<path d="M ${f(p0.x)} ${f(p0.y)} A ${f(r)} ${f(r)} 0 0 ${sweep} ${f(p1.x)} ${f(p1.y)}" fill="none" stroke="${col}" stroke-width="${f(sw)}"/>`;
      const tan = (t, sg) => { const a = a1 + span * t; return G.mul({ x: -Math.sin(a) * Math.sign(span), y: Math.cos(a) * Math.sign(span) }, sg); };
      if (r * Math.abs(span) > ah * 2.5) {
        o += R.arrowHead(p1, tan(1, 1), 'valley', ah, s.color || '#333333', sw);
        o += R.arrowHead(p0, tan(0, -1), 'valley', ah, s.color || '#333333', sw);
      }
      const m = P(0.5), mu = G.norm(G.sub(m, s.v));
      const tp = G.add(s.v, G.mul(mu, r + size * 0.9));
      const txt = s.text || `${f(Math.round(deg * 100) / 100).replace('.', ',')}°`;
      o += textAt({ x: tp.x, y: tp.y + size * 0.35 }, G.dispAngleOfVec(G.perp(mu)) , txt);
      return o;
    }
    const L = G.dist(s.p1, s.p2);
    if (L < 1e-9) return '';
    const u = G.norm(G.sub(s.p2, s.p1)), n = G.perp(u), off = s.off == null ? 8 : s.off;
    const q1 = G.add(s.p1, G.mul(n, off)), q2 = G.add(s.p2, G.mul(n, off));
    const ext = G.mul(n, Math.sign(off || 1) * 1.5);
    o += `<path d="M ${f(s.p1.x)} ${f(s.p1.y)} L ${f(q1.x + ext.x)} ${f(q1.y + ext.y)} M ${f(s.p2.x)} ${f(s.p2.y)} L ${f(q2.x + ext.x)} ${f(q2.y + ext.y)}" fill="none" stroke="${col}" stroke-width="${f(sw * 0.8)}"/>`;
    o += `<path d="M ${f(q1.x)} ${f(q1.y)} L ${f(q2.x)} ${f(q2.y)}" fill="none" stroke="${col}" stroke-width="${f(sw)}"/>`;
    o += R.arrowHead(q2, u, 'valley', ah, s.color || '#333333', sw) + R.arrowHead(q1, G.mul(u, -1), 'valley', ah, s.color || '#333333', sw);
    const txt = s.text || (opts && opts.lenFmt ? opts.lenFmt(L) : `${f(Math.round(L * 100) / 100)} mm`);
    const mid = G.lerp(q1, q2, 0.5), side = Math.sign(off || 1);
    let tn = G.mul(n, side * (size * 0.45 + 0.6));
    const tp = G.add(mid, tn);
    o += textAt({ x: tp.x + 0, y: tp.y }, G.dispAngleOfVec(u), txt);
    return o;
  };

  // Linee di ombreggiatura (tratteggio) dentro un contorno chiuso, in coordinate assolute:
  // aree vicine con gli stessi parametri hanno le linee allineate
  R.shadeLines = (ring, sh) => {
    const pts = ring.length > 1 && G.dist(ring[0], ring[ring.length - 1]) < 1e-9 ? ring.slice(0, -1) : ring;
    if (pts.length < 3) return [];
    const sp = Math.max(0.2, Number(sh.spacing) || 1.5), out = [];
    for (const ang of sh.cross ? [Number(sh.angle) || 0, (Number(sh.angle) || 0) + 90] : [Number(sh.angle) || 0]) {
      const d = G.dirFromDisp(ang), n = G.perp(d);
      let lo = Infinity, hi = -Infinity;
      for (const p of pts) { const v = G.dot(p, n); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if ((hi - lo) / sp > 4000) continue;
      for (let k = Math.ceil(lo / sp); k * sp <= hi; k++) {
        const c = k * sp, ts = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length], va = G.dot(a, n) - c, vb = G.dot(b, n) - c;
          if ((va > 0) !== (vb > 0)) { const q = G.lerp(a, b, va / (va - vb)); ts.push(G.dot(q, d)); }
        }
        ts.sort((u, v) => u - v);
        const base = G.mul(n, c);
        for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 1e-6) out.push([G.add(base, G.mul(d, ts[i])), G.add(base, G.mul(d, ts[i + 1]))]);
      }
    }
    return out;
  };
  R.shadeD = (ring, sh) => R.shadeLines(ring, sh).map(([a, b]) => `M ${f(a.x)} ${f(a.y)} L ${f(b.x)} ${f(b.y)}`).join(' ');

  // Riquadro di ingombro approssimato di una forma
  R.shapeBBox = (s) => {
    let pts = [];
    if (s.type === 'circle') return { x: s.c.x - s.r, y: s.c.y - s.r, w: 2 * s.r, h: 2 * s.r };
    if (s.type === 'line' || s.type === 'polygon' || s.type === 'arc' || s.type === 'bezier') {
      pts = G.shapePolyline(s, 32);
    } else if (s.type === 'text') {
      const w = R.textWidth(s), size = s.size || 5;
      const lines = String(s.text || '').split('\n').length;
      let x0 = s.x;
      if (s.anchor === 'middle') x0 -= w / 2; else if (s.anchor === 'end') x0 -= w;
      return { x: x0, y: s.y - size * 0.85, w, h: size * (1.2 * (lines - 1) + 1.1) };
    } else if (s.type === 'symbol') {
      const def = OD.Symbols.get(s.symbol);
      const b = def ? def.box : [-10, -10, 20, 20];
      const corners = [[b[0], b[1]], [b[0] + b[2], b[1]], [b[0], b[1] + b[3]], [b[0] + b[2], b[1] + b[3]]];
      const sc = s.scale || 1;
      pts = corners.map(([x, y]) => G.rotate({ x: s.x + (s.flipX ? -x : x) * sc, y: s.y + y * sc }, { x: s.x, y: s.y }, s.rotation || 0));
    } else if (s.type === 'point') {
      return { x: s.x - 0.6, y: s.y - 0.6, w: 1.2, h: 1.2 };
    } else if (s.type === 'frame' || s.type === 'image') {
      return { x: s.p.x, y: s.p.y, w: s.w, h: s.h };
    } else if (s.type === 'detail') {
      const x0 = Math.min(s.s.x - s.sr, s.t.x - s.tr), y0 = Math.min(s.s.y - s.sr, s.t.y - s.tr);
      const x1 = Math.max(s.s.x + s.sr, s.t.x + s.tr), y1 = Math.max(s.s.y + s.sr, s.t.y + s.tr);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } else if (s.type === 'dim') {
      if (s.kind === 'ang') pts = [s.v, s.a, s.b];
      else { const n = G.perp(G.norm(G.sub(s.p2, s.p1))), off = s.off == null ? 8 : s.off; pts = [s.p1, s.p2, G.add(s.p1, G.mul(n, off + Math.sign(off || 1) * 4)), G.add(s.p2, G.mul(n, off + Math.sign(off || 1) * 4))]; }
    }
    if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };

  // ---------- Esportazione ----------
  function exportOpts(doc) {
    return { doc, exportMode: true, exportPoints: !!doc.settings.exportPoints, dashScale: doc.settings.dashScale || 1 };
  }
  function header(w, h, vb, extraNs) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n` +
      `<svg xmlns="http://www.w3.org/2000/svg"${extraNs || ''} width="${f(w)}mm" height="${f(h)}mm" viewBox="${vb}" version="1.1">\n`;
  }

  R.exportPage = (doc, page) => {
    const { width: w, height: h } = doc.page;
    let out = header(w, h, `0 0 ${f(w)} ${f(h)}`);
    out += `<title>${esc(doc.title || 'Diagramma origami')} - ${esc(page.name || '')}</title>\n`;
    if (doc.settings.exportBackground !== false) out += `<rect x="0" y="0" width="${f(w)}" height="${f(h)}" fill="#ffffff"/>\n`;
    out += `<g id="content">\n${R.pageContent(page, Object.assign(exportOpts(doc), { idPrefix: 'p' + (doc.pages.indexOf(page) + 1) }))}\n</g>\n</svg>\n`;
    return out;
  };

  // layout: 'inkscape' (pagine vere per Inkscape ≥ 1.2) oppure 'stack' (pagine impilate in un unico foglio)
  R.exportMulti = (doc, layout) => {
    const { width: w, height: h } = doc.page;
    const gap = 10;
    const pages = doc.pages;
    const o = exportOpts(doc);
    let out;
    if (layout === 'stack') {
      const H = pages.length * h + (pages.length - 1) * gap;
      out = header(w, H, `0 0 ${f(w)} ${f(H)}`);
      out += `<title>${esc(doc.title || 'Diagramma origami')}</title>\n`;
      pages.forEach((p, i) => {
        const y = i * (h + gap);
        out += `<g id="page-${i + 1}" transform="translate(0 ${f(y)})">\n`;
        out += `<rect x="0" y="0" width="${f(w)}" height="${f(h)}" fill="#ffffff" stroke="#cccccc" stroke-width="0.2"/>\n`;
        out += R.pageContent(p, Object.assign({}, o, { idPrefix: 'p' + (i + 1) })) + '\n</g>\n';
      });
      return out + '</svg>\n';
    }
    const ns = ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"';
    out = header(w, h, `0 0 ${f(w)} ${f(h)}`, ns);
    out += `<title>${esc(doc.title || 'Diagramma origami')}</title>\n`;
    out += `<sodipodi:namedview id="namedview1" pagecolor="#ffffff" inkscape:document-units="mm">\n`;
    pages.forEach((p, i) => {
      out += `  <inkscape:page x="${f(i * (w + gap))}" y="0" width="${f(w)}" height="${f(h)}" id="page${i + 1}" inkscape:label="${esc(p.name || 'Pagina ' + (i + 1))}"/>\n`;
    });
    out += `</sodipodi:namedview>\n`;
    pages.forEach((p, i) => {
      const x = i * (w + gap);
      out += `<g inkscape:groupmode="layer" inkscape:label="${esc(p.name || 'Pagina ' + (i + 1))}" id="layer${i + 1}" transform="translate(${f(x)} 0)">\n`;
      if (doc.settings.exportBackground !== false) out += `<rect x="0" y="0" width="${f(w)}" height="${f(h)}" fill="#ffffff"/>\n`;
      out += R.pageContent(p, Object.assign({}, o, { idPrefix: 'p' + (i + 1) })) + '\n</g>\n';
    });
    return out + '</svg>\n';
  };

  // Documento HTML con una pagina di stampa per ogni pagina del diagramma (per l'esportazione PDF)
  R.pdfHtml = (doc, pages) => {
    const { width: w, height: h } = doc.page;
    const body = pages.map((p) => {
      const svg = R.exportPage(doc, p).replace(/^<\?xml[^>]*>\s*/, '')
        .replace(/width="[^"]*mm" height="[^"]*mm"/, `width="${f(w)}mm" height="${f(h)}mm"`);
      return `<div class="pg">${svg}</div>`;
    }).join('\n');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(doc.title || 'Diagramma origami')}</title>
<style>
@page { size: ${f(w)}mm ${f(h)}mm; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
.pg { width: ${f(w)}mm; height: ${f(h)}mm; overflow: hidden; break-after: page; page-break-after: always; }
.pg:last-child { break-after: auto; page-break-after: auto; }
.pg svg { display: block; width: ${f(w)}mm; height: ${f(h)}mm; }
</style></head><body>
${body}
</body></html>`;
  };

  OD.R = R;
})();
