// Test di fumo: carica l'interfaccia in Chromium (senza Electron) e prova le funzioni principali.
// Uso: node test/smoke.js [cartella-screenshot]
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const outDir = process.argv[2] || path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });

function assert(cond, msg) { if (!cond) throw new Error('FALLITO: ' + msg); console.log('ok  -', msg); }

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'src', 'index.html'));
  await page.waitForTimeout(300);

  // coordinate schermo di un punto in mm
  const toScreen = async (x, y) => page.evaluate(([x, y]) => {
    const v = OD.app.st.view, r = document.getElementById('canvas').getBoundingClientRect();
    return { x: r.left + v.x + x * v.zoom, y: r.top + v.y + y * v.zoom };
  }, [x, y]);
  const clickAt = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p.x, p.y); };
  const moveTo = async (x, y) => { const p = await toScreen(x, y); await page.mouse.move(p.x, p.y, { steps: 4 }); };
  const shapes = () => page.evaluate(() => OD.app.st.doc.pages[OD.app.st.pageIdx].shapes);

  // 1) carta quadrata con il rettangolo + Ctrl
  await page.keyboard.press('r');
  await clickAt(30, 40);
  await page.keyboard.down('Control');
  await moveTo(130, 135);
  await page.keyboard.up('Control');
  // rilascio Ctrl prima del clic -> il clic finale avviene senza ctrl, quindi rifacciamo con Ctrl premuto
  await page.keyboard.down('Control');
  await clickAt(130, 135);
  await page.keyboard.up('Control');
  let s = await shapes();
  assert(s.length === 1 && s[0].type === 'polygon', 'rettangolo creato');
  const w = Math.abs(s[0].points[1].x - s[0].points[0].x), h = Math.abs(s[0].points[2].y - s[0].points[1].y);
  assert(Math.abs(w - h) < 1e-6, `Ctrl crea un quadrato (${w.toFixed(2)} x ${h.toFixed(2)})`);

  // 2) linea con blocco angolo a 22.5°: da un vertice verso un punto qualunque
  await page.keyboard.press('l');
  await clickAt(30, 40);           // aggancia al vertice
  await page.keyboard.down('Control');
  await moveTo(80, 62);            // direzione ~ -23.7° -> 337.5°
  await clickAt(80, 62);
  await page.keyboard.up('Control');
  s = await shapes();
  const ln = s[s.length - 1];
  const ang = await page.evaluate((l) => OD.G.dispAngle(l.p1, l.p2), ln);
  assert(ln.type === 'line' && Math.abs(ang - 337.5) < 1e-6, `linea bloccata a 337.5° (era ${ang.toFixed(3)})`);

  // 3) linea con Ctrl che si ferma sull'intersezione con il bordo destro (x=130)
  await clickAt(30, 40);
  await page.keyboard.down('Control');
  await clickAt(129, 81);
  await page.keyboard.up('Control');
  s = await shapes();
  const ln2 = s[s.length - 1];
  const edgeX = s[0].points[1].x;
  assert(Math.abs(ln2.p2.x - edgeX) < 1e-9, `con Ctrl il punto si aggancia al bordo lungo il raggio (x=${ln2.p2.x.toFixed(4)})`);

  // 4) angolo personalizzabile dalla GUI: passo 15°
  await page.fill('#angle-step', '15');
  await clickAt(30, 135);
  await page.keyboard.down('Control');
  await clickAt(70, 112);
  await page.keyboard.up('Control');
  s = await shapes();
  const ang2 = await page.evaluate((l) => OD.G.dispAngle(l.p1, l.p2), s[s.length - 1]);
  assert(Math.abs(ang2 - 30) < 1e-6, `passo configurato a 15° -> linea a 30° (era ${ang2.toFixed(3)})`);
  await page.click('#angle-presets button[data-a="22.5"]');

  // 5) arco con tangente bloccata
  await page.keyboard.press('c');
  await clickAt(40, 170);
  await clickAt(100, 170);
  await page.keyboard.down('Control');
  await moveTo(70, 150);
  await clickAt(70, 150);
  await page.keyboard.up('Control');
  s = await shapes();
  const arc = s[s.length - 1];
  const tang = await page.evaluate((a) => { const g = OD.G.arcGeom(a.p1, a.p2, a.bulge); return OD.G.dispAngleOfVec(OD.G.arcTangent(g, 0)); }, arc);
  assert(arc.type === 'arc' && Math.abs(tang / 22.5 - Math.round(tang / 22.5)) < 1e-6, `arco con tangente iniziale bloccata (${tang.toFixed(3)}°)`);

  // 6) Bézier
  await page.keyboard.press('b');
  await clickAt(40, 200); await clickAt(110, 200);
  await page.keyboard.down('Control'); await clickAt(60, 185); await page.keyboard.up('Control');
  await clickAt(95, 215);
  s = await shapes();
  const bz = s[s.length - 1];
  const ta = await page.evaluate((b) => OD.G.dispAngle(b.p1, b.c1), bz);
  assert(bz.type === 'bezier' && Math.abs(ta / 22.5 - Math.round(ta / 22.5)) < 1e-6, `Bézier con primo controllo bloccato a ${ta.toFixed(2)}°`);

  // 7) dividi la linea diagonale in 3 parti (punti)
  await page.keyboard.press('d');
  await page.click('#div-mode button[data-mode="equal"]');
  await page.click('#tool-options button[data-n="3"]');
  const n0 = (await shapes()).length;
  const mid = await page.evaluate((l) => OD.G.lerp(l.p1, l.p2, 0.45), ln2);
  await clickAt(mid.x, mid.y);
  s = await shapes();
  assert(s.length === n0 + 2 && s.slice(-2).every(o => o.type === 'point'), 'divisione in 3 parti: 2 punti aggiunti');

  // 8) dividi per rapporto e spezza
  await page.click('#div-mode button[data-mode="ratio"]');
  await page.fill('#div-ratio', 'sqrt(2)-1');
  await page.click('#div-action button[data-action="split"]');
  const firstLine = (await shapes()).find(o => o.type === 'line');
  const near = await page.evaluate((l) => OD.G.lerp(l.p1, l.p2, 0.2), firstLine);
  const before = (await shapes()).length;
  await clickAt(near.x, near.y);
  s = await shapes();
  assert(s.length === before + 1, 'linea spezzata in 2 segmenti con rapporto √2−1');

  // 9) simbolo trascinato dalla tavolozza (drag & drop HTML5)
  const target = await toScreen(150, 60);
  const dt = await page.evaluateHandle(() => new DataTransfer());
  await page.dispatchEvent('.sym[data-sym="valley-arrow"]', 'dragstart', { dataTransfer: dt });
  await page.dispatchEvent('#canvas-wrap', 'dragover', { dataTransfer: dt, clientX: target.x, clientY: target.y });
  await page.dispatchEvent('#canvas-wrap', 'drop', { dataTransfer: dt, clientX: target.x, clientY: target.y });
  s = await shapes();
  const sym = s[s.length - 1];
  assert(sym.type === 'symbol' && sym.symbol === 'valley-arrow' && Math.abs(sym.x - 150) < 0.5, 'simbolo "piega a valle" rilasciato nel diagramma');
  // altri simboli via clic
  for (const id of ['turn-over', 'rotate', 'step', 'equal', 'push']) await page.click(`.sym[data-sym="${id}"]`);

  // 10) seleziona e modifica il tipo di linea dal pannello
  await page.keyboard.press('v');
  const lnS = await toScreen(...Object.values(await page.evaluate((l) => OD.G.lerp(l.p1, l.p2, 0.5), ln)));
  await page.mouse.click(lnS.x, lnS.y);
  const selCount = await page.evaluate(() => OD.app.st.sel.size);
  assert(selCount === 1, 'clic su una linea la seleziona');
  assert(await page.isVisible('#props .preset-chip[data-preset="crease"]'), 'pulsanti del tipo di linea nelle proprietà');
  await page.click('#props .preset-chip[data-preset="mountain"]');
  s = await shapes();
  assert(s.some(o => o.style && o.style.dash === 'mountain'), 'stile cambiato in piega a monte');
  assert(await page.evaluate(() => !!document.querySelector('#props .preset-chip.on[data-preset="mountain"]')), 'tipo attuale evidenziato');

  // 11) annulla / ripeti
  await page.keyboard.press('Control+z');
  s = await shapes();
  assert(!s.some(o => o.style && o.style.dash === 'mountain'), 'Ctrl+Z annulla');
  await page.keyboard.press('Control+y');

  // 11b) NODI: aggiungi un nodo su una nuova linea, piegala trascinando il nodo, imposta l'angolo, spezza
  await page.keyboard.press('l');
  await clickAt(140, 230); await clickAt(190, 230);
  const lineId = (await shapes()).slice(-1)[0].id;
  await page.keyboard.press('n');
  await clickAt(165, 230.3);
  let poly = (await shapes()).find(o => o.id === lineId);
  assert(poly.type === 'polygon' && !poly.closed && poly.points.length === 3, 'strumento Nodo: la linea ora ha 3 nodi');
  const dOn = await page.evaluate((pl) => OD.G.nearestOnSeg(pl.points[1], pl.points[0], pl.points[2]).d, poly);
  assert(dOn < 1e-9, 'il nodo giace esattamente sulla linea');
  // trascina il nodo centrale con Ctrl (blocco angolo rispetto al nodo precedente)
  await page.keyboard.press('v');
  await clickAt(150, 230.4);                      // seleziona la spezzata
  const nodeP = poly.points[1];
  const ns = await toScreen(nodeP.x, nodeP.y);
  await page.mouse.move(ns.x, ns.y); await page.mouse.down();
  await page.keyboard.down('Control');
  const tgt = await toScreen(nodeP.x + 10, nodeP.y - 9);
  await page.mouse.move(tgt.x, tgt.y, { steps: 6 });
  await page.mouse.up(); await page.keyboard.up('Control');
  poly = (await shapes()).find(o => o.id === lineId);
  const a1 = await page.evaluate((pl) => OD.G.dispAngle(pl.points[0], pl.points[1]), poly);
  assert(Math.abs(a1 / 22.5 - Math.round(a1 / 22.5)) < 1e-9 && a1 > 1, `nodo trascinato: linea piegata, primo tratto a ${a1.toFixed(2)}°`);
  assert(await page.evaluate(() => OD.app.st.node && OD.app.st.node.i === 1), 'nodo selezionato');
  // angolo esatto al nodo dal pannello
  await page.fill('#props input[data-k="_nodeAngle"]', '90');
  await page.press('#props input[data-k="_nodeAngle"]', 'Enter');
  poly = (await shapes()).find(o => o.id === lineId);
  const ang90 = await page.evaluate((pl) => { const G = OD.G; const u = G.sub(pl.points[0], pl.points[1]), v = G.sub(pl.points[2], pl.points[1]); return G.deg(Math.acos(G.dot(u, v) / G.len(u) / G.len(v))); }, poly);
  assert(Math.abs(ang90 - 90) < 1e-6, `angolo al nodo impostato a 90° (${ang90.toFixed(4)})`);
  // spezza al nodo
  const nBefore = (await shapes()).length;
  await page.click('#props button[data-cmd="splitAtNode"]');
  s = await shapes();
  assert(s.length === nBefore + 1 && !s.some(o => o.id === lineId) && s.slice(-2).every(o => o.type === 'line'), 'Spezza qui: due linee separate');
  // Dividi con azione "Nodi" + Spezza a tutti i nodi
  await page.keyboard.press('d');
  await page.click('#div-mode button[data-mode="equal"]');
  await page.click('#tool-options button[data-n="4"]');
  await page.click('#div-action button[data-action="nodes"]');
  const lastL = s[s.length - 1];
  const q = await page.evaluate((l) => OD.G.lerp(l.p1, l.p2, 0.4), lastL);
  await clickAt(q.x, q.y);
  poly = (await shapes()).find(o => o.id === lastL.id);
  assert(poly.type === 'polygon' && poly.points.length === 5, 'Dividi → Nodi: 3 nodi inseriti (4 parti)');
  await page.keyboard.press('v');
  await page.evaluate((id) => { OD.app.st.sel = new Set([id]); OD.app.renderAll(); }, lastL.id);
  const before2 = (await shapes()).length;
  await page.click('#props button[data-cmd="splitAllNodes"]');
  assert((await shapes()).length === before2 + 3, 'Spezza a tutti i nodi: 4 segmenti');
  await page.keyboard.press('Escape');

  // 11c) BISETTRICE su una pagina nuova: quadrato 100x100 con diagonale
  await page.click('button[data-cmd="addPage"]');
  await page.evaluate(() => {
    const st = OD.app.st, R = OD.R, sh = st.doc.pages[st.pageIdx].shapes;
    sh.push({ id: 'sq', type: 'polygon', closed: true, fill: '#ffffff', style: R.makeStyle('edge'), points: [{ x: 50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 150 }, { x: 50, y: 150 }] });
    sh.push({ id: 'dg', type: 'line', p1: { x: 50, y: 150 }, p2: { x: 150, y: 50 }, style: R.makeStyle('valley') });
    OD.app.renderAll();
  });
  const bisLast = async () => (await shapes()).slice(-1)[0];
  await page.keyboard.press('i');
  // a) modalità Angolo: punto sulla diagonale, vertice (50,150), punto sul lato inferiore
  await page.click('#bis-mode button[data-bis="angle"]');
  await clickAt(150, 50); await clickAt(50, 150); await clickAt(150, 150);
  let bl = await bisLast();
  let bang = await page.evaluate((l) => OD.G.dispAngle(l.p1, l.p2), bl);
  assert(bl.type === 'line' && Math.abs(bang - 22.5) < 1e-9, `bisettrice (angolo) a 22.5° (${bang.toFixed(6)})`);
  assert(Math.abs(bl.p2.x - 150) < 1e-9, `prolungata fino al lato destro (x=${bl.p2.x.toFixed(6)})`);
  // b) modalità Due linee: lato sinistro e diagonale -> aquilone, l'altra metà
  await page.click('#bis-mode button[data-bis="lines"]');
  await clickAt(50, 80); await clickAt(80, 120);
  bl = await bisLast();
  bang = await page.evaluate((l) => OD.G.dispAngle(l.p1, l.p2), bl);
  assert(Math.abs(bang - 67.5) < 1e-9 && Math.abs(bl.p2.y - 50) < 1e-9, `bisettrice tra due linee a 67.5° fino al lato superiore (${bang.toFixed(6)}°)`);
  // c) linee parallele: lato superiore e inferiore -> piega a metà orizzontale
  await clickAt(100, 50); await clickAt(100, 150);
  bl = await bisLast();
  assert(Math.abs(bl.p1.y - 100) < 1e-9 && Math.abs(bl.p2.y - 100) < 1e-9 && Math.abs(Math.abs(bl.p2.x - bl.p1.x) - 100) < 1e-9, 'linee parallele: piega a metà da bordo a bordo');
  // e) "Prima linea": la stessa piega si ferma alla prima linea incontrata
  await page.click('#bis-ext button[data-ext="line"]');
  await clickAt(100, 50); await clickAt(100, 150);
  bl = await bisLast();
  assert(Math.abs(Math.abs(bl.p2.x - bl.p1.x) - 100) > 1, 'modalità "prima linea": si ferma prima del bordo');
  await page.click('#bis-ext button[data-ext="paper"]');
  // d) modalità Due punti: asse tra due angoli opposti = l'altra diagonale
  await page.click('#bis-mode button[data-bis="points"]');
  await clickAt(50, 50); await clickAt(150, 150);
  bl = await bisLast();
  const ends = [bl.p1, bl.p2].map(p => `${Math.round(p.x)},${Math.round(p.y)}`).sort().join(' ');
  assert(ends === '150,50 50,150', `asse tra due punti = diagonale da angolo ad angolo (${ends})`);
  await page.keyboard.press('Escape');
  await page.click('button[data-cmd="delPage"]');
  await page.click('#modal [data-modal=ok]').catch(() => {});
  await page.waitForTimeout(100);

  // 12) seconda pagina + esportazioni
  await page.click('button[data-cmd="dupPage"]');
  const nPages = await page.evaluate(() => OD.app.st.doc.pages.length);
  assert(nPages === 2, 'pagina duplicata');
  const single = await page.evaluate(() => OD.app.exportPage());
  const multi = await page.evaluate(() => OD.app.exportMulti('inkscape'));
  const stack = await page.evaluate(() => OD.app.exportMulti('stack'));
  for (const [name, txt] of [['pagina', single], ['multipagina', multi], ['impilato', stack]]) {
    fs.writeFileSync(path.join(outDir, `export-${name}.svg`), txt);
    const okParse = await page.evaluate((t) => !new DOMParser().parseFromString(t, 'image/svg+xml').querySelector('parsererror'), txt);
    assert(okParse, `SVG ${name} è XML valido`);
  }
  assert((multi.match(/<inkscape:page /g) || []).length === 2, 'SVG multipagina contiene 2 pagine Inkscape');

  // 12b) PDF: documento di stampa con una pagina per pagina del diagramma
  await page.click('button[data-cmd="exportPdf"]');
  assert(await page.isVisible('#modal input[name=pdf][value=all]'), 'finestra Esporta PDF aperta');
  await page.click('#modal [data-modal=cancel]');
  const html = await page.evaluate(() => OD.app.pdfHtml(true));
  const pdfPage = await browser.newPage();
  await pdfPage.setContent(html);
  const pdf = await pdfPage.pdf({ preferCSSPageSize: true, printBackground: true });
  await pdfPage.close();
  fs.writeFileSync(path.join(outDir, 'export.pdf'), pdf);
  const nPdf = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  assert(nPdf === 2, `PDF con ${nPdf} pagine (attese 2)`);

  // 13) salva/ricarica progetto
  const json = await page.evaluate(() => JSON.stringify(OD.app.st.doc));
  await page.evaluate((j) => OD.app.loadFromText(j, null), json);
  const json2 = await page.evaluate(() => JSON.stringify(OD.app.st.doc));
  assert(json === json2, 'progetto ricaricato identico');

  {
  // 14) NUOVE FUNZIONI su una pagina nuova con un quadrato 100x100 in (20,20)
  const freshPage = async (extra) => {
    await page.evaluate((extra) => {
      const X = OD.X;
      X.runCmd('addPage');
      const pg = X.page();
      pg.shapes.push({ id: X.uid(), type: 'polygon', closed: true, fill: '#ffffff', style: OD.R.makeStyle('edge'), points: [{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 120 }, { x: 20, y: 120 }] });
      for (const s of extra || []) { s.id = X.uid(); pg.shapes.push(s); }
      X.st.sel.clear(); X.invalidate(); X.renderAll(); OD.app.zoomFit();
    }, extra || []);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  };
  const lineAt = (x1, y1, x2, y2, preset) => ({ type: 'line', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, style: { preset: preset || 'valley' } });
  const fixStyles = () => page.evaluate(() => { for (const s of OD.X.page().shapes) if (s.style && !s.style.width) s.style = OD.R.makeStyle(s.style.preset); OD.X.invalidate(); OD.X.renderAll(); });
  const status = () => page.textContent('#status-measure');
  const approx = (a, b, e) => Math.abs(a - b) < (e || 1e-6);

  // a) Misura distanza e frazioni del lato
  await freshPage();
  await page.keyboard.press('q');
  await clickAt(20, 20); await clickAt(120, 120);
  let txt = await status();
  assert(/141[.,]42/.test(txt) && /√2/.test(txt), `misura diagonale = √2 lato (${txt})`);
  await page.click('#tool-options button[data-mmode="angle"]');
  await clickAt(120, 20); await clickAt(20, 20); await clickAt(120, 120);
  txt = await status();
  assert(/Angolo 45°/.test(txt), `misura angolo 45° (${txt})`);
  await page.click('#tool-options button[data-mmode="dist"]');
  await page.check('#tool-options input[data-opt="mdim"]');
  await clickAt(20, 120); await clickAt(120, 120);
  s = await shapes();
  const dim = s.find(o => o.type === 'dim');
  assert(dim && dim.kind === 'lin', 'quota lineare creata');
  const dimLabel = await page.evaluate(() => { const d = OD.X.st.doc; d.settings.unit = 'side'; return OD.R.fmtLen(d, OD.X.page(), 100); });
  assert(dimLabel === '1', `quota in frazioni del lato (${dimLabel})`);
  await page.evaluate(() => { OD.X.st.doc.settings.unit = 'mm'; });
  await page.uncheck('#tool-options input[data-opt="mdim"]');

  // b) Costruzioni (assiomi)
  await freshPage();
  await page.keyboard.press('g');
  await page.selectOption('#tool-options select[data-opt="axmode"]', 'a2');
  await clickAt(20, 20); await clickAt(120, 120);
  s = await shapes();
  let c = s[s.length - 1];
  const okA2 = c.type === 'line' && [c.p1, c.p2].every(p => approx(p.x + p.y, 140, 1e-6)) && approx(G2(c), 141.4213562, 1e-4);
  function G2(l) { return Math.hypot(l.p2.x - l.p1.x, l.p2.y - l.p1.y); }
  assert(okA2, 'assioma 2: punto su punto = altra diagonale da bordo a bordo');
  await page.selectOption('#tool-options select[data-opt="axmode"]', 'a4');
  await clickAt(70, 20); await clickAt(45, 60);
  s = await shapes(); c = s[s.length - 1];
  assert(approx(c.p1.x, 45, 0.05) && approx(c.p2.x, c.p1.x) && approx(Math.abs(c.p1.y - c.p2.y), 100), 'assioma 4: perpendicolare per un punto');
  await page.selectOption('#tool-options select[data-opt="axmode"]', 'a3');
  await clickAt(20, 70); await clickAt(70, 20);
  const nBefore = (await shapes()).length;
  await clickAt(90, 90); // due soluzioni: scegli la diagonale principale
  s = await shapes(); c = s[s.length - 1];
  assert(s.length === nBefore + 1 && approx(Math.abs(c.p1.x - c.p2.x), 100) && approx(c.p1.x - c.p2.x, c.p1.y - c.p2.y), 'assioma 3: linea su linea, scelta tra due soluzioni');
  await page.selectOption('#tool-options select[data-opt="axmode"]', 'par');
  await page.fill('#tool-options input[data-opt="pdist"]', '25');
  await clickAt(70, 20); await clickAt(60, 60);
  s = await shapes(); c = s[s.length - 1];
  assert(approx(c.p1.y, 45) && approx(c.p2.y, 45), 'parallela a 25 mm dal lato superiore');
  const a6 = await page.evaluate(() => {
    const G = OD.G, L1 = G.lineThrough({ x: 0, y: 0 }, { x: 1, y: 0 }), L2 = G.lineThrough({ x: 0, y: 0 }, { x: 0, y: 1 });
    const P1 = { x: 30, y: 40 }, P2 = { x: 70, y: 20 };
    return G.axioms.a6(P1, L1, P2, L2).map(F => [G.distToLine(L1, G.reflect(F, P1)), G.distToLine(L2, G.reflect(F, P2))]);
  });
  assert(a6.length >= 1 && a6.every(([e1, e2]) => e1 < 1e-6 && e2 < 1e-6), `assioma 6: ${a6.length} soluzioni verificate`);

  // c) Piega di coniglio sul triangolo (20,20)-(120,20)-(120,120)
  await freshPage();
  await page.keyboard.press('o');
  await clickAt(20, 20); await clickAt(120, 20); await clickAt(120, 120);
  await clickAt(70, 22); // lato superiore
  s = await shapes();
  const vals = s.filter(o => o.type === 'line' && o.style.dash === 'valley'), mts = s.filter(o => o.type === 'line' && o.style.dash !== 'valley');
  const I = vals[0] && vals[0].p2;
  assert(vals.length === 3 && mts.length === 1 && vals.every(v => approx(v.p2.x, I.x) && approx(v.p2.y, I.y)), 'coniglio: 3 valli all\'incentro + 1 monte');
  assert(approx(mts[0].p2.y, 20) && approx(mts[0].p2.x, I.x), 'coniglio: monte perpendicolare al lato scelto');

  // d) Taglia / Estendi
  await freshPage([lineAt(0, 70, 140, 70), lineAt(50, 50, 60, 50)]);
  await fixStyles();
  await page.keyboard.press('x');
  await clickAt(10, 70);
  s = await shapes();
  assert(!s.some(o => o.type === 'line' && approx(o.p1.x, 0)) && s.some(o => o.type === 'line' && approx(o.p1.x, 20) && approx(o.p2.x, 140)), 'taglia: tratto esterno rimosso fino all\'intersezione');
  await page.click('#tool-options button[data-tmode="extend"]');
  await clickAt(59, 50);
  s = await shapes();
  assert(s.some(o => o.type === 'line' && approx(o.p1.x, 50) && approx(o.p2.x, 120) && approx(o.p2.y, 50)), 'estendi: linea allungata fino al bordo');

  // e) Piega il lembo lungo la diagonale
  await freshPage([lineAt(20, 120, 120, 20)]);
  await fixStyles();
  await page.keyboard.press('f');
  await clickAt(70, 70); await clickAt(40, 40);
  s = await shapes();
  const polys = s.filter(o => o.type === 'polygon');
  assert(polys.length === 2 && polys.every(o => o.points.length === 3), 'lembo: carta tagliata in due triangoli');
  const movedP = polys.find(o => o.fill !== '#ffffff');
  assert(movedP && movedP.points.every(p => p.x + p.y >= 140 - 1e-6), 'lembo ribaltato sull\'altra metà con il lato colorato');

  // e2) il lembo agisce solo sul riquadro in cui si trova la piega
  await page.evaluate(() => {
    const st = OD.app.st, R = OD.R; OD.app.runCmd('addPage');
    const sh = st.doc.pages[st.pageIdx].shapes;
    const fr = (id, x, y) => ({ id, type: 'frame', p: { x, y }, w: 90, h: 90, border: true, clip: true, numbered: true, color: '#000000', width: 0.3, radius: 1.5, numSize: 6, label: '' });
    const sq = (id, x, y) => ({ id, type: 'polygon', closed: true, fill: '#ffffff', style: R.makeStyle('edge'), points: [{ x, y }, { x: x + 70, y }, { x: x + 70, y: y + 70 }, { x, y: y + 70 }] });
    sh.push(fr('f1', 10, 10), fr('f2', 110, 10), sq('q1', 20, 20), sq('q2', 120, 20));
    sh.push({ id: 'd1', type: 'line', p1: { x: 20, y: 90 }, p2: { x: 90, y: 20 }, style: R.makeStyle('valley') });
    st.sel.clear(); OD.app.setTool('select'); OD.app.renderAll();
  });
  await page.keyboard.press('f');
  await clickAt(55, 55);
  await moveTo(35, 35);
  assert(/riquadro 1/.test(await page.textContent('#status-measure')), 'lembo: indica il riquadro interessato');
  await clickAt(35, 35);
  s = await shapes();
  assert(s.filter(o => o.type === 'polygon').length === 3, 'lembo: piegato solo il quadrato del riquadro 1');
  const q2 = s.find(o => o.id === 'q2');
  assert(q2 && q2.points.length === 4 && q2.fill === '#ffffff', 'lembo: il riquadro 2 resta intatto');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // rimuove la pagina di prova (i riquadri sono numerati in tutto il documento)
  await page.evaluate(() => { const st = OD.app.st; st.doc.pages.splice(st.pageIdx, 1); st.pageIdx = st.doc.pages.length - 1; st.sel.clear(); OD.app.renderAll(); });

  // e3) lembo come regione delimitata da un bordo interno
  await freshPage();
  await page.evaluate(() => {
    const R = OD.R, sh = OD.X.page().shapes; sh.length = 0;
    sh.push({ id: 'sq', type: 'polygon', closed: true, fill: '#ffffff', style: R.makeStyle('edge'), points: [{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 120 }, { x: 20, y: 120 }] });
    sh.push({ id: 'e1', type: 'line', p1: { x: 50, y: 20 }, p2: { x: 50, y: 120 }, style: R.makeStyle('edge') });
    sh.push({ id: 'h1', type: 'line', p1: { x: 20, y: 30 }, p2: { x: 120, y: 30 }, style: R.makeStyle('valley') });
    sh.push({ id: 'dg', type: 'line', p1: { x: 20, y: 120 }, p2: { x: 120, y: 20 }, style: R.makeStyle('crease') });
    OD.X.renderAll();
  });
  await page.keyboard.press('f');
  await clickAt(70, 70); await moveTo(30, 45);
  assert(/Regione evidenziata/.test(await page.textContent('#status-measure')) && await page.evaluate(() => !!document.querySelector('#overlay polygon[fill="#2f6fde"], svg polygon[fill="#2f6fde"]')), 'lembo: regione evidenziata sotto il cursore');
  await clickAt(30, 45);
  s = await shapes();
  const fl = s.find(o => o.type === 'polygon' && o.fill !== '#ffffff');
  assert(fl && fl.points.length === 4 && fl.points.every(q => q.x + q.y >= 140 - 1e-6) && approx(Math.abs(fl.points.reduce((a, q, i, P) => a + q.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * q.y, 0) / 2), 2550, 1e-3), 'lembo: ribaltata solo la regione tra il bordo interno e la piega');
  assert(s.find(o => o.id === 'sq') && s.filter(o => o.type === 'line' && approx(o.p1.y, 30) && approx(o.p2.y, 30)).length === 1, 'lembo: la carta sotto e la parte di linea fuori dal lembo restano');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  // f) Riquadri, numerazione, copia nel passo successivo, dettaglio
  await freshPage();
  await page.evaluate(() => { OD.X.page().shapes = []; OD.X.runCmd('framesFromLayout'); });
  s = await shapes();
  const frames = s.filter(o => o.type === 'frame');
  assert(frames.length === 6, 'riquadri creati dalla griglia (2×3)');
  const nums = await page.evaluate(() => { const n = OD.R.frameNumbers(OD.X.st.doc); return OD.X.page().shapes.filter(s => s.type === 'frame').map(s => n[s.id]); });
  assert(JSON.stringify(nums) === '[1,2,3,4,5,6]', `numerazione automatica ${nums}`);
  const f1 = frames[0];
  await page.evaluate(([f]) => {
    const X = OD.X; X.addShape({ type: 'line', p1: { x: f.p.x + 5, y: f.p.y + 10 }, p2: { x: f.p.x + 40, y: f.p.y + 50 }, style: OD.R.makeStyle('valley') });
    X.st.sel = new Set([f.id]); X.runCmd('copyToNextFrame');
  }, [f1]);
  s = await shapes();
  const f2 = frames[1];
  assert(s.filter(o => o.type === 'line').length === 2 && s.some(o => o.type === 'line' && approx(o.p1.x, f2.p.x + 5) && approx(o.p1.y, f2.p.y + 10)), 'contenuto copiato nel passo 2');
  let svgOut = await page.evaluate(() => OD.app.exportPage());
  assert(/clip-path="url\(#p\d+-clip-/.test(svgOut) && />1<\/text>/.test(svgOut), 'export: riquadri numerati con ritaglio');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.keyboard.press('z');
  await clickAt(60, 150); await clickAt(65, 150); await clickAt(150, 250);
  s = await shapes();
  const det = s.find(o => o.type === 'detail');
  assert(det && approx(det.sr, 5, 0.05) && approx(det.tr, 12.5, 0.2), 'dettaglio ingrandito ×2,5');
  svgOut = await page.evaluate(() => OD.app.exportPage());
  assert(/-det-/.test(svgOut), 'export: dettaglio con ritaglio circolare');

  // g) Griglia di piega agganciabile, verifica di piegabilità, inverti valle/monte, lato colorato
  await freshPage([lineAt(20, 20, 120, 120, 'valley'), lineAt(120, 20, 70, 70, 'valley'), lineAt(70, 70, 20, 120, 'mountain')]);
  await fixStyles();
  const cp = await page.evaluate(() => OD.app.ext.cpCheck(OD.X.page()));
  assert(cp.length === 1 && cp[0].ok, 'centro con 3 valli e 1 monte a 90°: piegabile');
  await page.evaluate(() => { const sh = OD.X.page().shapes; sh[sh.length - 1].style = OD.R.makeStyle('valley'); });
  const cp2 = await page.evaluate(() => OD.app.ext.cpCheck(OD.X.page()));
  assert(cp2.length === 1 && !cp2[0].ok && /Maekawa/.test(cp2[0].msg), 'Maekawa non rispettato segnalato');
  await page.evaluate(() => { const sq = OD.X.page().shapes[0]; sq.grid = { n: 4, diag: false, rays: true }; OD.X.invalidate(); OD.X.renderAll(); });
  const gridInfo = await page.evaluate(() => { const d = OD.X.getSnapData(null); return { guides: d.segs.filter(s => s.guide).length, hasInt: d.pts.some(p => p.kind === 'int' && Math.abs(p.p.x - 45) < 1e-6 && Math.abs(p.p.y - 45) < 1e-6) }; });
  assert(gridInfo.guides > 6 && gridInfo.hasInt, `griglia 4×4 + raggi 22,5° agganciabile (${gridInfo.guides} guide)`);
  await page.evaluate(() => { const sh = OD.X.page().shapes; OD.X.setTool('select'); OD.X.st.sel = new Set([sh[1].id, sh[3].id]); OD.X.renderAll(); });
  await page.keyboard.press('m');
  const dashes = await page.evaluate(() => { const sh = OD.X.page().shapes; return [sh[1].style.dash, sh[3].style.dash]; });
  assert(dashes.every(d => /mountain/.test(d)), 'M inverte valle ↔ monte sulla selezione');
  await page.evaluate(() => { const sq = OD.X.page().shapes[0]; OD.X.st.sel = new Set([sq.id]); OD.X.runCmd('invertSide'); });
  const fill = await page.evaluate(() => OD.X.page().shapes[0].fill);
  assert(fill === '#9cc3e6', 'lato bianco → colorato');
  await page.evaluate(() => { OD.X.page().shapes[0].fill = 'hatch'; });
  svgOut = await page.evaluate(() => OD.app.exportPage());
  assert(/<pattern id="p\d+-hatch"/.test(svgOut) && !/crease-grid/.test(svgOut), 'retinatura esportata, griglia guida non esportata');

  // h) Importazione SVG e immagini, esportazione PNG
  await freshPage();
  const nImp = await page.evaluate(() => OD.app.ext.importSvgText('<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><g transform="translate(10 0)"><path d="M0 0 L50 50" stroke="#ff0000" fill="none"/></g><line x1="0" y1="100" x2="100" y2="0" stroke="blue"/><rect x="0" y="0" width="100" height="100" fill="white" stroke="black"/><script>window.bad=1</script></svg>'));
  s = await shapes();
  const imp = s.slice(-3);
  assert(nImp === 3 && imp[0].style.dash.startsWith('mountain') && approx(imp[0].p1.x, 10) && imp[1].style.dash === 'valley' && imp[2].closed, 'SVG importato: rosso = monte, blu = valle, trasformazioni applicate');
  const png1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mP8z8Dwn4GBgQEAJgICAQ2gMvIAAAAASUVORK5CYII=';
  await page.evaluate((u) => OD.app.ext.importImageData(u), png1);
  s = await shapes();
  const img = s.find(o => o.type === 'image');
  assert(img && approx(img.w / img.h, 2, 1e-6), 'immagine importata con le proporzioni');
  const pngB64 = await page.evaluate(() => OD.app.ext.pagePng(OD.X.st.pageIdx, 96));
  const pngBuf = Buffer.from(pngB64, 'base64');
  fs.writeFileSync(path.join(outDir, 'export.png'), pngBuf);
  assert(pngBuf.slice(1, 4).toString() === 'PNG' && pngBuf.readUInt32BE(16) === Math.round(210 / 25.4 * 96), 'PNG esportato a 96 dpi');
  await page.click('button[data-cmd="exportPng"]');
  assert(await page.isVisible('#png-dpi'), 'finestra Esporta PNG aperta');
  await page.click('#modal [data-modal=cancel]');

  }
  await page.evaluate(() => { OD.app.st.pageIdx = 0; OD.app.renderAll(); OD.app.zoomFit(); });
  await page.keyboard.press('Escape');
  await page.screenshot({ path: path.join(outDir, 'screenshot.png') });

  assert(await page.evaluate(() => document.getElementById('btn-update').classList.contains('hidden')), 'nel browser la voce Aggiorna è nascosta');

  // 14b) cambio del tipo: più linee insieme e cambio di simbolo
  {
    await page.evaluate(() => {
      const st = OD.app.st, R = OD.R; OD.app.runCmd('addPage');
      const sh = st.doc.pages[st.pageIdx].shapes;
      sh.push({ id: 'l1', type: 'line', p1: { x: 20, y: 20 }, p2: { x: 100, y: 20 }, style: R.makeStyle('valley') });
      sh.push({ id: 'l2', type: 'line', p1: { x: 20, y: 40 }, p2: { x: 100, y: 40 }, style: R.makeStyle('arrowUnfold') });
      sh.push({ id: 'y1', type: 'symbol', symbol: 'fold-unfold', x: 60, y: 80, rotation: 30, scale: 1.5, flipX: false, color: '#000000', width: 0.35, fill: '#ffffff', params: {} });
      OD.app.setTool('select'); st.sel = new Set(['l1', 'l2']); OD.app.renderAll();
    });
    await page.click('#props .preset-chip[data-preset="crease"]');
    let sh = await shapes();
    assert(sh.filter(o => o.type === 'line').every(o => o.style.preset === 'crease' && o.style.dash === 'solid' && o.style.arrowEnd === 'none'), 'due linee cambiate insieme in piega segnata');
    await page.evaluate(() => { OD.app.st.sel = new Set(['y1']); OD.app.renderAll(); });
    assert(await page.isVisible('#props .sym-chip.on[data-swap-sym="fold-unfold"]'), 'simbolo attuale evidenziato in "Cambia simbolo"');
    await page.click('#props .sym-chip[data-swap-sym="valley-arrow"]');
    sh = await shapes();
    const y = sh.find(o => o.id === 'y1');
    assert(y.symbol === 'valley-arrow' && y.rotation === 30 && y.scale === 1.5 && y.x === 60, 'simbolo sostituito mantenendo posizione, rotazione e scala');
    await page.keyboard.press('Control+z');
    assert((await shapes()).find(o => o.id === 'y1').symbol === 'fold-unfold', 'cambio di simbolo annullabile');
  }

  // 14c) cerchio, ritaglio dentro il cerchio, ridimensiona il gruppo
  {
    await page.evaluate(() => {
      const st = OD.app.st, R = OD.R; OD.app.runCmd('addPage');
      const sh = st.doc.pages[st.pageIdx].shapes;
      sh.push({ id: 'cq', type: 'polygon', closed: true, fill: '#ffffff', style: R.makeStyle('edge'), points: [{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 120 }, { x: 20, y: 120 }] });
      sh.push({ id: 'cd', type: 'line', p1: { x: 20, y: 120 }, p2: { x: 120, y: 20 }, style: R.makeStyle('valley') });
      sh.push({ id: 'cs', type: 'symbol', symbol: 'valley-arrow', x: 28, y: 28, rotation: 0, scale: 1, flipX: false, color: '#000000', width: 0.35, fill: '#ffffff', params: {} });
      st.sel.clear(); OD.app.renderAll();
    });
    await page.keyboard.press('e');
    await clickAt(70, 70); await moveTo(100, 70); await clickAt(100, 70);
    let sh = await shapes();
    const c = sh.find(o => o.type === 'circle');
    assert(c && Math.abs(c.r - 30) < 0.05 && c.c.x === 70, 'cerchio disegnato con centro e raggio (aggancio al punto)');
    await page.keyboard.press('v'); await clickAt(100, 70);
    assert(await page.evaluate((id) => OD.app.st.sel.has(id), c.id), 'cerchio selezionabile cliccando il bordo');
    await page.click('#props button[data-cmd="clipCircle"]');
    sh = await shapes();
    const paper = sh.find(o => o.type === 'polygon');
    assert(paper && paper.points.every(q => Math.hypot(q.x - 70, q.y - 70) <= c.r + 1e-6), 'ritaglio: la carta resta solo dentro il cerchio');
    const dl = sh.find(o => o.type === 'line');
    assert(dl && Math.abs(Math.hypot(dl.p1.x - 70, dl.p1.y - 70) - c.r) < 1e-4 && Math.abs(Math.hypot(dl.p2.x - 70, dl.p2.y - 70) - c.r) < 1e-4, 'ritaglio: la piega tagliata sul bordo del cerchio');
    assert(!sh.some(o => o.type === 'symbol'), 'ritaglio: tolto il simbolo fuori dal cerchio');
    await page.keyboard.press('Control+z');
    assert((await shapes()).length === 4, 'ritaglio annullabile');
    // ridimensiona il gruppo con la maniglia d'angolo (dall'angolo opposto)
    await page.evaluate(() => { const st = OD.app.st; st.sel = new Set(OD.app.st.doc.pages[st.pageIdx].shapes.filter(s => s.type !== 'symbol').map(s => s.id)); OD.app.renderAll(); });
    const h = await page.locator('[data-handle="g2"]').boundingBox();
    const z = await page.evaluate(() => OD.app.st.view.zoom);
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 + 100 * z, h.y + h.height / 2 + 100 * z, { steps: 5 }); await page.mouse.up();
    sh = await shapes();
    const pq = sh.find(o => o.type === 'polygon'), cc = sh.find(o => o.type === 'circle');
    assert(Math.abs(pq.points[0].x - 20) < 1.5 && Math.abs(pq.points[2].x - 220) < 3 && Math.abs(cc.r - 60) < 2, 'gruppo ridimensionato in proporzione dall\'angolo opposto');
    await page.click('#props button[data-scale="0.5"]');
    sh = await shapes();
    assert(Math.abs(sh.find(o => o.type === 'circle').r - cc.r / 2) < 1e-6, 'ridimensiona al 50% dal pannello');
    await page.keyboard.press('Escape');
  }

  // 14d) area ombreggiata e prospettiva
  {
    const approx = (a, b, t) => Math.abs(a - b) <= (t == null ? 1e-6 : t);
    await page.evaluate(() => {
      const st = OD.app.st, R = OD.R; OD.app.runCmd('addPage');
      const sh = st.doc.pages[st.pageIdx].shapes;
      sh.push({ id: 'aq', type: 'polygon', closed: true, fill: '#ffffff', style: R.makeStyle('edge'), points: [{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 120 }, { x: 20, y: 120 }] });
      sh.push({ id: 'ad', type: 'line', p1: { x: 20, y: 120 }, p2: { x: 120, y: 20 }, style: R.makeStyle('valley') });
      sh.push({ id: 'ah', type: 'line', p1: { x: 20, y: 70 }, p2: { x: 120, y: 70 }, style: R.makeStyle('mountain') });
      st.sel.clear(); OD.app.renderAll();
    });
    await page.keyboard.press('a');
    await moveTo(30, 40);
    assert(/3750 mm²/.test(await page.textContent('#status-measure')), 'area: riconosce la regione chiusa dalle linee');
    await clickAt(30, 40);
    let sh = await shapes();
    const ar = sh.find(o => o.shade);
    assert(ar && ar.points.length === 4 && ar.outline === false && sh.indexOf(ar) === 1, 'area ombreggiata senza contorno, sotto le linee');
    const nLines = await page.evaluate((a) => (OD.R.shapeSVG(a).match(/stroke-linecap="butt"/) ? OD.R.shadeLines(a.points, a.shade).length : 0), ar);
    assert(nLines > 20, 'area: linee di ombreggiatura disegnate (' + nLines + ')');
    await page.click('#tool-options [data-amode="draw"]');
    await clickAt(130, 130); await clickAt(170, 130); await clickAt(160, 170); await clickAt(130, 130);
    sh = await shapes();
    assert(sh.filter(o => o.shade).length === 2 && sh.find(o => o.shade && o.points.length === 3), 'area: contorno disegnato a mano');
    await page.evaluate(() => { const st = OD.app.st; st.sel = new Set([st.doc.pages[st.pageIdx].shapes.find(s => s.shade && s.points.length === 3).id]); OD.app.setTool('select'); OD.app.renderAll(); });
    await page.click('#props input[data-k="_outline"]');
    assert((await shapes()).find(o => o.shade && o.points.length === 3).outline !== false, 'area: contorno attivabile dalle proprietà');
    await page.click('#props input[data-k="_outline"]');
    assert((await shapes()).find(o => o.shade && o.points.length === 3).outline === false, 'area: e di nuovo disattivabile');
    // prospettiva
    await page.evaluate(() => { const st = OD.app.st; st.sel = new Set(['aq', 'ad']); OD.app.renderAll(); });
    await page.keyboard.press('w');
    await page.click('#tool-options [data-pp="back"]');
    await page.keyboard.press('Enter');
    sh = await shapes();
    const pq = sh.find(o => o.id === 'aq');
    assert(approx(pq.points[0].x, 35) && approx(pq.points[0].y, 35) && approx(pq.points[1].x, 105) && approx(pq.points[2].x, 120) && approx(pq.points[2].y, 120), 'prospettiva: il lato in alto si allontana');
    const pd = sh.find(o => o.id === 'ad');
    assert(approx(pd.p2.x, 105) && approx(pd.p2.y, 35), 'prospettiva: anche le pieghe seguono la deformazione');
    await page.keyboard.press('Control+z');
    assert(approx((await shapes()).find(o => o.id === 'aq').points[0].x, 20), 'prospettiva annullabile');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  }

  // 15) copia, taglia e incolla nel punto indicato
  {
    const approx = (a, b, t) => Math.abs(a - b) <= (t == null ? 1e-6 : t);
    await page.evaluate(() => { OD.app.runCmd('addPage'); OD.app.setTool('select'); });
    await page.keyboard.press('Escape');
    await page.keyboard.press('l');
    await clickAt(20, 30); await clickAt(60, 30);
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    let sh = await shapes();
    assert(sh.length === 1 && sh[0].type === 'line', 'appunti: linea di prova');
    // tasto destro sull'estremo (20,30): seleziona la linea e apre il menu
    let p = await toScreen(20, 30);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.waitForTimeout(100);
    assert(await page.isVisible('#ctx-menu'), 'menu contestuale con il tasto destro');
    assert(await page.evaluate(() => OD.app.st.sel.size === 1), 'il tasto destro seleziona l\'oggetto');
    await page.click('#ctx-menu [data-ctx="copy"]');
    let cb = await page.evaluate(() => OD.app.st.clipboard);
    assert(cb && cb.base.x === sh[0].p1.x && cb.base.y === sh[0].p1.y, 'copia con punto base agganciato all\'estremo');
    // "Incolla qui" su un punto libero
    p = await toScreen(100, 150);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.waitForTimeout(100);
    await page.click('#ctx-menu [data-ctx="pasteHere"]');
    sh = await shapes();
    assert(sh.length === 2 && approx(sh[1].p1.x, 100, 0.5) && approx(sh[1].p1.y, 150, 0.5) && approx(sh[1].p2.x, 140, 0.5), 'incolla qui: il punto base finisce nel punto indicato');
    // pulsante Incolla: anteprima che segue il cursore, aggancio all'estremo (60,30) della prima linea
    await page.click('#toolbar [data-cmd="paste"]');
    await moveTo(61, 31);
    assert(await page.evaluate(() => !!(OD.app.st.pasting && OD.app.st.pasting.p)), 'modalità incolla con anteprima');
    await clickAt(61, 31);
    sh = await shapes();
    assert(sh.length === 3 && approx(sh[2].p1.x, sh[0].p2.x, 1e-9) && approx(sh[2].p1.y, sh[0].p2.y, 1e-9), 'incolla con il clic, agganciato a un punto notevole');
    // Esc annulla la modalità incolla
    await page.click('#toolbar [data-cmd="paste"]');
    await moveTo(100, 200);
    await page.keyboard.press('Escape');
    await clickAt(100, 200);
    assert((await shapes()).length === 3 && !(await page.evaluate(() => OD.app.st.pasting)), 'Esc annulla l\'incolla');
    // Ctrl+X con il cursore su un estremo, poi Ctrl+V sotto il cursore
    await clickAt(120, 150);
    assert(await page.evaluate(() => OD.app.st.sel.size === 1), 'seleziona la copia');
    await moveTo(140, 150);
    await page.keyboard.press('Control+x');
    assert((await shapes()).length === 2, 'Ctrl+X taglia');
    await moveTo(150, 200);
    await page.keyboard.press('Control+v');
    sh = await shapes();
    assert(sh.length === 3 && approx(sh[2].p2.x, 150, 0.5) && approx(sh[2].p2.y, 200, 0.5) && approx(sh[2].p1.x, 110, 0.5), 'Ctrl+V porta il punto base sotto il cursore');
    // Ctrl+Maiusc+V: posizione originale
    await page.keyboard.press('Control+Shift+v');
    sh = await shapes();
    assert(sh.length === 4 && approx(sh[3].p1.x, 100, 0.5) && approx(sh[3].p1.y, 150, 0.5), 'Ctrl+Maiusc+V incolla nella posizione originale');
    // incolla su un'altra pagina
    await page.evaluate(() => OD.app.runCmd('addPage'));
    await page.evaluate(() => OD.app.runCmd('pasteInPlace'));
    assert((await shapes()).length === 1, 'incolla su un\'altra pagina');
    // il tasto destro che termina un poligono non apre il menu
    await page.keyboard.press('p');
    await clickAt(20, 200); await clickAt(60, 200); await clickAt(40, 240);
    p = await toScreen(40, 240);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.waitForTimeout(100);
    assert(!(await page.isVisible('#ctx-menu')) && (await shapes()).length === 2, 'il tasto destro termina il poligono senza aprire il menu');
    await page.keyboard.press('Escape');
  }

  // ---- menu di aiuto e guide illustrate
  {
    await page.keyboard.press('Escape');
    await page.evaluate(() => { OD.app.st.dirty = false; });
    await page.keyboard.press('F1');
    assert(await page.isVisible('#modal .help-menu'), 'F1 apre il menu di aiuto');
    const voci = await page.$$eval('#modal [data-help]', bs => bs.map(b => b.dataset.help));
    assert(voci.join(',') === 'quick,assiomi,basi', 'menu di aiuto: guida rapida, assiomi, basi');
    await page.click('#modal [data-help="quick"]');
    assert(await page.isVisible('#modal table'), 'guida rapida dal menu');
    await page.click('#modal [data-help-back]');
    assert(await page.isVisible('#modal .help-menu'), 'ritorno al menu di aiuto');
    for (const [k, titolo, pagine] of [['assiomi', 'Gli assiomi di Huzita–Hatori', 11], ['basi', 'Le basi di partenza', 16]]) {
      if (!(await page.isVisible('#modal .help-menu'))) await page.evaluate(() => OD.app.showHelp());
      await page.click(`#modal [data-help="${k}"]`);
      assert(await page.isVisible('#guide') && !(await page.isVisible('#modal')), `la guida ${k} si apre`);
      const fr = page.frame({ url: new RegExp(`guide/${k}/index.html`) });
      await fr.waitForLoadState('load');
      assert((await fr.textContent('h1')).trim() === titolo, `titolo della guida ${k}`);
      const img = await fr.$$eval('img', is => ({ n: is.length, rotte: is.filter(i => !i.complete || !i.naturalWidth).length }));
      assert(img.n > 5 && img.rotte === 0, `figure della guida ${k} caricate (${img.n}, rotte ${img.rotte})`);
      assert(!(await fr.content()).includes('.origami</code>'), `la guida ${k} nell'app non rimanda a Apri…`);
      await page.click('#guide-open');
      await page.waitForFunction((t) => OD.app.st.doc.pages.length > 5 && document.getElementById('guide').classList.contains('hidden'), null, { timeout: 3000 });
      const n = await page.evaluate(() => OD.app.st.doc.pages.length);
      assert(n === pagine, `figure della guida ${k} aperte come progetto (${n} pagine)`);
    }
    await page.evaluate(() => OD.app.openGuide('basi'));
    await page.keyboard.press('Escape');
    assert(!(await page.isVisible('#guide')), 'Esc chiude la guida');
  }

  assert(errors.length === 0, 'nessun errore in console' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log('\nTutti i test superati.');
})().catch(async (e) => { console.error(e.message); process.exit(1); });
