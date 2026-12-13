// Geometria: vettori, archi, curve di Bézier, intersezioni, snap angolare.
// Coordinate in millimetri, asse y verso il basso (come SVG).
// Gli angoli "visuali" mostrati all'utente seguono la convenzione matematica:
// 0° = destra, 90° = alto, antiorario positivo.
(function () {
  const G = {};
  const TAU = Math.PI * 2;

  G.pt = (x, y) => ({ x, y });
  G.add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  G.sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  G.mul = (a, k) => ({ x: a.x * k, y: a.y * k });
  G.dot = (a, b) => a.x * b.x + a.y * b.y;
  G.cross = (a, b) => a.x * b.y - a.y * b.x;
  G.len = (a) => Math.hypot(a.x, a.y);
  G.dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  G.norm = (a) => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
  G.lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  G.perp = (a) => ({ x: -a.y, y: a.x });
  G.clone = (p) => ({ x: p.x, y: p.y });
  G.rad = (d) => d * Math.PI / 180;
  G.deg = (r) => r * 180 / Math.PI;
  G.mod360 = (a) => ((a % 360) + 360) % 360;

  // Angolo visuale (gradi, 0..360) della direzione a -> b
  G.dispAngle = (a, b) => G.mod360(G.deg(Math.atan2(-(b.y - a.y), b.x - a.x)));
  G.dispAngleOfVec = (v) => G.mod360(G.deg(Math.atan2(-v.y, v.x)));
  G.dirFromDisp = (deg) => ({ x: Math.cos(G.rad(deg)), y: -Math.sin(G.rad(deg)) });

  // Rotazione visuale antioraria di deg gradi attorno a c
  G.rotate = (p, c, deg) => {
    const r = G.rad(deg), cs = Math.cos(r), sn = Math.sin(r);
    const dx = p.x - c.x, dy = p.y - c.y;
    return { x: c.x + dx * cs + dy * sn, y: c.y - dx * sn + dy * cs };
  };

  // ---------- Snap angolare ----------
  // step: passo in gradi (0 = disattivato); custom: angoli aggiuntivi, resi simmetrici
  G.angleCandidates = (step, custom) => {
    const out = [];
    if (step > 0.01) {
      const n = Math.max(1, Math.round(360 / step));
      // se 360 non è multiplo esatto del passo, usa comunque i multipli
      for (let a = 0; a < 360 - 1e-9; a += step) out.push(a);
      if (!out.length) out.push(0);
      void n;
    }
    for (const c of custom || []) {
      for (const v of [c, 180 - c, 180 + c, 360 - c]) out.push(G.mod360(v));
    }
    if (!out.length) out.push(0, 90, 180, 270);
    return out;
  };

  G.angDiff = (a, b) => { const d = Math.abs(G.mod360(a) - G.mod360(b)); return Math.min(d, 360 - d); };

  G.snapAngle = (deg, cands) => {
    let best = cands[0], bd = Infinity;
    for (const c of cands) { const d = G.angDiff(deg, c); if (d < bd) { bd = d; best = c; } }
    return G.mod360(best);
  };

  // Vincola p sulla direzione (da origin) più vicina tra quelle consentite
  G.constrainToAngle = (origin, p, cands) => {
    const v = G.sub(p, origin);
    const l = G.len(v);
    if (l < 1e-9) return { p: G.clone(origin), angle: 0, dir: { x: 1, y: 0 } };
    const ang = G.snapAngle(G.dispAngleOfVec(v), cands);
    const dir = G.dirFromDisp(ang);
    const d = Math.max(0, G.dot(v, dir));
    return { p: G.add(origin, G.mul(dir, d)), angle: ang, dir };
  };

  // ---------- Segmenti ----------
  G.segIntersect = (a, b, c, d) => {
    const r = G.sub(b, a), s = G.sub(d, c);
    const den = G.cross(r, s);
    if (Math.abs(den) < 1e-12) return null;
    const ca = G.sub(c, a);
    const t = G.cross(ca, s) / den, u = G.cross(ca, r) / den;
    const e = 1e-9;
    if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
    return { p: G.add(a, G.mul(r, t)), t, u };
  };

  // Intersezione raggio (origin, dir) con segmento [c,d]; ritorna distanza lungo il raggio
  G.raySegIntersect = (o, dir, c, d) => {
    const s = G.sub(d, c);
    const den = G.cross(dir, s);
    if (Math.abs(den) < 1e-12) return null;
    const co = G.sub(c, o);
    const t = G.cross(co, s) / den, u = G.cross(co, dir) / den;
    if (t <= 1e-7 || u < -1e-9 || u > 1 + 1e-9) return null;
    return { p: G.add(o, G.mul(dir, t)), t };
  };

  G.nearestOnSeg = (p, a, b) => {
    const ab = G.sub(b, a);
    const l2 = G.dot(ab, ab);
    let t = l2 < 1e-18 ? 0 : G.dot(G.sub(p, a), ab) / l2;
    t = Math.max(0, Math.min(1, t));
    const q = G.add(a, G.mul(ab, t));
    return { p: q, t, d: G.dist(p, q) };
  };

  // ---------- Archi (memorizzati come p1, p2, bulge) ----------
  // bulge = freccia (sagitta) con segno / lunghezza corda. 0 = retta.
  G.arcGeom = (p1, p2, b) => {
    const c = G.sub(p2, p1), L = G.len(c);
    if (L < 1e-9 || Math.abs(b) < 1e-6) return null;
    const mid = G.lerp(p1, p2, 0.5);
    const n = G.mul(G.perp(c), 1 / L);
    const q = G.add(mid, G.mul(n, b * L));
    const h = Math.abs(b) * L, a = L / 2;
    const r = (a * a + h * h) / (2 * h);
    const center = G.add(q, G.mul(n, -Math.sign(b) * r));
    const a1 = Math.atan2(p1.y - center.y, p1.x - center.x);
    const a2 = Math.atan2(p2.y - center.y, p2.x - center.x);
    const aq = Math.atan2(q.y - center.y, q.x - center.x);
    const mod = (x) => ((x % TAU) + TAU) % TAU;
    const d2 = mod(a2 - a1), dq = mod(aq - a1);
    const span = dq < d2 ? d2 : -(TAU - d2);
    return { center, r, a1, span, q, large: Math.abs(span) > Math.PI ? 1 : 0, sweep: span > 0 ? 1 : 0 };
  };
  G.arcMid = (p1, p2, b) => {
    const c = G.sub(p2, p1), L = G.len(c) || 1;
    return G.add(G.lerp(p1, p2, 0.5), G.mul(G.perp(c), b));
  };
  // bulge dalla posizione del cursore (proiezione sull'asse della corda)
  G.bulgeFromPoint = (p1, p2, p) => {
    const c = G.sub(p2, p1), L = G.len(c);
    if (L < 1e-9) return 0;
    const n = G.mul(G.perp(c), 1 / L);
    return G.dot(G.sub(p, G.lerp(p1, p2, 0.5)), n) / L;
  };
  // bulge dato l'angolo visuale della tangente in p1
  G.bulgeFromTangent = (p1, p2, tangentDeg) => {
    const chordDeg = G.dispAngle(p1, p2);
    let phi = G.angDiff(chordDeg, tangentDeg); // 0..180
    if (phi < 1e-6) return 0;
    phi = Math.min(phi, 179);
    const mag = Math.tan(G.rad(phi) / 2) / 2;
    const want = G.dirFromDisp(tangentDeg);
    let best = mag, bd = -Infinity;
    for (const b of [mag, -mag]) {
      const g = G.arcGeom(p1, p2, b);
      if (!g) continue;
      const d = G.dot(G.arcTangent(g, 0), want);
      if (d > bd) { bd = d; best = b; }
    }
    return best;
  };
  G.arcPoint = (g, t) => {
    const a = g.a1 + g.span * t;
    return { x: g.center.x + g.r * Math.cos(a), y: g.center.y + g.r * Math.sin(a) };
  };
  G.arcTangent = (g, t) => {
    const a = g.a1 + g.span * t, s = Math.sign(g.span);
    return { x: -Math.sin(a) * s, y: Math.cos(a) * s };
  };
  G.bulgeForSpan = (span) => Math.sign(span) * Math.tan(Math.abs(span) / 4) / 2;

  // ---------- Bézier cubiche ----------
  G.bezPoint = (p0, p1, p2, p3, t) => {
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
  };
  G.bezDeriv = (p0, p1, p2, p3, t) => {
    const u = 1 - t;
    const a = 3 * u * u, b = 6 * u * t, c = 3 * t * t;
    return {
      x: a * (p1.x - p0.x) + b * (p2.x - p1.x) + c * (p3.x - p2.x),
      y: a * (p1.y - p0.y) + b * (p2.y - p1.y) + c * (p3.y - p2.y)
    };
  };
  G.bezSplit = (p0, p1, p2, p3, t) => {
    const a = G.lerp(p0, p1, t), b = G.lerp(p1, p2, t), c = G.lerp(p2, p3, t);
    const d = G.lerp(a, b, t), e = G.lerp(b, c, t), f = G.lerp(d, e, t);
    return [[p0, a, d, f], [f, e, c, p3]];
  };

  // ---------- Funzioni generiche sulle forme parametriche ----------
  G.isCurve = (s) => s.type === 'line' || s.type === 'arc' || s.type === 'bezier';

  G.shapePoint = (s, t) => {
    if (s.type === 'line') return G.lerp(s.p1, s.p2, t);
    if (s.type === 'arc') {
      const g = G.arcGeom(s.p1, s.p2, s.bulge);
      return g ? G.arcPoint(g, t) : G.lerp(s.p1, s.p2, t);
    }
    if (s.type === 'bezier') return G.bezPoint(s.p1, s.c1, s.c2, s.p2, t);
    return null;
  };
  G.shapeTangent = (s, t) => {
    if (s.type === 'line') return G.norm(G.sub(s.p2, s.p1));
    if (s.type === 'arc') {
      const g = G.arcGeom(s.p1, s.p2, s.bulge);
      return g ? G.arcTangent(g, t) : G.norm(G.sub(s.p2, s.p1));
    }
    if (s.type === 'bezier') {
      let d = G.bezDeriv(s.p1, s.c1, s.c2, s.p2, t);
      if (G.len(d) < 1e-9) d = G.sub(G.bezPoint(s.p1, s.c1, s.c2, s.p2, Math.min(1, t + 1e-3)), G.bezPoint(s.p1, s.c1, s.c2, s.p2, Math.max(0, t - 1e-3)));
      return G.norm(d);
    }
    return { x: 1, y: 0 };
  };

  // Polilinea di approssimazione (per snap, intersezioni, lunghezze)
  G.shapePolyline = (s, n) => {
    if (s.type === 'line') return [s.p1, s.p2];
    if (s.type === 'polygon') return s.closed ? [...s.points, s.points[0]] : s.points.slice();
    if (s.type === 'arc' || s.type === 'bezier') {
      if (s.type === 'arc' && !G.arcGeom(s.p1, s.p2, s.bulge)) return [s.p1, s.p2];
      const N = n || 64, out = [];
      for (let i = 0; i <= N; i++) out.push(G.shapePoint(s, i / N));
      return out;
    }
    return [];
  };

  G.lengthTable = (s) => {
    const N = s.type === 'line' ? 1 : 256;
    const ts = [0], ls = [0];
    let prev = G.shapePoint(s, 0), acc = 0;
    for (let i = 1; i <= N; i++) {
      const t = i / N, p = G.shapePoint(s, t);
      acc += G.dist(prev, p); ts.push(t); ls.push(acc); prev = p;
    }
    return { ts, ls, total: acc };
  };
  G.shapeLength = (s) => G.lengthTable(s).total;

  // t corrispondente a una frazione di lunghezza (0..1)
  G.tAtFraction = (s, f, table) => {
    if (s.type === 'line') return f;
    const tb = table || G.lengthTable(s);
    const target = f * tb.total;
    let lo = 0, hi = tb.ls.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tb.ls[m] < target) lo = m; else hi = m; }
    const seg = tb.ls[hi] - tb.ls[lo];
    const k = seg > 1e-12 ? (target - tb.ls[lo]) / seg : 0;
    return tb.ts[lo] + (tb.ts[hi] - tb.ts[lo]) * k;
  };

  // Punto più vicino su una forma (ritorna anche t / indice lato)
  G.nearestOnShape = (s, p) => {
    if (s.type === 'line') { const r = G.nearestOnSeg(p, s.p1, s.p2); return { p: r.p, t: r.t, d: r.d }; }
    if (s.type === 'polygon') {
      const pts = G.shapePolyline(s);
      let best = null;
      for (let i = 0; i < pts.length - 1; i++) {
        const r = G.nearestOnSeg(p, pts[i], pts[i + 1]);
        if (!best || r.d < best.d) best = { p: r.p, t: r.t, d: r.d, edge: i };
      }
      return best;
    }
    if (s.type === 'arc' || s.type === 'bezier') {
      const N = 96;
      let bt = 0, bd = Infinity;
      for (let i = 0; i <= N; i++) {
        const t = i / N, d = G.dist(p, G.shapePoint(s, t));
        if (d < bd) { bd = d; bt = t; }
      }
      // raffinamento
      let step = 1 / N;
      for (let k = 0; k < 20; k++) {
        step /= 2;
        for (const t of [bt - step, bt + step]) {
          if (t < 0 || t > 1) continue;
          const d = G.dist(p, G.shapePoint(s, t));
          if (d < bd) { bd = d; bt = t; }
        }
      }
      return { p: G.shapePoint(s, bt), t: bt, d: bd };
    }
    return null;
  };

  // Divide una forma parametrica ai parametri ts (ordinati, in (0,1))
  G.splitShape = (s, ts) => {
    const sorted = ts.filter(t => t > 1e-6 && t < 1 - 1e-6).sort((a, b) => a - b);
    if (!sorted.length) return [s];
    const base = JSON.parse(JSON.stringify(s));
    delete base.id;
    const out = [];
    if (s.type === 'line') {
      const pts = [s.p1, ...sorted.map(t => G.lerp(s.p1, s.p2, t)), s.p2];
      for (let i = 0; i < pts.length - 1; i++) out.push({ ...JSON.parse(JSON.stringify(base)), p1: G.clone(pts[i]), p2: G.clone(pts[i + 1]) });
    } else if (s.type === 'arc') {
      const g = G.arcGeom(s.p1, s.p2, s.bulge);
      const bounds = [0, ...sorted, 1];
      for (let i = 0; i < bounds.length - 1; i++) {
        const a = bounds[i], b = bounds[i + 1];
        const pa = g ? G.arcPoint(g, a) : G.lerp(s.p1, s.p2, a);
        const pb = g ? G.arcPoint(g, b) : G.lerp(s.p1, s.p2, b);
        const bul = g ? G.bulgeForSpan(g.span * (b - a)) : 0;
        out.push({ ...JSON.parse(JSON.stringify(base)), p1: pa, p2: pb, bulge: bul });
      }
    } else if (s.type === 'bezier') {
      let cur = [s.p1, s.c1, s.c2, s.p2];
      let consumed = 0;
      for (const t of sorted) {
        const local = (t - consumed) / (1 - consumed);
        const [a, b] = G.bezSplit(cur[0], cur[1], cur[2], cur[3], local);
        out.push({ ...JSON.parse(JSON.stringify(base)), p1: G.clone(a[0]), c1: G.clone(a[1]), c2: G.clone(a[2]), p2: G.clone(a[3]) });
        cur = b; consumed = t;
      }
      out.push({ ...JSON.parse(JSON.stringify(base)), p1: G.clone(cur[0]), c1: G.clone(cur[1]), c2: G.clone(cur[2]), p2: G.clone(cur[3]) });
    }
    // le frecce restano solo agli estremi originali
    if (out.length > 1 && base.style) {
      for (let i = 0; i < out.length; i++) {
        out[i].style = { ...base.style };
        if (i > 0) out[i].style.arrowStart = 'none';
        if (i < out.length - 1) out[i].style.arrowEnd = 'none';
      }
    }
    return out;
  };

  // ---------- Trasformazioni ----------
  G.mapShapePoints = (s, f) => {
    for (const k of ['p1', 'p2', 'c1', 'c2']) if (s[k]) s[k] = f(s[k]);
    if (s.points) s.points = s.points.map(f);
    if (s.type === 'symbol' || s.type === 'text' || s.type === 'point') {
      const q = f({ x: s.x, y: s.y }); s.x = q.x; s.y = q.y;
    }
  };

  G.shapeKeyPoints = (s) => {
    switch (s.type) {
      case 'line': return [s.p1, s.p2];
      case 'arc': return [s.p1, s.p2, G.arcMid(s.p1, s.p2, s.bulge)];
      case 'bezier': return [s.p1, s.p2];
      case 'polygon': return s.points.slice();
      default: return [{ x: s.x, y: s.y }];
    }
  };

  // ---------- Valutatore di espressioni sicuro (per rapporti e distanze) ----------
  // Supporta + - * / ^ ( ), numeri, pi, phi, sqrt(), sin/cos/tan (in gradi)
  G.evalExpr = (str) => {
    const src = String(str).replace(/,/g, '.').replace(/√/g, 'sqrt').replace(/φ/g, 'phi').replace(/π/g, 'pi').toLowerCase();
    let i = 0;
    const ws = () => { while (src[i] === ' ') i++; };
    const fns = { sqrt: Math.sqrt, sin: (x) => Math.sin(G.rad(x)), cos: (x) => Math.cos(G.rad(x)), tan: (x) => Math.tan(G.rad(x)) };
    const consts = { pi: Math.PI, phi: (1 + Math.sqrt(5)) / 2 };
    function expr() { let v = term(); ws(); while (src[i] === '+' || src[i] === '-') { const op = src[i++]; const r = term(); v = op === '+' ? v + r : v - r; ws(); } return v; }
    function term() { let v = power(); ws(); while (src[i] === '*' || src[i] === '/') { const op = src[i++]; const r = power(); v = op === '*' ? v * r : v / r; ws(); } return v; }
    function power() { const b = unary(); ws(); if (src[i] === '^') { i++; return Math.pow(b, power()); } return b; }
    function unary() { ws(); if (src[i] === '-') { i++; return -unary(); } if (src[i] === '+') { i++; return unary(); } return atom(); }
    function atom() {
      ws();
      if (src[i] === '(') { i++; const v = expr(); ws(); if (src[i] !== ')') throw new Error('")" mancante'); i++; return v; }
      const num = /^\d*\.?\d+(e[-+]?\d+)?/.exec(src.slice(i));
      if (num) { i += num[0].length; return parseFloat(num[0]); }
      const id = /^[a-z]+/.exec(src.slice(i));
      if (id) {
        i += id[0].length;
        if (id[0] in consts) return consts[id[0]];
        if (id[0] in fns) { ws(); if (src[i] !== '(') throw new Error('"(" mancante'); i++; const v = expr(); ws(); if (src[i] !== ')') throw new Error('")" mancante'); i++; return fns[id[0]](v); }
        throw new Error('Simbolo sconosciuto: ' + id[0]);
      }
      throw new Error('Espressione non valida');
    }
    const v = expr(); ws();
    if (i < src.length) throw new Error('Espressione non valida');
    if (!isFinite(v)) throw new Error('Risultato non finito');
    return v;
  };

  window.OD = window.OD || {};
  window.OD.G = G;
})();
