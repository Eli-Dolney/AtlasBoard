const { contextBridge, ipcRenderer } = require('electron')

// The renderer only ever sees these four calls; no Node access leaks through.
contextBridge.exposeInMainWorld('atlasDesktop', {
  writeBackup: json => ipcRenderer.invoke('atlas:write-backup', json),
  getBackupInfo: () => ipcRenderer.invoke('atlas:backup-info'),
  chooseBackupFolder: () => ipcRenderer.invoke('atlas:choose-backup-folder'),
  revealBackupFolder: () => ipcRenderer.invoke('atlas:reveal-backup-folder'),
})
