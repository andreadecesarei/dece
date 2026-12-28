// Origami Diagrammer - ponte verso Android (Capacitor).
// Definisce window.native con la stessa interfaccia del preload di Electron,
// usando il selettore di file di sistema e il servizio di stampa di Android.
// Su desktop e nel browser non fa nulla.
(function () {
  'use strict';
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform() || window.native) return;

  const call = (method, opts) => C.nativePromise('OrigamiFiles', method, opts || {});
  const MIME = {
    origami: 'application/octet-stream', json: 'application/json', svg: 'image/svg+xml', pdf: 'application/pdf',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp'
  };
  const extOf = (name) => { const m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
  const mimeOf = (name) => MIME[extOf(name)] || 'application/octet-stream';
  function mimesOf(filters) {
    const out = new Set();
    for (const f of filters || []) for (const e of f.extensions || []) {
      if (e === '*') return [];
      if (e === 'origami') { out.add('application/octet-stream'); out.add('application/json'); out.add('text/plain'); }
      else if (MIME[e]) out.add(MIME[e]);
    }
    return [...out];
  }
  // Un URI "content://" non ha un nome leggibile: lo si accoda dopo "#/" in modo che
  // l'app (che usa l'ultima parte del percorso come nome del file) mostri il nome giusto.
  const pack = (r) => (r && r.uri ? `${r.uri}#/${r.name || 'file'}` : null);
  const unpack = (p) => String(p).split('#/')[0];

  window.native = {
    isAndroid: true,
    async saveFile({ content, filePath, defaultPath }) {
      if (filePath && filePath.includes('#/')) return pack(await call('writeUri', { uri: unpack(filePath), data: content }));
      const r = await call('createDocument', { name: defaultPath, mime: mimeOf(defaultPath), data: content });
      return r.cancelled ? null : pack(r);
    },
    async saveBinary({ base64, filePath, defaultPath }) {
      if (filePath && filePath.includes('#/')) return pack(await call('writeUri', { uri: unpack(filePath), data: base64, base64: true }));
      const r = await call('createDocument', { name: defaultPath, mime: mimeOf(defaultPath), data: base64, base64: true });
      return r.cancelled ? null : pack(r);
    },
    async saveFilesToFolder({ files }) {
      const list = files.map(f => ({ name: f.name, content: f.content, base64: !!f.base64, mime: mimeOf(f.name) }));
      const r = await call('saveToFolder', { files: list });
      return r.cancelled ? null : (r.folder || 'cartella');
    },
    async openFile({ filters }) {
      const r = await call('openDocument', { mimes: mimesOf(filters) });
      if (r.cancelled) return null;
      return { path: r.writable ? pack(r) : r.name, content: r.content };
    },
    async openBinary({ filters }) {
      const r = await call('openDocument', { mimes: mimesOf(filters), base64: true });
      if (r.cancelled) return null;
      return { path: r.name, base64: r.base64 };
    },
    async readPath(p) { throw new Error('Percorso non disponibile: ' + p); },
    // PDF: si apre la finestra di stampa di Android, dove si sceglie «Salva come PDF»
    async exportPdf({ html, defaultPath }) {
      const m = /@page\s*\{[^}]*size:\s*([\d.]+)mm\s+([\d.]+)mm/.exec(html);
      await call('printHtml', {
        html, name: String(defaultPath || 'diagramma.pdf').replace(/\.pdf$/i, ''),
        widthMm: m ? parseFloat(m[1]) : 210, heightMm: m ? parseFloat(m[2]) : 297
      });
      return null;
    },
    // ---- aggiornamenti dall'app (release su GitHub)
    async updateInfo() { const r = await call('appInfo'); return { channel: 'android', build: Number(r.build) || 0, version: r.version }; },
    async httpGetText(url) { return (await call('getText', { url })).text; },
    async downloadUpdate({ url, name }) { return (await call('downloadUpdate', { url, name })).file; },
    async applyUpdate({ file }) { return call('installApk', { file }); },
    onUpdateProgress(cb) {
      const P = (C.Plugins && C.Plugins.OrigamiFiles) || (C.registerPlugin && C.registerPlugin('OrigamiFiles'));
      if (P && P.addListener) P.addListener('updateProgress', cb);
    },
    setDirty() {},
    setTitle() {},
    onOpenPath() {}
  };
})();
