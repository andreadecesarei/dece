// Crea guida-assiomi.pdf dalla pagina HTML (le figure vanno generate prima con genera-figure.js)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const html = path.join(__dirname, 'guida-assiomi.html');
  let src = fs.readFileSync(html, 'utf8');
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, 'fig', 'messer.json'), 'utf8'));
  src = src.replace('MESSER_RATIO', m.ratio.toFixed(6).replace('.', ','));
  const tmp = path.join(__dirname, '.stampa.html');
  fs.writeFileSync(tmp, src);
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + tmp); await p.waitForTimeout(500);
  await p.pdf({ path: path.join(__dirname, 'guida-assiomi.pdf'), format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#888">Assiomi di Huzita–Hatori · pagina <span class="pageNumber"></span> di <span class="totalPages"></span></div>',
    margin: { top: '16mm', bottom: '18mm', left: '15mm', right: '15mm' } });
  fs.unlinkSync(tmp);
  await b.close();
  console.log('PDF creato');
})();
