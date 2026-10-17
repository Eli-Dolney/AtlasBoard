const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')

app.setName('Atlas')

// Earlier builds were named "Atlas Home"; keep using that profile folder so
// nobody loses their local database when the app is renamed. An explicit
// --user-data-dir (used to run a second, isolated copy) is left alone.
const legacyUserData = path.join(app.getPath('appData'), 'Atlas Home')
const currentUserData = path.join(app.getPath('appData'), 'Atlas')
if (!app.commandLine.hasSwitch('user-data-dir') && require('node:fs').existsSync(legacyUserData) && !require('node:fs').existsSync(currentUserData)) app.setPath('userData', legacyUserData)

// ---------- Automatic backups ----------
// The renderer exports the whole IndexedDB as JSON; this side writes it to a
// folder the user can see, keeps the newest copies, and prunes the rest.
const KEEP_BACKUPS = 14
const BACKUP_PATTERN = /^atlas-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/
const settingsFile = () => path.join(app.getPath('userData'), 'atlas-desktop-settings.json')
// Keep an existing "Atlas Home Backups" folder; new installs use "Atlas Backups".
const defaultBackupFolder = () => {
  const legacy = path.join(app.getPath('documents'), 'Atlas Home Backups')
  return require('node:fs').existsSync(legacy) ? legacy : path.join(app.getPath('documents'), 'Atlas Backups')
}

async function readSettings() {
  try {
    return JSON.parse(await fs.readFile(settingsFile(), 'utf8'))
  } catch {
    return {}
  }
}

async function writeSettings(settings) {
  await fs.mkdir(path.dirname(settingsFile()), { recursive: true })
  await fs.writeFile(settingsFile(), JSON.stringify(settings, null, 2))
}

async function backupFolder() {
  const settings = await readSettings()
  return typeof settings.backupFolder === 'string' && settings.backupFolder ? settings.backupFolder : defaultBackupFolder()
}

async function listBackups(folder) {
  let names = []
  try {
    names = (await fs.readdir(folder)).filter(name => BACKUP_PATTERN.test(name))
  } catch {
    return []
  }
  const files = []
  for (const name of names) {
    try {
      const stat = await fs.stat(path.join(folder, name))
      files.push({ name, path: path.join(folder, name), createdAt: stat.mtimeMs, size: stat.size })
    } catch {
      /* skipped between readdir and stat */
    }
  }
  return files.sort((a, b) => b.createdAt - a.createdAt)
}

async function backupInfo() {
  const folder = await backupFolder()
  const files = await listBackups(folder)
  return { folder, latest: files[0] ?? null, count: files.length }
}

function backupName(date) {
  const pad = n => String(n).padStart(2, '0')
  return `atlas-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`
}

async function writeBackup(json) {
  if (typeof json !== 'string' || json.length < 2) throw new Error('Backup payload was empty.')
  const folder = await backupFolder()
  await fs.mkdir(folder, { recursive: true })
  const target = path.join(folder, backupName(new Date()))
  const temp = `${target}.part`
  await fs.writeFile(temp, json, 'utf8')
  await fs.rename(temp, target)
  const files = await listBackups(folder)
  for (const old of files.slice(KEEP_BACKUPS)) await fs.rm(old.path, { force: true })
  const stat = await fs.stat(target)
  return { name: path.basename(target), path: target, createdAt: stat.mtimeMs, size: stat.size }
}

ipcMain.handle('atlas:write-backup', (_event, json) => writeBackup(json))
ipcMain.handle('atlas:backup-info', () => backupInfo())
ipcMain.handle('atlas:choose-backup-folder', async event => {
  const owner = BrowserWindow.fromWebContents(event.sender)
  const result = await dialog.showOpenDialog(owner, {
    title: 'Choose where Atlas keeps automatic backups',
    defaultPath: await backupFolder(),
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || !result.filePaths[0]) return null
  await writeSettings({ ...(await readSettings()), backupFolder: result.filePaths[0] })
  return backupInfo()
})
ipcMain.handle('atlas:reveal-backup-folder', async () => {
  const folder = await backupFolder()
  await fs.mkdir(folder, { recursive: true })
  await shell.openPath(folder)
})

// ---------- Folder sync ----------
// The renderer names a folder once (via the dialog); every later call is
// confined to paths inside it.
const fsSync = require('node:fs')
const insideFolder = (folder, relative) => {
  const target = path.resolve(folder, relative)
  if (target !== folder && !target.startsWith(folder + path.sep)) throw new Error('Path escapes the sync folder.')
  return target
}
const watchers = new Map() // folder -> { watcher, timer, senders:Set }

ipcMain.handle('atlas:sync-choose-folder', async event => {
  const owner = BrowserWindow.fromWebContents(event.sender)
  const result = await dialog.showOpenDialog(owner, {
    title: 'Choose a folder that your devices share (iCloud Drive, Dropbox, Syncthing…)',
    properties: ['openDirectory', 'createDirectory'],
  })
  return result.canceled ? null : result.filePaths[0]
})
ipcMain.handle('atlas:sync-list', async (_event, folder, dir) => {
  const target = insideFolder(folder, dir)
  let names = []
  try {
    names = await fs.readdir(target)
  } catch {
    return []
  }
  const entries = []
  for (const name of names) {
    try {
      const stat = await fs.stat(path.join(target, name))
      if (stat.isFile()) entries.push({ name, size: stat.size, modified: stat.mtimeMs })
    } catch {
      /* vanished between readdir and stat */
    }
  }
  return entries
})
ipcMain.handle('atlas:sync-read', async (_event, folder, relative) => {
  try {
    const buffer = await fs.readFile(insideFolder(folder, relative))
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw error
  }
})
ipcMain.handle('atlas:sync-write', async (_event, folder, relative, data) => {
  const target = insideFolder(folder, relative)
  await fs.mkdir(path.dirname(target), { recursive: true })
  const temp = `${target}.${process.pid}.part`
  await fs.writeFile(temp, Buffer.from(data))
  await fs.rename(temp, target)
})
ipcMain.handle('atlas:sync-remove', async (_event, folder, relative) => {
  await fs.rm(insideFolder(folder, relative), { force: true })
})
ipcMain.on('atlas:sync-watch', (event, folder) => {
  let entry = watchers.get(folder)
  if (!entry) {
    entry = { watcher: null, timer: null, senders: new Set() }
    try {
      entry.watcher = fsSync.watch(folder, { recursive: true }, (_type, filename) => {
        if (filename && String(filename).endsWith('.part')) return
        clearTimeout(entry.timer)
        entry.timer = setTimeout(() => {
          for (const sender of entry.senders) if (!sender.isDestroyed()) sender.send('atlas:sync-changed', folder)
        }, 600)
      })
    } catch (error) {
      console.warn('Could not watch sync folder:', error)
    }
    watchers.set(folder, entry)
  }
  entry.senders.add(event.sender)
})
ipcMain.on('atlas:sync-unwatch', (event, folder) => {
  const entry = watchers.get(folder)
  if (!entry) return
  entry.senders.delete(event.sender)
  if (!entry.senders.size) {
    entry.watcher?.close()
    clearTimeout(entry.timer)
    watchers.delete(folder)
  }
})

// ---------- Window ----------
function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 940,
    minHeight: 640,
    title: 'Atlas',
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  const appFile = path.join(__dirname, '..', 'dist', 'index.html')
  window.loadFile(appFile, { hash: '/dashboard' })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://')) return
    event.preventDefault()
    if (url.startsWith('https://')) void shell.openExternal(url)
  })
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === 'notifications' && webContents.getURL().startsWith('file://'))
  })

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin'
        ? [{ label: 'Atlas', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] }]
        : []),
      { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }] },
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'close' }] },
    ]),
  )

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
