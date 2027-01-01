// Copia le guide (HTML + figure + progetto di esempio) in src/guide, per includerle nelle app Windows e Android.
// Da eseguire dopo aver rigenerato figure e PDF delle guide: node docs/copia-guide.js
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), DEST = path.join(ROOT, 'src', 'guide');

const GUIDE = [
  { key: 'assiomi', dir: 'guida-assiomi', html: 'guida-assiomi.html', project: 'assiomi-huzita-hatori.origami',
    fix: (s) => s.replace('MESSER_RATIO', JSON.parse(fs.readFileSync(path.join(__dirname, 'guida-assiomi', 'fig', 'messer.json'), 'utf8')).ratio.toFixed(6).replace('.', ',')) },
  { key: 'basi', dir: 'guida-basi', html: 'guida-basi.html', project: 'basi-di-partenza.origami' }
];

fs.rmSync(DEST, { recursive: true, force: true });
for (const g of GUIDE) {
  const src = path.join(__dirname, g.dir), out = path.join(DEST, g.key);
  fs.mkdirSync(path.join(out, 'fig'), { recursive: true });
  let html = fs.readFileSync(path.join(src, g.html), 'utf8');
  if (g.fix) html = g.fix(html);
  // nell'app il progetto si apre con il pulsante del visualizzatore, non con Apri…
  const re = /Il\s+progetto\s+con\s+tutte\s+le\s+figure\s+è\s+<code>[^<]+<\/code>:\s*aprilo\s+con\s+<span class="menu">Apri…<\/span>\s+per\s+([^(]+)\(una figura per pagina\)\./;
  if (!re.test(html)) throw new Error('Frase sul progetto non trovata in ' + g.html);
  html = html.replace(re, 'Con il pulsante <b>Apri le figure nel programma</b>, in alto, le apri come nuovo progetto per $1(una figura per pagina).');
  fs.writeFileSync(path.join(out, 'index.html'), html);
  const used = new Set([...html.matchAll(/src="fig\/([^"]+)"/g)].map(m => m[1]));
  for (const f of used) fs.copyFileSync(path.join(src, 'fig', f), path.join(out, 'fig', f));
  // il progetto come script (si carica anche da file:// e da Android, dove fetch dei file locali non è garantito)
  const doc = fs.readFileSync(path.join(src, g.project), 'utf8');
  fs.writeFileSync(path.join(out, 'progetto.js'), `(window.OD_GUIDE_PROJECTS = window.OD_GUIDE_PROJECTS || {})[${JSON.stringify(g.key)}] = ${JSON.stringify(doc)};\n`);
  console.log(g.key, '→', path.relative(ROOT, out), `(${used.size} figure)`);
}
