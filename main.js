// Origami Diagrammer - processo principale Electron
const { app, BrowserWindow, ipcMain, dialog, Menu, shell, net } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

let win = null;
let dirty = false;
let forceClose = false;

function fileArg(argv) {
  return argv.slice(1).find(a => /\.origami$/i.test(a) && fs.existsSync(a)) || null;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: 'Origami Diagrammer',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Link esterni nel browser di sistema
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('close', (e) => {
    if (!dirty || forceClose) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Esci senza salvare', 'Annulla'],
      defaultId: 1,
      cancelId: 1,
      title: 'Modifiche non salvate',
      message: 'Ci sono modifiche non salvate. Uscire comunque?'
    });
    if (choice !== 0) e.preventDefault();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const f = fileArg(argv);
    if (f) win.webContents.send('open-path', f);
  });
  app.whenReady().then(() => {
    createWindow();
    const f = fileArg(process.argv);
    if (f) win.webContents.once('did-finish-load', () => win.webContents.send('open-path', f));
  });
  app.on('window-all-closed', () => app.quit());
}

ipcMain.on('set-dirty', (_e, value) => { dirty = !!value; });
ipcMain.on('set-title', (_e, title) => { if (win) win.setTitle(String(title)); });

ipcMain.handle('save-file', async (_e, { content, defaultPath, filters, filePath }) => {
  let target = filePath;
  if (!target) {
    const r = await dialog.showSaveDialog(win, { defaultPath, filters });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  await fs.promises.writeFile(target, content, 'utf8');
  return target;
});

ipcMain.handle('save-files-to-folder', async (_e, { files }) => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Scegli la cartella di destinazione',
    properties: ['openDirectory', 'createDirectory']
  });
  if (r.canceled || !r.filePaths.length) return null;
  const dir = r.filePaths[0];
  for (const f of files) {
    const data = f.base64 ? Buffer.from(f.content, 'base64') : f.content;
    await fs.promises.writeFile(path.join(dir, f.name), data, f.base64 ? undefined : 'utf8');
  }
  return dir;
});

ipcMain.handle('open-file', async (_e, { filters }) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths.length) return null;
  const p = r.filePaths[0];
  return { path: p, content: await fs.promises.readFile(p, 'utf8') };
});

ipcMain.handle('save-binary', async (_e, { base64, defaultPath, filters, filePath }) => {
  let target = filePath;
  if (!target) {
    const r = await dialog.showSaveDialog(win, { defaultPath, filters });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  await fs.promises.writeFile(target, Buffer.from(base64, 'base64'));
  return target;
});

ipcMain.handle('open-binary', async (_e, { filters }) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths.length) return null;
  const p = r.filePaths[0];
  return { path: p, base64: (await fs.promises.readFile(p)).toString('base64') };
});

ipcMain.handle('read-path', async (_e, p) => {
  return { path: p, content: await fs.promises.readFile(p, 'utf8') };
});

ipcMain.handle('export-pdf', async (_e, { html, defaultPath, filePath }) => {
  let target = filePath;
  if (!target) {
    const r = await dialog.showSaveDialog(win, { defaultPath, filters: [{ name: 'Documento PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  const tmp = path.join(os.tmpdir(), `origami-pdf-${process.pid}-${Date.now()}.html`);
  await fs.promises.writeFile(tmp, html, 'utf8');
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true } });
  try {
    await pdfWin.loadFile(tmp);
    const data = await pdfWin.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });
    await fs.promises.writeFile(target, data);
    return target;
  } finally {
    pdfWin.destroy();
    fs.promises.unlink(tmp).catch(() => {});
  }
});

ipcMain.on('quit-now', () => { forceClose = true; if (win) win.close(); });

// ------------------------------------------------------------------
// Aggiornamenti: le build sono pubblicate come release su GitHub
// (tag "windows-N"). Si accettano solo indirizzi di questo repository.
// ------------------------------------------------------------------
const API_PREFIX = 'https://api.github.com/repos/andreadecesarei/dece/';
const DL_PREFIX = 'https://github.com/andreadecesarei/dece/releases/download/';
let downloaded = null;

function buildNumber() {
  try { return Number(JSON.parse(fs.readFileSync(path.join(__dirname, 'build-info.json'), 'utf8')).build) || 0; } catch (e) { return 0; }
}

ipcMain.handle('update-info', () => ({
  channel: 'windows', build: buildNumber(), version: app.getVersion(),
  portable: !!process.env.PORTABLE_EXECUTABLE_FILE, supported: process.platform === 'win32' && app.isPackaged
}));

ipcMain.handle('http-get-text', async (_e, url) => {
  if (typeof url !== 'string' || !url.startsWith(API_PREFIX)) throw new Error('Indirizzo non consentito');
  const r = await net.fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OrigamiDiagrammer' } });
  if (!r.ok) throw new Error('risposta HTTP ' + r.status);
  return r.text();
});

ipcMain.handle('download-update', async (e, { url, name }) => {
  if (typeof url !== 'string' || !url.startsWith(DL_PREFIX)) throw new Error('Indirizzo non consentito');
  const safe = String(name || 'aggiornamento.exe').replace(/[^A-Za-z0-9 ()._-]/g, '_');
  // versione portable: il nuovo eseguibile va accanto a quello attuale; installer: cartella temporanea
  const dir = process.env.PORTABLE_EXECUTABLE_DIR || path.join(os.tmpdir(), 'origami-diagrammer-update');
  await fs.promises.mkdir(dir, { recursive: true });
  const dest = path.join(dir, safe);
  const r = await net.fetch(url, { headers: { 'User-Agent': 'OrigamiDiagrammer' } });
  if (!r.ok || !r.body) throw new Error('risposta HTTP ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0;
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  let loaded = 0, last = 0;
  try {
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      loaded += value.length;
      if (!out.write(Buffer.from(value))) await new Promise(res => out.once('drain', res));
      if (loaded - last > 1 << 20) { last = loaded; e.sender.send('update-progress', { loaded, total }); }
    }
  } finally {
    await new Promise(res => out.end(res));
  }
  if (total && loaded !== total) { await fs.promises.unlink(tmp).catch(() => {}); throw new Error('scaricamento incompleto'); }
  await fs.promises.rename(tmp, dest);
  downloaded = dest;
  return dest;
});

ipcMain.handle('apply-update', async (_e, { file }) => {
  if (!downloaded || file !== downloaded || !fs.existsSync(file)) throw new Error('File di aggiornamento non trovato');
  spawn(file, [], { detached: true, stdio: 'ignore' }).unref();
  forceClose = true;
  setTimeout(() => app.quit(), 400);
  return { started: true };
});
