// Test dell'interfaccia touch (versione Android) in Chromium con emulazione di uno smartphone.
// Il ponte nativo di Capacitor è simulato: si verifica che salvataggi, aperture e PDF
// arrivino al plugin con i parametri giusti.
// Uso: node test/mobile.js [cartella-screenshot]
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const outDir = process.argv[2] || path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });
function assert(cond, msg) { if (!cond) throw new Error('FALLITO: ' + msg); console.log('ok  -', msg); }

(async () => {
  const browser = await chromium.launch();
  // schermo simile a quello di un Honor 90 (circa 412×915 punti CSS)
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  // finto Capacitor: registra le chiamate al plugin e risponde come farebbe Android
  await ctx.addInitScript(() => {
    window.__calls = [];
    const files = { 'content://doc/prova': '' };
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {},
      nativePromise: (plugin, method, opts) => {
        window.__calls.push({ plugin, method, opts });
        if (method === 'createDocument') { files['content://doc/' + opts.name] = opts.data; return Promise.resolve({ uri: 'content://doc/' + encodeURIComponent(opts.name), name: opts.name }); }
        if (method === 'writeUri') return Promise.resolve({ uri: opts.uri, name: 'diagramma.origami' });
        if (method === 'openDocument') return Promise.resolve(window.__openReply || { cancelled: true });
        if (method === 'saveToFolder') return Promise.resolve({ folder: 'Download', count: opts.files.length });
        return Promise.resolve({});
      }
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'src', 'index.html'));
  await page.waitForTimeout(1200);

  const cdp = await ctx.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i })) });
  const tap = async (p) => { await touch('touchStart', [p]); await touch('touchEnd', []); await page.waitForTimeout(150); };
  const toScreen = (x, y) => page.evaluate(([x, y]) => { const v = OD.app.st.view, r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.left + v.x + x * v.zoom, y: r.top + v.y + y * v.zoom }; }, [x, y]);
  const shapes = () => page.evaluate(() => OD.app.st.doc.pages[OD.app.st.pageIdx].shapes);
  const calls = () => page.evaluate(() => window.__calls);

  assert(await page.evaluate(() => document.documentElement.classList.contains('mobile')), 'interfaccia mobile attiva');
  assert(await page.evaluate(() => !!(window.native && window.native.isAndroid)), 'ponte nativo Android installato');
  assert(await page.isVisible('#m-tools button[data-tool="line"]'), 'barra strumenti in basso');
  assert(!(await page.isVisible('#toolbar')), 'menu dei comandi chiuso all\'avvio');
  await page.screenshot({ path: path.join(outDir, 'mobile-1.png') });

  // 1) linea trascinando un dito
  await page.tap('#m-tools button[data-tool="line"]');
  let a = await toScreen(30, 50), b = await toScreen(150, 60);
  await touch('touchStart', [a]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }]); await page.waitForTimeout(16); }
  await touch('touchEnd', []);
  await page.waitForTimeout(100);
  let s = await shapes();
  assert(s.length === 1 && s[0].type === 'line' && Math.abs(s[0].p2.x - 150) < 1, 'linea disegnata trascinando');

  // 2) linea con due tocchi
  await tap(await toScreen(30, 100)); await tap(await toScreen(150, 100));
  s = await shapes();
  assert(s.length === 2 && Math.abs(s[1].p1.x - 30) < 1 && Math.abs(s[1].p2.x - 150) < 1, 'linea disegnata con due tocchi');

  // 3) blocco angolo dal pulsante: la linea si blocca a 0°
  await page.tap('#m-mods [data-latch="ctrl"]');
  await tap(await toScreen(30, 140)); await tap(await toScreen(150, 143));
  s = await shapes();
  assert(s.length === 3 && Math.abs(s[2].p2.y - 140) < 0.01, 'blocco angolo (Ctrl) dal pulsante');
  await page.tap('#m-mods [data-latch="ctrl"]');
  assert(!(await page.evaluate(() => OD.app.st.latch.ctrl)), 'blocco angolo disattivato');

  // 4) pizzico con due dita: zoom senza disegnare nulla
  const z0 = await page.evaluate(() => OD.app.st.view.zoom);
  const c = await toScreen(100, 200);
  await touch('touchStart', [{ x: c.x - 40, y: c.y, id: 0 }]);
  await touch('touchStart', [{ x: c.x - 40, y: c.y, id: 0 }, { x: c.x + 40, y: c.y, id: 1 }]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [{ x: c.x - 40 - i * 8, y: c.y, id: 0 }, { x: c.x + 40 + i * 8, y: c.y, id: 1 }]); await page.waitForTimeout(16); }
  await touch('touchEnd', [{ x: c.x + 120, y: c.y, id: 1 }]);
  await touch('touchEnd', []);
  await page.waitForTimeout(100);
  const z1 = await page.evaluate(() => OD.app.st.view.zoom);
  assert(z1 > z0 * 2.5, `zoom con due dita (${z0.toFixed(2)} → ${z1.toFixed(2)})`);
  assert((await shapes()).length === 3 && !(await page.evaluate(() => OD.app.st.drawing)), 'il pizzico non disegna');
  await page.tap('#m-top [data-m="fit"]');

  // 5) selezione con un tocco ed eliminazione dal pulsante
  await page.tap('#m-tools button[data-tool="select"]');
  await tap(await toScreen(90, 101));
  assert((await page.evaluate(() => OD.app.st.sel.size)) === 1, 'selezione con un tocco (tolleranza touch)');
  await page.tap('#m-mods [data-key="Delete"]');
  assert((await shapes()).length === 2, 'eliminazione dal pulsante');
  await page.tap('#m-top [data-m="undo"]');
  assert((await shapes()).length === 3, 'annulla dalla barra superiore');

  // 6) poligono terminato con ✓
  await page.tap('#m-tools button[data-tool="polygon"]');
  for (const [x, y] of [[40, 180], [120, 180], [80, 240]]) await tap(await toScreen(x, y));
  await page.tap('#m-mods [data-key="Enter"]');
  s = await shapes();
  assert(s.length === 4 && s[3].type === 'polygon' && s[3].points.length === 3, 'poligono terminato con ✓');

  // 7) simbolo dalla tavolozza
  await page.tap('#m-top [data-m="right"]');
  await page.waitForTimeout(250);
  assert(await page.evaluate(() => document.documentElement.classList.contains('right-open')), 'pannello simboli aperto');
  await page.tap('#palette .sym');
  await page.waitForTimeout(250);
  s = await shapes();
  assert(s.length === 5 && s[4].type === 'symbol' && !(await page.evaluate(() => document.documentElement.classList.contains('right-open'))), 'simbolo posato e pannello chiuso');

  // 7b) pressione prolungata: menu contestuale, copia con punto base e incolla nel punto indicato
  const longPress = async (p) => { await touch('touchStart', [p]); await page.waitForTimeout(700); await touch('touchEnd', []); await page.waitForTimeout(150); };
  await page.tap('#m-tools button[data-tool="select"]');
  const n0 = (await shapes()).length;
  const ln = (await shapes()).find(x => x.type === 'line' && Math.abs(x.p1.y - 100) < 1);
  await longPress(await toScreen(ln.p1.x, ln.p1.y));
  assert(await page.isVisible('#ctx-menu'), 'pressione prolungata: menu contestuale');
  assert(await page.evaluate((id) => OD.app.st.sel.has(id) && OD.app.st.sel.size === 1, ln.id), 'pressione prolungata seleziona la linea');
  assert((await shapes()).length === n0 && !(await page.evaluate(() => OD.app.st.drag)), 'la pressione prolungata non sposta nulla');
  await page.tap('#ctx-menu [data-ctx="copy"]');
  let cb = await page.evaluate(() => OD.app.st.clipboard);
  assert(cb.base.x === ln.p1.x && cb.base.y === ln.p1.y, 'copia con punto base sull\'estremo toccato');
  await longPress(await toScreen(60, 260));
  await page.tap('#ctx-menu [data-ctx="pasteHere"]');
  let sh = await shapes();
  let pc = sh[sh.length - 1];
  assert(sh.length === n0 + 1 && Math.abs(pc.p1.x - 60) < 1 && Math.abs(pc.p1.y - 260) < 1, 'incolla qui con la pressione prolungata');
  // menu ☰ → Incolla, poi un tocco sull'estremo della linea incollata
  await page.tap('#m-top [data-m="menu"]');
  await page.tap('#toolbar [data-cmd="paste"]');
  assert(await page.evaluate(() => !!OD.app.st.pasting), 'modalità incolla dal menu');
  await tap(await toScreen(pc.p1.x + 1, pc.p1.y + 1)); // (lontano dai pulsanti rotondi a destra)
  sh = await shapes();
  const pd = sh[sh.length - 1];
  assert(sh.length === n0 + 2 && pd.p1.x === pc.p1.x && pd.p1.y === pc.p1.y && pd.id !== pc.id, 'incolla con un tocco, agganciato all\'estremo');

  // 8) salvataggio tramite il selettore di sistema, poi risalvataggio sullo stesso file
  await page.tap('#m-top [data-m="menu"]');
  assert(await page.isVisible('#toolbar [data-cmd="save"]'), 'menu dei comandi aperto');
  await page.tap('#toolbar [data-cmd="save"]');
  await page.waitForTimeout(150);
  let cl = await calls();
  assert(cl.length === 1 && cl[0].method === 'createDocument' && /\.origami$/.test(cl[0].opts.name) && JSON.parse(cl[0].opts.data).pages.length === 1, 'salvataggio con il selettore di Android');
  assert(await page.evaluate(() => document.getElementById('m-title').textContent) === cl[0].opts.name, 'nome del file nella barra superiore');
  assert(!(await page.evaluate(() => OD.app.isDirty())), 'documento non più modificato');
  await page.evaluate(() => OD.app.runCmd('save'));
  await page.waitForTimeout(150);
  cl = await calls();
  assert(cl[1].method === 'writeUri' && cl[1].opts.uri.startsWith('content://doc/') && !cl[1].opts.uri.includes('#'), 'risalvataggio sullo stesso file');

  // 9) PDF tramite il servizio di stampa, con le dimensioni della pagina
  await page.evaluate(() => OD.app.runCmd('exportPdf'));
  await page.waitForTimeout(150);
  await page.tap('#modal [data-modal="ok"]');
  await page.waitForTimeout(200);
  cl = await calls();
  const pr = cl.find(c => c.method === 'printHtml');
  assert(pr && pr.opts.widthMm === 210 && pr.opts.heightMm === 297 && /<svg/.test(pr.opts.html), 'PDF inviato alla stampa di Android (A4)');

  // 10) PNG di tutte le pagine in una cartella
  await page.evaluate(() => OD.app.runCmd('addPage'));
  await page.evaluate(() => OD.app.runCmd('exportPng'));
  await page.waitForTimeout(150);
  await page.evaluate(() => { const r = [...document.querySelectorAll('#modal input[type=radio]')].find(x => x.value === 'all'); if (r) r.checked = true; });
  await page.tap('#modal [data-modal="ok"]');
  await page.waitForTimeout(800);
  cl = await calls();
  const fo = cl.find(c => c.method === 'saveToFolder');
  assert(fo && fo.opts.files.length === 2 && fo.opts.files.every(f => f.base64 && f.mime === 'image/png'), 'PNG di tutte le pagine salvati in una cartella');

  // 11) apertura di un progetto
  const json = await page.evaluate(() => OD.app.docJson());
  await page.evaluate((j) => { window.__openReply = { uri: 'content://doc/altro.origami', name: 'altro.origami', writable: true, content: j }; }, json);
  await page.evaluate(() => OD.app.runCmd('open'));
  await page.waitForTimeout(200);
  if (await page.isVisible('#modal [data-modal="ok"]')) { await page.tap('#modal [data-modal="ok"]'); await page.waitForTimeout(200); }
  assert(await page.evaluate(() => document.getElementById('m-title').textContent) === 'altro.origami', 'progetto aperto dal selettore');
  cl = await calls();
  const op = cl.filter(c => c.method === 'openDocument').pop();
  assert(op.opts.mimes.length === 0, 'apertura progetti senza filtro di tipo (.origami non ha un tipo MIME noto)');

  // 12) salvataggio automatico e ripristino
  await page.evaluate(() => OD.app.runCmd('addPage'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert(await page.evaluate(() => !!localStorage.getItem('od-autosave-v1')), 'lavoro non salvato conservato');
  await page.reload(); await page.waitForTimeout(1000);
  assert(await page.isVisible('#modal [data-modal="ok"]'), 'proposta di ripristino all\'avvio');
  await page.tap('#modal [data-modal="ok"]'); await page.waitForTimeout(200);
  assert((await page.evaluate(() => OD.app.st.doc.pages.length)) === 3, 'lavoro ripristinato');

  // 13) orizzontale
  await page.setViewportSize({ width: 915, height: 412 }); await page.waitForTimeout(300);
  await page.tap('#m-top [data-m="fit"]'); await page.waitForTimeout(150);
  const ch = await page.evaluate(() => document.getElementById('canvas').getBoundingClientRect().height);
  assert(ch > 200, `area di disegno in orizzontale (${Math.round(ch)} px)`);
  await page.screenshot({ path: path.join(outDir, 'mobile-2-orizzontale.png') });

  assert(errors.length === 0, 'nessun errore in console' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log('\nTutti i test mobile superati.');
})().catch(e => { console.error(e); process.exit(1); });
