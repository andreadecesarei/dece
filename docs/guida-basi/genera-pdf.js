// Crea guida-basi.pdf dalla pagina HTML (le figure vanno generate prima con genera-figure.js)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const html = path.join(__dirname, 'guida-basi.html');
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + html); await p.waitForTimeout(500);
  await p.pdf({ path: path.join(__dirname, 'guida-basi.pdf'), format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#888">Le basi di partenza · pagina <span class="pageNumber"></span> di <span class="totalPages"></span></div>',
    margin: { top: '16mm', bottom: '18mm', left: '15mm', right: '15mm' } });
  await b.close();
  console.log('PDF creato');
})();
