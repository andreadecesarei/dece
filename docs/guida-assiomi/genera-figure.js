// Genera le figure della guida usando il programma: ogni piega è costruita con lo strumento
// Costruisci (G) tramite clic reali, come farebbe una persona. Uscita: fig/*.svg, schermate, progetto.
// Uso: node docs/guida-assiomi/genera-figure.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const OUT = __dirname, FIG = path.join(OUT, 'fig');
fs.mkdirSync(FIG, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
  await page.waitForTimeout(400);

  // ---- utilità nel programma
  await page.evaluate(() => {
    const st = OD.app.st, R = OD.R, G = OD.G;
    st.doc.title = 'Assiomi di Huzita–Hatori';
    st.doc.page = { width: 140, height: 140 };
    st.doc.settings.layout.show = false;
    const pg = () => st.doc.pages[st.pageIdx].shapes;
    const id = () => 'g' + Math.random().toString(36).slice(2, 10);
    window.H = {
      newPage(name, first) {
        if (!first) OD.app.runCmd('addPage');
        st.doc.pages[st.pageIdx].name = name;
        pg().push({ id: id(), type: 'polygon', closed: true, fill: '#ffffff', style: R.makeStyle('edge'), points: [{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 120 }, { x: 20, y: 120 }] });
        st.sel.clear(); OD.app.renderAll(); OD.app.zoomFit();
      },
      pt(x, y, color) { pg().push({ id: id(), type: 'circle', c: { x, y }, r: 1.25, fill: color || '#d0342c', style: Object.assign(R.makeStyle('edge'), { width: 0.25, color: color || '#d0342c' }) }); },
      hollow(x, y, color) { pg().push({ id: id(), type: 'circle', c: { x, y }, r: 1.25, fill: '#ffffff', style: Object.assign(R.makeStyle('edge'), { width: 0.45, color: color || '#1e7a3c' }) }); },
      label(x, y, text, o) { o = o || {}; pg().push({ id: id(), type: 'text', x, y, text, size: o.size || 4.6, anchor: o.anchor || 'middle', bold: o.bold !== false, color: o.color || '#000000', font: 'Arial, Helvetica, sans-serif' }); },
      given(x1, y1, x2, y2) { pg().push({ id: id(), type: 'line', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, style: Object.assign(R.makeStyle('crease'), { color: '#2f6fde', width: 0.45 }) }); },
      arrow(P, Q, bulge) { pg().push({ id: id(), type: 'arc', p1: P, p2: Q, bulge: bulge == null ? 0.25 : bulge, style: Object.assign(R.makeStyle('arrowValley'), { width: 0.3, arrowSize: 2.6 }) }); },
      folds() { return pg().filter(s => s.type === 'line' && s.style && (s.style.preset === 'valley' || s.style.preset === 'guide')); },
      lastFold() { const f = H.folds(); return f[f.length - 1]; },
      reflect(P, line) { return G.reflect(G.lineThrough(line.p1, line.p2), P); },
      render() { st.sel.clear(); OD.app.setTool('select'); OD.app.renderAll(); },
      svg() { return OD.app.exportPage(); }
    };
  });
  const H = (fn, ...a) => page.evaluate(([fn, a]) => window.H[fn](...a), [fn, a]);
  const toScreen = (p) => page.evaluate((p) => { const v = OD.app.st.view, r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.left + v.x + p.x * v.zoom, y: r.top + v.y + p.y * v.zoom }; }, p);
  const tapAt = async (p) => { const s = await toScreen(p); await page.mouse.move(s.x, s.y, { steps: 3 }); await page.mouse.click(s.x, s.y); };
  const hoverAt = async (p) => { const s = await toScreen(p); await page.mouse.move(s.x, s.y, { steps: 3 }); };

  // Usa lo strumento Costruisci: modalità, stile, clic sugli elementi, eventuale clic di scelta
  async function construct(mode, picks, choose, style, shot) {
    await page.evaluate(() => OD.app.setTool('construct'));
    await page.selectOption('#tool-options select[data-opt="axmode"]', mode);
    await page.click(`#tool-options [data-style="${style || 'valley'}"]`);
    for (const p of picks) await tapAt(p);
    if (choose) {
      await hoverAt(choose);
      if (shot) await shot();
      await tapAt(choose);
    }
    const msg = await page.textContent('#toast').catch(() => '');
    await page.keyboard.press('Escape');
    return msg;
  }
  const save = async (name) => {
    // soluzioni alternative (stile "guida"): grigio scuro tratteggiato, ben visibili anche in stampa
    await page.evaluate(() => { const st = OD.app.st; for (const s of st.doc.pages[st.pageIdx].shapes) if (s.type === 'line' && s.style && s.style.preset === 'guide') Object.assign(s.style, { color: '#8c8c8c', width: 0.35, dash: 'dashed', preset: 'guide' }); });
    await H('render'); fs.writeFileSync(path.join(FIG, name + '.svg'), await H('svg')); };
  const P = (x, y) => ({ x, y });

  // ================= 1 · per due punti
  await H('newPage', '1 · Per due punti', true);
  await H('pt', 35, 95); await H('pt', 100, 40);
  await H('label', 30, 92, 'P'); await H('label', 105, 37, 'Q');
  await construct('a1', [P(35, 95), P(100, 40)]);
  await save('a1');

  // ================= 2 · punto su punto
  await H('newPage', '2 · Punto su punto');
  await H('pt', 38, 92); await H('pt', 96, 48);
  await H('label', 33, 99, 'P'); await H('label', 102, 45, 'Q');
  await construct('a2', [P(38, 92), P(96, 48)]);
  await H('arrow', P(40, 89), P(94, 50), -0.35);
  await save('a2');

  // ================= 3 · linea su linea (incidenti: due soluzioni)
  await H('newPage', '3 · Linea su linea');
  await H('given', 20, 45, 120, 75); await H('given', 20, 105, 105, 20);
  await H('label', 26, 41, 'L₁'); await H('label', 101, 31, 'L₂', { anchor: 'start' });
  const X3 = await page.evaluate(() => { const G = OD.G; return G.lineIntersect(G.lineThrough({ x: 20, y: 45 }, { x: 120, y: 75 }), G.lineThrough({ x: 20, y: 105 }, { x: 105, y: 20 })); });
  const sol3 = await page.evaluate(() => { const G = OD.G; return G.axioms.a3(G.lineThrough({ x: 20, y: 45 }, { x: 120, y: 75 }), G.lineThrough({ x: 20, y: 105 }, { x: 105, y: 20 })); });
  const onLine = (F, t) => ({ x: F.p.x + F.d.x * t, y: F.p.y + F.d.y * t });
  let shot3 = async () => {
    const c = await page.locator('#canvas').boundingBox();
    await page.screenshot({ path: path.join(FIG, 'uso-scelta-soluzioni.png'), clip: { x: c.x, y: c.y, width: c.width, height: c.height } });
  };
  await construct('a3', [P(105, 70.5), P(90, 35)], onLine(sol3[0], 25), 'valley', shot3);
  await construct('a3', [P(105, 70.5), P(90, 35)], onLine(sol3[1], 25), 'guide');
  await H('pt', X3.x, X3.y, '#555555');
  await save('a3');

  // ================= 3b · linee parallele
  await H('newPage', '3 · Linea su linea (parallele)');
  await H('given', 20, 45, 120, 65); await H('given', 20, 95, 120, 115);
  await H('label', 26, 40, 'L₁'); await H('label', 26, 90, 'L₂');
  await construct('a3', [P(70, 55), P(70, 105)]);
  await save('a3b');

  // ================= 4 · perpendicolare per un punto
  await H('newPage', '4 · Perpendicolare per un punto');
  await H('given', 20, 110, 120, 50);
  await H('pt', 52, 48);
  await H('label', 24, 105, 'L', { anchor: 'start' }); await H('label', 46, 45, 'P');
  await construct('a4', [P(100, 62), P(52, 48)]);
  await save('a4');

  // ================= 5 · punto su linea passando per un punto (due soluzioni)
  await H('newPage', '5 · Punto su linea, per un punto');
  await H('given', 20, 100, 120, 100);
  await H('pt', 42, 38); await H('pt', 72, 66);
  await H('label', 37, 35, 'P₁'); await H('label', 78, 63, 'P₂', { anchor: 'start' }); await H('label', 115, 96, 'L', { anchor: 'end' });
  const sol5 = await page.evaluate(() => { const G = OD.G; return G.axioms.a5({ x: 42, y: 38 }, G.lineThrough({ x: 20, y: 100 }, { x: 120, y: 100 }), { x: 72, y: 66 }); });
  await construct('a5', [P(42, 38), P(30, 100), P(72, 66)], onLine(sol5[0], 18));
  await construct('a5', [P(42, 38), P(30, 100), P(72, 66)], onLine(sol5[1], 18), 'guide');
  {
    const imgs = await page.evaluate((sols) => sols.map(F => OD.G.reflect(F, { x: 42, y: 38 })), sol5);
    for (const q of imgs) await H('hollow', q.x, q.y);
    await H('arrow', P(43, 40), P(imgs[0].x, imgs[0].y - 1.8), 0.3);
    await H('label', imgs[0].x, imgs[0].y + 7, 'P₁′', { color: '#1e7a3c' });
    await H('label', imgs[1].x, imgs[1].y + 7, 'P₁″', { color: '#1e7a3c' });
  }
  await save('a5');

  // ================= 6 · due punti su due linee (fino a tre soluzioni)
  // configurazione cercata perché abbia tre soluzioni che attraversano il foglio
  const cfg6 = await page.evaluate(() => {
    const G = OD.G; let best = null;
    const inside = (p) => p.x > 22 && p.x < 118 && p.y > 22 && p.y < 118;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 20000 && !best; i++) {
      const P1 = { x: 25 + rnd() * 90, y: 25 + rnd() * 90 }, P2 = { x: 25 + rnd() * 90, y: 25 + rnd() * 90 };
      const y1 = 30 + rnd() * 80, x2 = 30 + rnd() * 80;
      const L1 = G.lineThrough({ x: 20, y: y1 }, { x: 120, y: y1 }), L2 = G.lineThrough({ x: x2, y: 20 }, { x: x2, y: 120 });
      if (G.dist(P1, P2) < 30 || Math.abs(P1.y - y1) < 15 || Math.abs(P2.x - x2) < 15) continue;
      const sols = G.axioms.a6(P1, L1, P2, L2);
      if (sols.length !== 3) continue;
      const ok = sols.every(F => { const a = G.reflect(F, P1), b = G.reflect(F, P2); return inside(a) && inside(b) && inside(G.projOnLine(F, { x: 70, y: 70 })); });
      const sep = Math.min(...sols.map((F, i) => Math.min(...sols.filter((_, j) => j !== i).map(Q => Math.abs(G.cross(F.d, Q.d)) + 0.02 * G.dist(G.projOnLine(F, P1), G.projOnLine(Q, P1))))));
      if (ok && sep > 0.25) best = { P1, P2, y1, x2, sols };
    }
    return best;
  });
  if (!cfg6) throw new Error('nessuna configurazione a tre soluzioni');
  await H('newPage', '6 · Due punti su due linee');
  {
    const { P1, P2, y1, x2, sols } = cfg6;
    await H('given', 20, y1, 120, y1); await H('given', x2, 20, x2, 120);
    await H('pt', P1.x, P1.y); await H('pt', P2.x, P2.y);
    await H('label', P1.x - 5, P1.y - 2.5, 'P₁'); await H('label', P2.x + 5, P2.y - 2.5, 'P₂');
    await H('label', 23, y1 - 2.5, 'L₁', { anchor: 'start' }); await H('label', x2 + 2.5, 26, 'L₂', { anchor: 'start' });
    const lx = (x2 + 20) / 2, ly = (y1 + 20) / 2;
    const pickL1 = P(Math.abs(25 - x2) > 8 ? 25 : 115, y1), pickL2 = P(x2, Math.abs(25 - y1) > 8 ? 25 : 115);
    const mid = (F) => OD_mid(F);
    function OD_mid(F) { return { x: F.p.x, y: F.p.y }; }
    let shot6 = async () => {
      const c = await page.locator('#canvas').boundingBox(), o = await page.locator('#left').boundingBox();
      await page.screenshot({ path: path.join(FIG, 'uso-assioma6.png'), clip: { x: o.x, y: c.y, width: c.x + c.width - o.x, height: c.height } });
    };
    const choosePts = await page.evaluate(([sols]) => sols.map(F => OD.G.projOnLine(F, { x: 70, y: 70 })), [sols]);
    // le tre soluzioni: la prima a valle, le altre come guide
    const near = (F, q) => q;
    for (let i = 0; i < 3; i++) {
      const F = sols[i]; const q = await page.evaluate(([F, q]) => { const G = OD.G; const c = G.projOnLine(F, q); return G.add(c, G.mul(F.d, 12)); }, [F, choosePts[i]]);
      await construct('a6', [P1, pickL1, P2, pickL2], q, i === 0 ? 'valley' : 'guide', i === 0 ? shot6 : null);
    }
    const im = await page.evaluate(([F, P1, P2]) => [OD.G.reflect(F, P1), OD.G.reflect(F, P2)], [sols[0], P1, P2]);
    await H('hollow', im[0].x, im[0].y); await H('hollow', im[1].x, im[1].y);
    await H('label', im[0].x + 4, im[0].y + 6, 'P₁′', { color: '#1e7a3c' }); await H('label', im[1].x + 5, im[1].y + 6, 'P₂′', { color: '#1e7a3c' });
  }
  await save('a6');

  // ================= 7 · punto su linea, perpendicolare a una linea
  await H('newPage', '7 · Punto su linea, ⟂ a una linea');
  await H('given', 60, 20, 110, 120); await H('given', 20, 55, 120, 55);
  await H('pt', 35, 92);
  await H('label', 30, 89, 'P'); await H('label', 72, 30, 'L₁', { anchor: 'start' }); await H('label', 23, 51, 'L₂', { anchor: 'start' });
  await construct('a7', [P(35, 92), P(102.5, 105), P(100, 55)]);
  {
    const f = await H('lastFold'); const q = await H('reflect', P(35, 92), f);
    await H('hollow', q.x, q.y); await H('label', q.x + 6, q.y + 2, 'P′', { color: '#1e7a3c' });
    await H('arrow', P(37, 90.5), P(q.x - 2, q.y - 1.2), -0.3);
  }
  await save('a7');

  // ================= Applicazione: dividere un lato in terzi
  await H('newPage', 'Terzi');
  await construct('a1', [P(20, 120), P(120, 20)], null, 'crease');            // diagonale
  await construct('a3', [P(45, 20), P(95, 120)], null, 'crease');             // metà: lato in alto su lato in basso
  await construct('a1', [P(20, 20), P(120, 70)], null, 'crease');             // angolo → punto medio del lato destro
  const X = { x: 20 + 200 / 3, y: 120 - 200 / 3 };
  await construct('a4', [P(50, 120), X], null, 'valley');                     // perpendicolare per l'intersezione
  await H('pt', 120, 70); await H('pt', X.x, X.y);
  await H('label', 125, 72, 'M', { anchor: 'start' }); await H('label', X.x + 4, X.y - 2, 'X', { anchor: 'start' });
  await H('label', 20 + 100 / 3, 127, '2/3', { size: 4.2, bold: false }); await H('label', 120 - 100 / 6, 127, '1/3', { size: 4.2, bold: false });
  await H('label', 33, 101, '①', { size: 5 }); await H('label', 30, 66, '②', { size: 5 }); await H('label', 60, 34, '③', { size: 5 }); await H('label', X.x + 4, 112, '④', { size: 5, anchor: 'start' });
  await save('app-terzi');

  // ================= Applicazione: trisezione di un angolo (metodo di Abe)
  await H('newPage', 'Trisezione');
  {
    const A = P(20, 120), th = 60 * Math.PI / 180, end = P(20 + 100 / Math.tan(th), 20);
    await H('given', A.x, A.y, end.x, end.y);
    await H('label', end.x + 3, 27, 'L (angolo θ)', { anchor: 'start', size: 4 });
    await construct('par', [P(70, 120), P(70, 95)], null, 'crease');   // parallela al lato in basso per un punto
  }
  // le due parallele equidistanti m (y=95) e n (y=70): con lo strumento Parallela a distanza
  await page.evaluate(() => { const st = OD.app.st; const sh = st.doc.pages[st.pageIdx].shapes; sh.splice(sh.length - 1, 1); OD.app.renderAll(); });
  await page.evaluate(() => OD.app.setTool('construct'));
  await page.selectOption('#tool-options select[data-opt="axmode"]', 'par');
  for (const d of ['25', '50']) {
    await page.fill('#tool-options input[data-opt="pdist"]', d);
    await page.dispatchEvent('#tool-options input[data-opt="pdist"]', 'input');
    await page.click('#tool-options [data-style="crease"]');
    await tapAt(P(90, 120)); await tapAt(P(90, 80));
    await page.keyboard.press('Escape');
  }
  await H('label', 115, 93, 'm', { anchor: 'end' }); await H('label', 115, 68, 'n', { anchor: 'end' });
  await H('pt', 20, 120); await H('pt', 20, 70);
  await H('label', 15, 124, 'A'); await H('label', 15, 70, 'P');
  {
    const sols = await page.evaluate(() => { const G = OD.G, th = Math.PI / 3; return G.axioms.a6({ x: 20, y: 120 }, G.lineThrough({ x: 20, y: 95 }, { x: 120, y: 95 }), { x: 20, y: 70 }, G.lineThrough({ x: 20, y: 120 }, { x: 20 + Math.cos(th), y: 120 - Math.sin(th) })); });
    const pick = await page.evaluate((sols) => { const G = OD.G; let best = null; for (const F of sols) { const a = G.reflect(F, { x: 20, y: 120 }); if (a.x > 60 && a.x < 118) best = F; } return best; }, sols);
    const q = await page.evaluate((F) => OD.G.add(OD.G.projOnLine(F, { x: 60, y: 90 }), OD.G.mul(F.d, 0)), pick);
    await construct('a6', [P(20, 120), P(105, 95), P(20, 70), P(32, 99.2)], q, 'valley');
    const im = await page.evaluate((F) => [OD.G.reflect(F, { x: 20, y: 120 }), OD.G.reflect(F, { x: 20, y: 95 })], pick);
    await H('hollow', im[0].x, im[0].y); await H('hollow', im[1].x, im[1].y);
    await H('label', im[0].x + 2, im[0].y + 6, 'A′', { color: '#1e7a3c', anchor: 'start' }); await H('label', im[1].x + 3, im[1].y + 1, 'E′', { color: '#1e7a3c', anchor: 'start' });
    await H('pt', 20, 95, '#888888'); await H('label', 15, 97, 'E', { color: '#666666' });
    // le due trisettrici: per due punti (A e A′, A ed E′)
    await construct('a1', [P(20, 120), im[0]], null, 'crease');
    await construct('a1', [P(20, 120), im[1]], null, 'crease');
    await page.evaluate(() => { const st = OD.app.st, sh = st.doc.pages[st.pageIdx].shapes, L = sh.filter(s => s.type === 'line').slice(-2); for (const l of L) Object.assign(l.style, { color: '#1e7a3c', width: 0.45 }); });
    for (const [a, t] of [[10, 'θ/3'], [30, 'θ/3'], [50, 'θ/3']]) { const r = 34, q = a * Math.PI / 180; await H('label', 20 + r * Math.cos(q), 120 - r * Math.sin(q) + 1.5, t, { size: 3.6, color: '#1e7a3c' }); }
  }
  await save('app-trisezione');

  // ================= Applicazione: radice cubica di 2 (metodo di Messer)
  await H('newPage', 'Radice cubica di 2');
  await page.evaluate(() => OD.app.setTool('construct'));
  await page.selectOption('#tool-options select[data-opt="axmode"]', 'par');
  for (const d of [String(100 / 3), String(200 / 3)]) {
    await page.fill('#tool-options input[data-opt="pdist"]', d);
    await page.dispatchEvent('#tool-options input[data-opt="pdist"]', 'input');
    await page.click('#tool-options [data-style="crease"]');
    await tapAt(P(90, 120)); await tapAt(P(90, 80));
    await page.keyboard.press('Escape');
  }
  await H('pt', 20, 120); await H('pt', 20, 120 - 100 / 3);
  await H('label', 15, 125, 'C'); await H('label', 15, 120 - 100 / 3 + 1.5, 'Q');
  {
    const sols = await page.evaluate(() => { const G = OD.G; return G.axioms.a6({ x: 20, y: 120 }, G.lineThrough({ x: 120, y: 20 }, { x: 120, y: 120 }), { x: 20, y: 120 - 100 / 3 }, G.lineThrough({ x: 20, y: 120 - 200 / 3 }, { x: 120, y: 120 - 200 / 3 })); });
    const pick = await page.evaluate((sols) => sols.find(F => { const c = OD.G.reflect(F, { x: 20, y: 120 }); return c.y > 25 && c.y < 115; }), sols);
    const q = await page.evaluate((F) => OD.G.projOnLine(F, { x: 70, y: 90 }), pick);
    await construct('a6', [P(20, 120), P(120, 40), P(20, 120 - 100 / 3), P(70, 120 - 200 / 3)], q, 'valley');
    const im = await page.evaluate((F) => [OD.G.reflect(F, { x: 20, y: 120 }), OD.G.reflect(F, { x: 20, y: 120 - 100 / 3 })], pick);
    await H('hollow', im[0].x, im[0].y); await H('hollow', im[1].x, im[1].y);
    await H('label', im[0].x + 4, im[0].y + 1.5, 'C′', { color: '#1e7a3c', anchor: 'start' }); await H('label', im[1].x, im[1].y - 3, 'Q′', { color: '#1e7a3c' });
    await H('label', 127, (20 + im[0].y) / 2 + 1.5, '∛2', { anchor: 'start', size: 4.2 }); await H('label', 127, (120 + im[0].y) / 2 + 1.5, '1', { anchor: 'start', size: 4.2 });
    fs.writeFileSync(path.join(FIG, 'messer.json'), JSON.stringify({ ratio: (im[0].y - 20) / (120 - im[0].y) }));
  }
  await save('app-cubica');

  // schermata del pannello dello strumento
  await page.evaluate(() => { OD.app.st.pageIdx = 0; OD.app.renderAll(); OD.app.zoomFit(); OD.app.setTool('construct'); });
  await page.selectOption('#tool-options select[data-opt="axmode"]', 'a5');
  const o = await page.locator('#tool-options').boundingBox();
  await page.screenshot({ path: path.join(FIG, 'uso-pannello.png'), clip: { x: o.x, y: o.y, width: o.width, height: Math.min(o.height, 420) } });
  await page.keyboard.press('Escape');

  fs.writeFileSync(path.join(OUT, 'assiomi-huzita-hatori.origami'), await page.evaluate(() => OD.app.docJson()));
  if (errs.length) console.log('Errori:', errs);
  console.log('Figure create in', FIG);
  await browser.close();
})();
