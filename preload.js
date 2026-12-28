// Ponte sicuro tra renderer e processo principale
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  isElectron: true,
  saveFile: (opts) => ipcRenderer.invoke('save-file', opts),
  saveFilesToFolder: (opts) => ipcRenderer.invoke('save-files-to-folder', opts),
  openFile: (opts) => ipcRenderer.invoke('open-file', opts),
  readPath: (p) => ipcRenderer.invoke('read-path', p),
  exportPdf: (opts) => ipcRenderer.invoke('export-pdf', opts),
  saveBinary: (opts) => ipcRenderer.invoke('save-binary', opts),
  openBinary: (opts) => ipcRenderer.invoke('open-binary', opts),
  setDirty: (v) => ipcRenderer.send('set-dirty', v),
  setTitle: (t) => ipcRenderer.send('set-title', t),
  onOpenPath: (cb) => ipcRenderer.on('open-path', (_e, p) => cb(p)),
  updateInfo: () => ipcRenderer.invoke('update-info'),
  httpGetText: (url) => ipcRenderer.invoke('http-get-text', url),
  downloadUpdate: (opts) => ipcRenderer.invoke('download-update', opts),
  applyUpdate: (opts) => ipcRenderer.invoke('apply-update', opts),
  onUpdateProgress: (cb) => ipcRenderer.on('update-progress', (_e, p) => cb(p))
});
