import { useSyncExternalStore } from 'react'
import * as Y from 'yjs'
import { db } from '../db'
import { createMirror } from './yjsMirror'
import type { ServerSyncEngine, ServerAccount, ServerProbe } from './serverSync'

// The server transport loads only when it is used or looked for.
const serverSync = () => import('./serverSync')
export const probeServer = async (): Promise<ServerProbe> => (await serverSync()).probeServer()
import { SyncEngine, deviceIdentity, directoryHandleFolder, electronFolder, type FolderAdapter, type SyncStatus } from './folderSync'
import { kvDelete, kvGet, kvSet } from './kv'

// Owns the one mirror and engine for the app, remembers how sync was set up,
// and exposes a small store for the UI.

type SyncConfig = { mode: 'electron'; folder: string } | { mode: 'fsaccess' } | { mode: 'server'; account: ServerAccount }
const CONFIG_KEY = 'atlas-sync-config'
const HANDLE_KEY = 'sync-directory-handle'

export type SyncView = SyncStatus & {
  mode: SyncConfig['mode'] | null
  needsPermission: boolean
  supportsElectron: boolean
  supportsFolderPicker: boolean
  deviceName: string
}

type PickerWindow = Window & { showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle> }
type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?: (d: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (d: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
}

const readConfig = (): SyncConfig | null => {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null')
  } catch {
    return null
  }
}

// Installed at import time so the Dexie middleware is in place before the
// database opens; it stays inert until sync is enabled.
export const mirror = createMirror(db, {
  persistName: 'atlas-sync-mirror',
  onLocalMutation: (table, keys) => {
    if (table === 'attachments') for (const key of keys) engine?.noteLocalAttachment(key)
  },
})

let engine: SyncEngine | ServerSyncEngine | null = null
const listeners = new Set<() => void>()
let view: SyncView = {
  enabled: false,
  folderLabel: null,
  lastPushAt: null,
  lastPullAt: null,
  lastError: null,
  busy: false,
  peers: [],
  mode: null,
  needsPermission: false,
  supportsElectron: typeof window !== 'undefined' && !!window.atlasDesktop?.sync,
  supportsFolderPicker: typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function',
  deviceName: typeof window !== 'undefined' ? deviceIdentity().name : 'Device',
}

const setView = (patch: Partial<SyncView>) => {
  view = { ...view, ...patch }
  for (const listener of listeners) listener()
}

export const subscribeSync = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const getSyncView = () => view
export const useSyncStatus = () => useSyncExternalStore(subscribeSync, getSyncView, getSyncView)

async function start(adapter: FolderAdapter, mode: SyncConfig['mode']) {
  engine?.stop()
  await mirror.setActive(true)
  await mirror.reconcile()
  const { id, name } = deviceIdentity()
  engine = new SyncEngine(db, mirror.doc, adapter, { deviceId: id, deviceName: name, onStatus: status => setView({ ...status, mode, needsPermission: false }) })
  setView({ enabled: true, mode, folderLabel: adapter.label, needsPermission: false, lastError: null })
  engine.start()
}

// Called once at app start: resumes whatever was configured.
export async function bootSync() {
  const config = readConfig()
  if (!config) return
  try {
    if (config.mode === 'server') {
      await startServer(config.account, false)
    } else if (config.mode === 'electron') {
      const bridge = window.atlasDesktop?.sync
      if (!bridge) return
      await start(electronFolder(config.folder, bridge), 'electron')
    } else {
      const handle = await kvGet<PermissionHandle>(HANDLE_KEY)
      if (!handle) return
      const permission = handle.queryPermission ? await handle.queryPermission({ mode: 'readwrite' }) : 'granted'
      if (permission === 'granted') await start(directoryHandleFolder(handle), 'fsaccess')
      else setView({ mode: 'fsaccess', folderLabel: handle.name, needsPermission: true })
    }
  } catch (error) {
    setView({ lastError: error instanceof Error ? error.message : 'Sync could not start.' })
  }
}

// ----- Through the Atlas server this page came from -----
async function startServer(account: ServerAccount, joining: boolean) {
  engine?.stop()
  await mirror.setActive(true)
  const { id, name } = deviceIdentity()
  const { ServerSyncEngine, joinServer } = await serverSync()
  const next = new ServerSyncEngine(db, mirror.doc, {
    account,
    deviceId: id,
    deviceName: name,
    onStatus: status => setView({ ...status, mode: 'server', needsPermission: false }),
  })
  engine = next
  setView({ ...next.getStatus(), mode: 'server', needsPermission: false })
  if (joining) {
    await joinServer(mirror, next)
  } else {
    // Already paired: record anything changed while sync was not running,
    // then connect. Being offline is fine; the connection retries by itself.
    await mirror.reconcile()
    void next.start().catch(error => setView({ lastError: error instanceof Error ? error.message : 'Sync could not connect.' }))
  }
}

// Needs a signed-in server account; call from a click.
export async function enableServerSync() {
  const probe = await probeServer()
  if (probe.state === 'unavailable') throw new Error('There is no Atlas server at this address.')
  if (probe.state === 'signed-out') throw new Error('Sign in under Shared projects first.')
  // A doc that was emptied by "Stop syncing" still remembers those removals;
  // connecting it would pass them on. A reload starts from a clean one.
  if (!mirror.isActive() && Y.encodeStateAsUpdate(mirror.doc).byteLength > 2) throw new Error('Reload Atlas once, then turn sync on.')
  // Loaded on demand: the backup code is large and only needed for this click.
  await (await import('../safetyBackup')).createSafetyBackup('before-import')
  try {
    await startServer(probe.account, true)
  } catch (error) {
    engine?.stop()
    engine = null
    await mirror.reset()
    setView({ enabled: false, mode: null, folderLabel: null, peers: [], busy: false })
    throw error
  }
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ mode: 'server', account: probe.account } satisfies SyncConfig))
  return true
}

// Desktop app: pick a folder with the system dialog.
export async function enableElectronFolder() {
  const bridge = window.atlasDesktop?.sync
  if (!bridge) throw new Error('Folder sync needs the desktop app or a Chromium browser.')
  const folder = await bridge.chooseFolder()
  if (!folder) return false
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ mode: 'electron', folder } satisfies SyncConfig))
  await start(electronFolder(folder, bridge), 'electron')
  return true
}

// Browser: pick a folder with the File System Access API (needs a click).
export async function enableBrowserFolder() {
  const picker = (window as PickerWindow).showDirectoryPicker
  if (!picker) throw new Error('This browser cannot open folders. Use the desktop app, Chrome, or Edge.')
  const handle = await picker.call(window, { mode: 'readwrite' })
  await kvSet(HANDLE_KEY, handle)
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ mode: 'fsaccess' } satisfies SyncConfig))
  await start(directoryHandleFolder(handle), 'fsaccess')
  return true
}

// Browsers forget folder permission between sessions; ask again on a click.
export async function resumeBrowserFolder() {
  const handle = await kvGet<PermissionHandle>(HANDLE_KEY)
  if (!handle) return false
  const permission = handle.requestPermission ? await handle.requestPermission({ mode: 'readwrite' }) : 'granted'
  if (permission !== 'granted') return false
  await start(directoryHandleFolder(handle), 'fsaccess')
  return true
}

export async function disableSync() {
  const wasServer = view.mode === 'server'
  // Disconnect first: emptying the mirror must never reach the server.
  engine?.stop()
  engine = null
  localStorage.removeItem(CONFIG_KEY)
  await kvDelete(HANDLE_KEY).catch(() => undefined)
  await mirror.reset()
  setView({ enabled: false, mode: null, folderLabel: null, peers: [], busy: false, needsPermission: false, lastError: null })
  // Start again from a clean mirror so sync can be turned back on safely.
  if (wasServer && typeof window !== 'undefined') window.location.reload()
}

export const syncNow = () => engine?.syncNow() ?? Promise.resolve()

export function setDeviceName(name: string) {
  localStorage.setItem('atlas-device-name', name.trim() || 'Device')
  setView({ deviceName: name.trim() || 'Device' })
}
