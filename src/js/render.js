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
      case 'line': case 'arc': case 'bezier': case 'polygon': {
        const st = s.style || R.makeStyle('edge');
        let fill = 'none';
        if (s.type === 'polygon' && s.closed && s.fill && s.fill !== 'none') fill = s.fill;
        let out = '';
        if (fill !== 'none') out += `<path d="${R.pathD(s)}" fill="${esc(fill)}" stroke="none"/>`;
        out += `<path d="${R.pathD(s)}" ${R.strokeAttrs(st, dashScale)}/>`;
        const size = st.arrowSize || 3;
        const open = s.type !== 'polygon' || !s.closed;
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
      case 'point': {
        if (opts.exportMode && !opts.exportPoints) return '';
        const r = opts.exportMode ? 0.5 : (opts.pointRadius || 0.6);
        const col = opts.exportMode ? (s.color || '#000') : '#d0342c';
        return `<g${idAttr}><circle cx="${f(s.x)}" cy="${f(s.y)}" r="${f(r)}" fill="${esc(col)}"/></g>`;
      }
    }
    return '';
  };

  R.pageContent = (page, opts) => page.shapes.map(s => R.shapeSVG(s, opts)).join('\n');

  // Riquadro di ingombro approssimato di una forma
  R.shapeBBox = (s) => {
    let pts = [];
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
    }
    if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };

  // ---------- Esportazione ----------
  function exportOpts(doc) {
    return { exportMode: true, exportPoints: !!doc.settings.exportPoints, dashScale: doc.settings.dashScale || 1 };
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
    out += `<g id="content">\n${R.pageContent(page, exportOpts(doc))}\n</g>\n</svg>\n`;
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
        out += R.pageContent(p, o) + '\n</g>\n';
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
      out += R.pageContent(p, o) + '\n</g>\n';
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
