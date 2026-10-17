import { db } from './db'

export type DesktopBackupFile = { name: string; path: string; createdAt: number; size: number }
export type DesktopBackupInfo = { folder: string; latest: DesktopBackupFile | null; count: number }

export type DesktopSyncBridge = {
  chooseFolder: () => Promise<string | null>
  list: (folder: string, dir: string) => Promise<{ name: string; size: number; modified: number }[]>
  read: (folder: string, path: string) => Promise<Uint8Array | null>
  write: (folder: string, path: string, data: Uint8Array) => Promise<void>
  remove: (folder: string, path: string) => Promise<void>
  watch: (folder: string, onChange: () => void) => () => void
}

type DesktopBridge = {
  writeBackup: (json: string) => Promise<DesktopBackupFile>
  getBackupInfo: () => Promise<DesktopBackupInfo>
  chooseBackupFolder: () => Promise<DesktopBackupInfo | null>
  revealBackupFolder: () => Promise<void>
  sync?: DesktopSyncBridge
}

declare global {
  interface Window {
    atlasDesktop?: DesktopBridge
  }
}

const LAST_KEY = 'atlas-desktop-backup-last'
const EVERY_MS = 12 * 60 * 60 * 1000 // a fresh file at most twice a day
const CHECK_MS = 30 * 60 * 1000
const FIRST_CHECK_MS = 20 * 1000

export const isDesktopApp = () => typeof window !== 'undefined' && !!window.atlasDesktop

export function lastDesktopBackupAt() {
  const value = Number(localStorage.getItem(LAST_KEY))
  return Number.isFinite(value) && value > 0 ? value : null
}

export async function runDesktopBackup() {
  const bridge = window.atlasDesktop
  if (!bridge) throw new Error('Automatic backups are only available in the desktop app.')
  // Loaded on demand so the add-on stays out of the startup bundle.
  await import('dexie-export-import')
  const json = await (await db.export()).text()
  const file = await bridge.writeBackup(json)
  localStorage.setItem(LAST_KEY, String(file.createdAt))
  window.dispatchEvent(new CustomEvent('atlas-desktop-backup', { detail: file }))
  return file
}

export const getDesktopBackupInfo = () => window.atlasDesktop?.getBackupInfo() ?? Promise.resolve(null)
export const chooseDesktopBackupFolder = () => window.atlasDesktop?.chooseBackupFolder() ?? Promise.resolve(null)
export const revealDesktopBackupFolder = () => window.atlasDesktop?.revealBackupFolder() ?? Promise.resolve()

export function isDesktopBackupDue(now = Date.now()) {
  const last = lastDesktopBackupAt()
  return !last || now - last >= EVERY_MS
}

// Runs in the renderer: checks on launch and every half hour, writes when due.
export function startDesktopBackups() {
  if (!isDesktopApp()) return () => {}
  let running = false
  const tick = async () => {
    if (running || !isDesktopBackupDue()) return
    running = true
    try {
      await runDesktopBackup()
    } catch (error) {
      console.warn('Automatic backup failed:', error)
    } finally {
      running = false
    }
  }
  const first = window.setTimeout(() => void tick(), FIRST_CHECK_MS)
  const interval = window.setInterval(() => void tick(), CHECK_MS)
  return () => {
    window.clearTimeout(first)
    window.clearInterval(interval)
  }
}
