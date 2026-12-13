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
  await page.selectOption('#props select[data-k="_preset"]', 'mountain');
  s = await shapes();
  assert(s.some(o => o.style && o.style.dash === 'mountain'), 'stile cambiato in piega a monte');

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

  await page.evaluate(() => { OD.app.st.pageIdx = 0; OD.app.renderAll(); OD.app.zoomFit(); });
  await page.keyboard.press('Escape');
  await page.screenshot({ path: path.join(outDir, 'screenshot.png') });

  assert(errors.length === 0, 'nessun errore in console' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log('\nTutti i test superati.');
})().catch(async (e) => { console.error(e.message); process.exit(1); });
