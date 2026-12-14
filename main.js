// Origami Diagrammer - processo principale Electron
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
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
