const { contextBridge, ipcRenderer } = require('electron')

// The renderer only ever sees these four calls; no Node access leaks through.
contextBridge.exposeInMainWorld('atlasDesktop', {
  writeBackup: json => ipcRenderer.invoke('atlas:write-backup', json),
  getBackupInfo: () => ipcRenderer.invoke('atlas:backup-info'),
  chooseBackupFolder: () => ipcRenderer.invoke('atlas:choose-backup-folder'),
  revealBackupFolder: () => ipcRenderer.invoke('atlas:reveal-backup-folder'),
  // Folder sync: the main process reads and writes inside the chosen folder only.
  sync: {
    chooseFolder: () => ipcRenderer.invoke('atlas:sync-choose-folder'),
    list: (folder, dir) => ipcRenderer.invoke('atlas:sync-list', folder, dir),
    read: (folder, path) => ipcRenderer.invoke('atlas:sync-read', folder, path),
    write: (folder, path, data) => ipcRenderer.invoke('atlas:sync-write', folder, path, data),
    remove: (folder, path) => ipcRenderer.invoke('atlas:sync-remove', folder, path),
    watch: (folder, onChange) => {
      const handler = (_event, changedFolder) => {
        if (changedFolder === folder) onChange()
      }
      ipcRenderer.on('atlas:sync-changed', handler)
      ipcRenderer.send('atlas:sync-watch', folder)
      return () => {
        ipcRenderer.removeListener('atlas:sync-changed', handler)
        ipcRenderer.send('atlas:sync-unwatch', folder)
      }
    },
  },
})
