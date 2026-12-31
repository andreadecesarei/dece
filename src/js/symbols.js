// Libreria dei simboli origami più comuni.
// Ogni simbolo è disegnato in coordinate locali (mm), centrato su (0,0), dimensione nominale ~20 mm.
(function () {
  const G = OD.G, R = OD.R, f = R.f;
  const P = (p) => `${f(p.x)} ${f(p.y)}`;
  const pt = (x, y) => ({ x, y });

  function stroke(o, extra) {
    return `fill="none" stroke="${o.color}" stroke-width="${f(o.sw)}" stroke-linecap="round" stroke-linejoin="round"${extra || ''}`;
  }

  // Freccia curva (Bézier quadratica) con punte opzionali
  function qArrow(o, p0, c, p1, endHead, startHead, size) {
    size = size || 3.2;
    let s = `<path d="M ${P(p0)} Q ${P(c)} ${P(p1)}" ${stroke(o)}/>`;
    if (endHead) s += R.arrowHead(p1, G.norm(G.sub(p1, c)), endHead, size, o.color, o.sw);
    if (startHead) s += R.arrowHead(p0, G.norm(G.sub(p0, c)), startHead, size, o.color, o.sw);
    return s;
  }
  function qPoint(p0, c, p1, t) {
    const u = 1 - t;
    return pt(u * u * p0.x + 2 * u * t * c.x + t * t * p1.x, u * u * p0.y + 2 * u * t * c.y + t * t * p1.y);
  }
  function qTan(p0, c, p1, t) {
    return G.norm(pt(2 * (1 - t) * (c.x - p0.x) + 2 * t * (p1.x - c.x), 2 * (1 - t) * (c.y - p0.y) + 2 * t * (p1.y - c.y)));
  }
  function poly(o, pts, fill) {
    return `<polygon points="${pts.map(p => `${f(p[0])},${f(p[1])}`).join(' ')}" fill="${fill}" stroke="${o.color}" stroke-width="${f(o.sw)}" stroke-linejoin="round"/>`;
  }

  const A0 = pt(-9, 4), AC = pt(0, -9), A1 = pt(9, 4);

  const LIB = [
    // ---- Frecce di piega ----
    { id: 'valley-arrow', name: 'Piega a valle', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => qArrow(o, A0, AC, A1, 'valley') },
    { id: 'mountain-arrow', name: 'Piega a monte', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => qArrow(o, A0, AC, A1, 'mountain') },
    { id: 'fold-unfold', name: 'Piega e riapri', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => qArrow(o, A0, AC, A1, 'valley', 'hollow') },
    { id: 'unfold', name: 'Apri / dispiega', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => qArrow(o, A0, AC, A1, 'hollow') },
    { id: 'fold-behind', name: 'Piega dietro', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => {
        // tratto finale tratteggiato = passa dietro
        const m = qPoint(A0, AC, A1, 0.55);
        const c1 = G.lerp(A0, AC, 0.55), c2 = G.lerp(AC, A1, 0.55);
        return `<path d="M ${P(A0)} Q ${P(c1)} ${P(m)}" ${stroke(o)}/>` +
          `<path d="M ${P(m)} Q ${P(c2)} ${P(A1)}" ${stroke(o, ` stroke-dasharray="${f(o.sw * 4)} ${f(o.sw * 4)}"`)}/>` +
          R.arrowHead(A1, G.norm(G.sub(A1, AC)), 'mountain', 3.2, o.color, o.sw);
      } },
    { id: 'repeat', name: 'Ripeti', cat: 'Frecce', box: [-10, -6, 20, 12],
      params: [{ key: 'count', label: 'Tacche', type: 'number', default: 1, min: 1, max: 5 }],
      draw: (o) => {
        let s = qArrow(o, A0, AC, A1, 'hollow');
        const n = Math.max(1, Math.min(5, Math.round(o.params.count || 1)));
        for (let i = 0; i < n; i++) {
          const t = 0.2 + i * 0.07;
          const p = qPoint(A0, AC, A1, t), nn = G.perp(qTan(A0, AC, A1, t));
          s += `<path d="M ${P(G.add(p, G.mul(nn, 1.8)))} L ${P(G.sub(p, G.mul(nn, 1.8)))}" ${stroke(o)}/>`;
        }
        return s;
      } },
    { id: 'repeat-straight', name: 'Ripeti (dritta)', cat: 'Frecce', box: [-10, -4, 20, 8],
      params: [{ key: 'count', label: 'Tacche', type: 'number', default: 1, min: 1, max: 5 }],
      draw: (o) => {
        const a = pt(-9, 0), b = pt(9, 0);
        let s = `<path d="M ${P(a)} L ${P(b)}" ${stroke(o)}/>` + R.arrowHead(b, pt(1, 0), 'hollow', 3.2, o.color, o.sw);
        const n = Math.max(1, Math.min(5, Math.round(o.params.count || 1)));
        for (let i = 0; i < n; i++) {
          const x = -5.5 + i * 1.3;
          s += `<path d="M ${f(x)} -1.8 L ${f(x)} 1.8" ${stroke(o)}/>`;
        }
        return s;
      } },
    { id: 'push', name: 'Spingi / affonda', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => poly(o, [[-9, -2], [1, -2], [1, -5], [9, 0], [1, 5], [1, 2], [-9, 2], [-7, 0]], o.fill) },
    { id: 'pull-out', name: 'Tira fuori', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => {
        // la carta esce da sotto uno strato: il primo tratto è tratteggiato (nascosto), la punta è vuota
        const m = qPoint(A0, AC, A1, 0.45);
        const c1 = G.lerp(A0, AC, 0.45), c2 = G.lerp(AC, A1, 0.45);
        return `<path d="M ${P(A0)} Q ${P(c1)} ${P(m)}" ${stroke(o, ` stroke-dasharray="${f(o.sw * 3)} ${f(o.sw * 3)}"`)}/>` +
          `<path d="M ${P(m)} Q ${P(c2)} ${P(A1)}" ${stroke(o)}/>` +
          R.arrowHead(A1, G.norm(G.sub(A1, AC)), 'hollow', 3.4, o.color, o.sw);
      } },
    { id: 'next-step', name: 'Passo successivo', cat: 'Frecce', box: [-11, -7, 22, 14],
      draw: (o) => poly(o, [[-10, -2.5], [2, -2.5], [2, -6.5], [10, 0], [2, 6.5], [2, 2.5], [-10, 2.5]], o.fill) },
    { id: 'turn-over', name: 'Gira il modello', cat: 'Frecce', box: [-11, -9, 22, 16],
      draw: (o) => {
        const d = 'M -10 3 C -6 -10, 10 -9, 8 1 C 6 8, -2 7, -1 0';
        const tip = pt(-1, 0), dir = G.norm(G.sub(tip, pt(-2, 7)));
        return `<path d="${d}" ${stroke(o)}/>` + R.arrowHead(tip, dir, 'valley', 3, o.color, o.sw);
      } },
    { id: 'rotate', name: 'Ruota', cat: 'Frecce', box: [-11, -11, 22, 22],
      draw: (o) => {
        const r = 8;
        let s = '';
        for (const [a0, a1] of [[200, 330], [20, 150]]) {
          const p0 = pt(r * Math.cos(G.rad(a0)), r * Math.sin(G.rad(a0)));
          const p1 = pt(r * Math.cos(G.rad(a1)), r * Math.sin(G.rad(a1)));
          s += `<path d="M ${P(p0)} A ${r} ${r} 0 0 1 ${P(p1)}" ${stroke(o)}/>`;
          const dir = pt(-Math.sin(G.rad(a1 - 8)), Math.cos(G.rad(a1 - 8)));
          s += R.arrowHead(p1, G.norm(dir), 'valley', 3, o.color, o.sw);
        }
        return s;
      } },
    { id: 'pleat', name: 'Piega a zig-zag', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => {
        const pts = [pt(-9, 4), pt(-4, -4), pt(1, 4), pt(7, -4)];
        const tip = pts[3], dir = G.norm(G.sub(tip, pts[2]));
        return `<polyline points="${pts.map(p => `${f(p.x)},${f(p.y)}`).join(' ')}" ${stroke(o)}/>` + R.arrowHead(tip, dir, 'valley', 3, o.color, o.sw);
      } },
    { id: 'inflate', name: 'Gonfia / soffia', cat: 'Frecce', box: [-10, -6, 20, 12],
      draw: (o) => {
        let s = poly(o, [[-4, -1.6], [3, -1.6], [3, -4], [9, 0], [3, 4], [3, 1.6], [-4, 1.6]], o.fill);
        s += `<path d="M -9 -3 l 2.5 0 M -9 0 l 2.5 0 M -9 3 l 2.5 0" ${stroke(o)}/>`;
        return s;
      } },

    // ---- Segni ----
    { id: 'equal', name: 'Lunghezze uguali', cat: 'Segni', box: [-3, -3, 6, 6],
      params: [{ key: 'count', label: 'Tacche', type: 'number', default: 1, min: 1, max: 4 }],
      draw: (o) => {
        const n = Math.max(1, Math.min(4, Math.round(o.params.count || 1)));
        let d = '';
        for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.9; d += `M ${f(x)} -2.2 L ${f(x)} 2.2 `; }
        return `<path d="${d}" ${stroke(o)}/>`;
      } },
    { id: 'angle-mark', name: 'Angolo (arco)', cat: 'Segni', box: [-1, -9, 10, 10],
      params: [{ key: 'angle', label: 'Ampiezza (°)', type: 'number', default: 45, min: 1, max: 359 },
               { key: 'count', label: 'Tacche', type: 'number', default: 0, min: 0, max: 3 }],
      draw: (o) => {
        const r = 7, ang = Math.max(1, Math.min(359, o.params.angle || 45));
        const p0 = pt(r, 0), p1 = pt(r * Math.cos(G.rad(ang)), -r * Math.sin(G.rad(ang)));
        let s = `<path d="M 0 0 L ${f(r + 1.5)} 0 M 0 0 L ${P(G.mul(G.norm(p1), r + 1.5))}" ${stroke(o, ' opacity="0.35"')}/>`;
        s += `<path d="M ${P(p0)} A ${r} ${r} 0 ${ang > 180 ? 1 : 0} 0 ${P(p1)}" ${stroke(o)}/>`;
        const n = Math.round(o.params.count || 0);
        for (let i = 0; i < n; i++) {
          const a = G.rad(ang / 2 + (i - (n - 1) / 2) * 6);
          const u = pt(Math.cos(a), -Math.sin(a));
          s += `<path d="M ${P(G.mul(u, r - 1.3))} L ${P(G.mul(u, r + 1.3))}" ${stroke(o)}/>`;
        }
        return s;
      } },
    { id: 'right-angle', name: 'Angolo retto', cat: 'Segni', box: [-1, -5, 6, 6],
      draw: (o) => `<path d="M 4 0 L 4 -4 L 0 -4" ${stroke(o)}/>` },
    { id: 'pivot', name: 'Tieni qui / perno', cat: 'Segni', box: [-5, -5, 10, 10],
      draw: (o) => `<circle cx="0" cy="0" r="4" ${stroke(o)}/><circle cx="0" cy="0" r="0.9" fill="${o.color}"/>` },
    { id: 'view', name: 'Punto di vista', cat: 'Segni', box: [-9, -5, 18, 10],
      draw: (o) => `<path d="M -8 0 Q 0 -8 8 0 Q 0 8 -8 0 Z" ${stroke(o)}/><circle cx="0" cy="0" r="2.4" fill="${o.color}"/>` },
    { id: 'zoom', name: 'Ingrandimento', cat: 'Segni', box: [-10, -8, 20, 16],
      draw: (o) => `<circle cx="-5" cy="0" r="2.5" ${stroke(o)}/><circle cx="4" cy="0" r="6" ${stroke(o)}/>` +
        `<path d="M -5 -2.5 L 4 -6 M -5 2.5 L 4 6" ${stroke(o, ' stroke-dasharray="1 0.8"')}/>` },
    { id: 'cut', name: 'Taglia', cat: 'Segni', box: [-9, -5, 18, 10],
      draw: (o) => `<circle cx="-6" cy="-2.4" r="1.9" ${stroke(o)}/><circle cx="-6" cy="2.4" r="1.9" ${stroke(o)}/>` +
        `<path d="M -4.4 -1.4 L 8 2.6 M -4.4 1.4 L 8 -2.6" ${stroke(o)}/>` },
    { id: 'xray-circle', name: 'Vista x-ray', cat: 'Segni', box: [-7, -7, 14, 14],
      draw: (o) => `<circle cx="0" cy="0" r="6" ${stroke(o, ` stroke-dasharray="0.01 1" stroke-linecap="round"`)}/>` },
    { id: 'pinch', name: 'Pizzica (segno breve)', cat: 'Segni', box: [-4, -1, 8, 2],
      draw: (o) => `<path d="M -3 0 L 3 0" ${stroke(o)}/>` },

    // ---- Testo ----
    { id: 'step', name: 'Numero del passo', cat: 'Testo', box: [-6, -6, 12, 12],
      params: [{ key: 'text', label: 'Numero', type: 'text', default: '1' },
               { key: 'circle', label: 'Cerchio (0/1)', type: 'number', default: 0, min: 0, max: 1 }],
      draw: (o) => {
        const t = R.esc(o.params.text == null ? '1' : o.params.text);
        let s = '';
        if (Number(o.params.circle)) s += `<circle cx="0" cy="0" r="5" ${stroke(o)}/>`;
        return s + `<text x="0" y="2.6" font-family="Arial, Helvetica, sans-serif" font-size="7.5" font-weight="bold" text-anchor="middle" fill="${o.color}">${t}</text>`;
      } },
    { id: 'repeat-label', name: 'Ripeti (testo x2)', cat: 'Testo', box: [-6, -4, 12, 8],
      params: [{ key: 'text', label: 'Testo', type: 'text', default: 'x2' }],
      draw: (o) => `<text x="0" y="1.8" font-family="Arial, Helvetica, sans-serif" font-size="5" font-style="italic" text-anchor="middle" fill="${o.color}">${R.esc(o.params.text == null ? 'x2' : o.params.text)}</text>` }
  ];

  const byId = Object.fromEntries(LIB.map(s => [s.id, s]));

  OD.Symbols = {
    list: LIB,
    get: (id) => byId[id],
    defaultParams: (id) => {
      const d = byId[id];
      const p = {};
      if (d && d.params) for (const q of d.params) p[q.key] = q.default;
      return p;
    },
    preview: (id, px) => {
      const d = byId[id];
      const b = d.box, pad = 1.5;
      const inner = d.draw({ color: '#222222', sw: 0.6, params: OD.Symbols.defaultParams(id), fill: '#ffffff' });
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${f(b[0] - pad)} ${f(b[1] - pad)} ${f(b[2] + 2 * pad)} ${f(b[3] + 2 * pad)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
    }
  };
})();
