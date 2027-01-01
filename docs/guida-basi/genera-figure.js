// Genera le figure della guida alle basi usando il programma: schemi delle pieghe (valle/monte),
// costruiti dove possibile con gli strumenti Costruisci (G) e Coniglio (O) tramite clic reali,
// verificati con "Verifica piegabilità" (Maekawa e Kawasaki), e forme piegate.
// Uscita: fig/*.svg, fig/uso-verifica.png, fig/verifica.json, basi-di-partenza.origami
// Uso: node docs/guida-basi/genera-figure.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const OUT = __dirname, FIG = path.join(OUT, 'fig');
fs.mkdirSync(FIG, { recursive: true });

const S2 = Math.SQRT2, T = S2 - 1, a = T / 2;            // tan 22,5° e metà
const U = (x, y) => ({ x: 20 + 100 * x, y: 20 + 100 * y }); // foglio unitario → mm (quadrato 20..120)

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
  await page.waitForTimeout(400);

  await page.evaluate(() => {
    const st = OD.app.st, R = OD.R;
    st.doc.title = 'Basi di partenza';
    st.doc.page = { width: 140, height: 140 };
    st.doc.settings.layout.show = false;
    const pg = () => st.doc.pages[st.pageIdx].shapes;
    const id = () => 'b' + Math.random().toString(36).slice(2, 10);
    window.H = {
      newPage(name, first, paper) {
        if (!first) OD.app.runCmd('addPage');
        st.doc.pages[st.pageIdx].name = name;
        if (paper !== false) pg().push({ id: id(), type: 'polygon', closed: true, fill: '#ffffff', style: R.makeStyle('edge'), points: [{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 120 }, { x: 20, y: 120 }] });
        st.sel.clear(); OD.app.renderAll(); OD.app.zoomFit();
      },
      line(p, q, preset) { const inner = preset === 'inner'; const style = R.makeStyle(inner ? 'edge' : preset); if (inner) style.width = 0.3; pg().push({ id: id(), type: 'line', p1: p, p2: q, style }); },
      poly(pts, fill) { pg().push({ id: id(), type: 'polygon', closed: true, fill: fill || '#dbe7f7', style: R.makeStyle('edge'), points: pts }); },
      label(x, y, text, o) { o = o || {}; pg().push({ id: id(), type: 'text', x, y, text, size: o.size || 4.6, anchor: o.anchor || 'middle', bold: o.bold !== false, color: o.color || '#000000', font: 'Arial, Helvetica, sans-serif' }); },
      check() { return OD.ext.cpCheck(st.doc.pages[st.pageIdx]).map(r => ({ ok: r.ok, msg: r.msg, x: +r.p.x.toFixed(2), y: +r.p.y.toFixed(2) })); },
      count() { return pg().filter(s => s.type === 'line').length; },
      render() { st.sel.clear(); OD.app.setTool('select'); OD.app.renderAll(); },
      svg() { return OD.app.exportPage(); }
    };
  });
  const H = (fn, ...args) => page.evaluate(([fn, args]) => window.H[fn](...args), [fn, args]);
  const toScreen = (p) => page.evaluate((p) => { const v = OD.app.st.view, r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.left + v.x + p.x * v.zoom, y: r.top + v.y + p.y * v.zoom }; }, p);
  const tapAt = async (p) => { const s = await toScreen(p); await page.mouse.move(s.x, s.y, { steps: 3 }); await page.mouse.click(s.x, s.y); };
  const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });

  async function construct(mode, picks, choose, style) {
    await page.evaluate(() => OD.app.setTool('construct'));
    await page.selectOption('#tool-options select[data-opt="axmode"]', mode);
    await page.click(`#tool-options [data-style="${style || 'valley'}"]`);
    for (const p of picks) await tapAt(p);
    if (choose) await tapAt(choose);
    await page.keyboard.press('Escape');
  }
  async function rabbit(v1, v2, v3, side) {
    await page.evaluate(() => OD.app.setTool('rabbit'));
    for (const p of [v1, v2, v3, side]) await tapAt(p);
    await page.keyboard.press('Escape');
  }
  const verifica = {};
  async function save(name, check) {
    await H('render');
    if (check) {
      const r = await H('check');
      verifica[name] = r;
      const bad = r.filter(q => !q.ok);
      console.log(name.padEnd(16), `${r.length} vertici interni, ${bad.length ? 'ERRORI: ' + JSON.stringify(bad) : 'tutti piegabili'}`);
      if (bad.length) process.exitCode = 1;
    }
    fs.writeFileSync(path.join(FIG, name + '.svg'), await H('svg'));
  }
  const [A, B, C, D, O] = [U(0, 0), U(1, 0), U(1, 1), U(0, 1), U(0.5, 0.5)];
  const [Mt, Mr, Mb, Ml] = [U(0.5, 0), U(1, 0.5), U(0.5, 1), U(0, 0.5)];
  const L = (p, q, s) => H('line', p, q, s);
  const lab = (p, t, dx, dy, o) => H('label', p.x + (dx || 0), p.y + (dy || 0), t, o);
  const corners = async () => { await lab(A, 'A', -4, -1.5); await lab(B, 'B', 4, -1.5); await lab(C, 'C', 4, 5); await lab(D, 'D', -4, 5); };

  // ============ schemi delle pieghe (lato bianco verso l'alto) ============
  await H('newPage', 'Libro — schema', true);
  await L(Mt, Mb, 'valley'); await corners();
  await save('cp-libro', true);

  await H('newPage', 'Armadio — schema');
  await L(Mt, Mb, 'crease'); await L(U(0.25, 0), U(0.25, 1), 'valley'); await L(U(0.75, 0), U(0.75, 1), 'valley'); await corners();
  await save('cp-armadio', true);

  await H('newPage', 'Blintz — schema');
  await L(A, C, 'crease'); await L(B, D, 'crease');
  for (const [p, q] of [[Mt, Mr], [Mr, Mb], [Mb, Ml], [Ml, Mt]]) await L(p, q, 'valley');
  await corners();
  await save('cp-blintz', true);

  // Aquilone: diagonale segnata, poi le due bisettrici con Costruisci · 3 (linea su linea): bordo e diagonale
  await H('newPage', 'Aquilone — schema');
  await L(A, C, 'crease');
  await construct('a3', [U(0.6, 0), U(0.6, 0.6)], U(0.75, 0.31));   // bordo AB e diagonale AC
  await construct('a3', [U(0, 0.6), U(0.6, 0.6)], U(0.31, 0.75));   // bordo AD e diagonale AC
  if (await H('count') !== 3) throw new Error('Costruisci: attese 3 linee nello schema dell\'aquilone');
  await corners();
  await save('cp-aquilone', true);

  await H('newPage', 'Bomba d\'acqua — schema');
  await L(A, C, 'valley'); await L(B, D, 'valley'); await L(Ml, Mr, 'mountain'); await L(Mt, Mb, 'crease'); await corners();
  await save('cp-bomba', true);

  await H('newPage', 'Preliminare — schema');
  await L(Mt, Mb, 'valley'); await L(Ml, Mr, 'valley'); await L(B, D, 'mountain'); await L(A, C, 'crease'); await corners();
  await save('cp-preliminare', true);

  // Pesce: due pieghe di coniglio con lo strumento Coniglio (O), sui triangoli ABC e ADC
  await H('newPage', 'Pesce — schema');
  await L(A, C, 'crease');
  await rabbit(A, B, C, U(0.62, 0.02));
  await rabbit(A, D, C, U(0.02, 0.62));
  if (await H('count') !== 9) throw new Error('Coniglio: attese 9 linee nello schema del pesce');
  await corners();
  await save('cp-pesce', true);

  // Uccello
  {
    const [Lq, Tq, Rq, Bq] = [U(a, 0.5), U(0.5, a), U(1 - a, 0.5), U(0.5, 1 - a)];
    await H('newPage', 'Uccello — schema');
    await L(A, C, 'crease');
    for (const v of [Lq, Tq, Rq, Bq]) await L(v, O, 'valley');
    await L(B, D, 'mountain');
    await L(Lq, Tq, 'mountain'); await L(Rq, Bq, 'mountain');
    for (const [p, q] of [[A, Lq], [A, Tq], [C, Rq], [C, Bq], [B, Tq], [B, Rq], [D, Bq], [D, Lq]]) await L(p, q, 'valley');
    await corners();
    await save('cp-uccello', true);
    // schermata della verifica di piegabilità sullo stesso schema
    await page.evaluate(() => { OD.app.runCmd('cpCheck'); OD.app.renderAll(); });
    await page.waitForTimeout(200);
    const c = await page.locator('#canvas').boundingBox();
    const tl = await toScreen({ x: 10, y: 10 }), br = await toScreen({ x: 130, y: 130 });
    await page.screenshot({ path: path.join(FIG, 'uso-verifica.png'), clip: { x: Math.max(c.x, tl.x), y: Math.max(c.y, tl.y), width: Math.min(br.x, c.x + c.width) - Math.max(c.x, tl.x), height: Math.min(br.y, c.y + c.height) - Math.max(c.y, tl.y) } });
    await page.evaluate(() => { OD.app.runCmd('cpCheck'); OD.app.renderAll(); });
  }

  // ============ forme piegate (vista dal davanti) ============
  // coordinate in unità del foglio, asse verticale al centro della pagina
  const SC = 80;
  const F = (x, y, oy) => ({ x: 70 + SC * x, y: (oy == null ? 20 : oy) + SC * y });
  async function folded(name, title, outline, lines, oy) {
    await H('newPage', title, false, false);
    await H('poly', outline.map(p => F(p[0], p[1], oy)));
    for (const [p, q, s] of lines) await L(F(p[0], p[1], oy), F(q[0], q[1], oy), s || 'edge');
    await save(name);
  }
  // 'inner': bordi della carta all'interno della sagoma (stile Bordo carta, più sottile)
  const h = S2 / 2;
  await folded('fold-libro', 'Libro — piegata', [[-0.25, 0], [0.25, 0], [0.25, 1], [-0.25, 1]], [], 30);
  await folded('fold-armadio', 'Armadio — piegata', [[-0.25, 0], [0.25, 0], [0.25, 1], [-0.25, 1]], [[[0, 0], [0, 1], 'inner']], 30);
  await folded('fold-blintz', 'Blintz — piegata', [[0, 0], [h / 2, h / 2], [0, h], [-h / 2, h / 2]],
    [[[0, 0], [0, h], 'inner'], [[-h / 2, h / 2], [h / 2, h / 2], 'inner']], 41.7);
  await folded('fold-aquilone', 'Aquilone — piegata', [[0, 0], [T, 1], [0, S2], [-T, 1]],
    [[[0, 0], [0, 1], 'inner'], [[T, 1], [0, 1], 'inner'], [[-T, 1], [0, 1], 'inner'], [[0, 1], [0, S2], 'crease']], 13.4);
  await folded('fold-bomba', 'Bomba d\'acqua — piegata', [[0, 0], [0.5, 0.5], [-0.5, 0.5]], [[[0, 0], [0, 0.5], 'inner']], 50);
  await folded('fold-preliminare', 'Preliminare — piegata', [[0, 0], [h / 2, h / 2], [0, h], [-h / 2, h / 2]], [[[0, 0], [0, h], 'inner']], 41.7);
  await folded('fold-pesce', 'Pesce — piegata', [[0, 0], [1 - h, h], [0, S2], [h - 1, h]],
    [[[0, 0], [0, T], 'inner'], [[0, h], [0, S2], 'inner'],
     [[1 - h, h], [0, h], 'inner'], [[h - 1, h], [0, h], 'inner'], [[1 - h, h], [0, T], 'inner'], [[h - 1, h], [0, T], 'inner'], [[0, T], [0, h], 'inner']], 13.4);
  await folded('fold-uccello', 'Uccello — piegata', [[0, 0], [a, 0.5], [0, 1], [-a, 0.5]],
    [[[-a, 0.5], [a, 0.5], 'inner'], [[0, 0], [0, 0.5], 'crease'], [[0, 0.5], [0, 1], 'inner']], 30);

  fs.writeFileSync(path.join(FIG, 'verifica.json'), JSON.stringify(verifica, null, 1));
  fs.writeFileSync(path.join(OUT, 'basi-di-partenza.origami'), await page.evaluate(() => OD.app.docJson()));
  if (errs.length) { console.log('Errori:', errs); process.exitCode = 1; }
  console.log('Figure create in', FIG);
  await browser.close();
})();
