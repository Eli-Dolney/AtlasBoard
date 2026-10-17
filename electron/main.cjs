const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')

app.setName('Atlas Home')

// ---------- Automatic backups ----------
// The renderer exports the whole IndexedDB as JSON; this side writes it to a
// folder the user can see, keeps the newest copies, and prunes the rest.
const KEEP_BACKUPS = 14
const BACKUP_PATTERN = /^atlas-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/
const settingsFile = () => path.join(app.getPath('userData'), 'atlas-desktop-settings.json')
const defaultBackupFolder = () => path.join(app.getPath('documents'), 'Atlas Home Backups')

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

// ---------- Window ----------
function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 940,
    minHeight: 640,
    title: 'Atlas Home',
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
        ? [{ label: 'Atlas Home', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] }]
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
