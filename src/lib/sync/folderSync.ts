import * as Y from 'yjs'
import { REMOTE_ORIGIN, tableMap } from './yjsMirror'
import type { AtlasDB } from '../db'
import { blobToBytes, extensionForType } from '../attachments'

// A folder that another service keeps in sync (iCloud Drive, Dropbox,
// Syncthing, a NAS). Each device writes only its own snapshot file, so the
// syncing service never sees two devices edit the same file.
export type FolderEntry = { name: string; size: number; modified: number }
export type FolderAdapter = {
  label: string
  list: (dir: string) => Promise<FolderEntry[]>
  read: (path: string) => Promise<Uint8Array | null>
  write: (path: string, data: Uint8Array) => Promise<void>
  remove?: (path: string) => Promise<void>
  // Resolves when the folder may have changed (file watcher); optional.
  watch?: (onChange: () => void) => () => void
}

export type Peer = { id: string; name: string; updatedAt: number }
export type SyncStatus = {
  enabled: boolean
  folderLabel: string | null
  lastPushAt: number | null
  lastPullAt: number | null
  lastError: string | null
  busy: boolean
  peers: Peer[]
}

const SNAP_DIR = 'devices'
const ATTACHMENTS_DIR = 'attachments'
const PUSH_DEBOUNCE_MS = 2500
const POLL_MS = 15_000

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const deviceIdentity = () => {
  let id = localStorage.getItem('atlas-device-id')
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem('atlas-device-id', id)
  }
  const name =
    localStorage.getItem('atlas-device-name') ||
    (typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) ? 'Mac' : typeof navigator !== 'undefined' && /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : 'Device')
  return { id, name }
}

export type EngineOptions = {
  deviceId: string
  deviceName: string
  pollMs?: number
  pushDebounceMs?: number
  onStatus?: (status: SyncStatus) => void
}

export class SyncEngine {
  private db: AtlasDB
  private doc: Y.Doc
  private adapter: FolderAdapter
  private options: EngineOptions
  private status: SyncStatus
  private lastPushedVector: Uint8Array | null = null
  private seen = new Map<string, string>() // file name -> `${size}:${modified}`
  private pushTimer: number | null = null
  private pollTimer: number | null = null
  private unwatch: (() => void) | null = null
  private stopped = false
  private pendingAttachments = new Set<string>()
  private running: Promise<void> | null = null
  private docListener = (_update: Uint8Array, origin: unknown) => {
    if (origin !== REMOTE_ORIGIN) this.schedulePush()
  }

  constructor(db: AtlasDB, doc: Y.Doc, adapter: FolderAdapter, options: EngineOptions) {
    this.db = db
    this.doc = doc
    this.adapter = adapter
    this.options = options
    this.status = { enabled: true, folderLabel: adapter.label, lastPushAt: null, lastPullAt: null, lastError: null, busy: false, peers: [] }
  }

  getStatus() {
    return this.status
  }

  private update(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch }
    this.options.onStatus?.(this.status)
  }

  start() {
    this.doc.on('update', this.docListener)
    this.unwatch = this.adapter.watch?.(() => this.schedulePull()) ?? null
    const poll = this.options.pollMs ?? POLL_MS
    if (poll > 0 && typeof window !== 'undefined') this.pollTimer = window.setInterval(() => void this.syncNow(), poll)
    void this.syncNow()
  }

  stop() {
    this.stopped = true
    this.doc.off('update', this.docListener)
    this.unwatch?.()
    if (this.pushTimer) clearTimeout(this.pushTimer)
    if (this.pollTimer) clearInterval(this.pollTimer)
    this.update({ enabled: false, busy: false })
  }

  noteLocalAttachment(id: string) {
    this.pendingAttachments.add(id)
    this.schedulePush()
  }

  schedulePush() {
    if (this.stopped) return
    if (this.pushTimer) clearTimeout(this.pushTimer)
    this.pushTimer = (typeof window !== 'undefined' ? window : globalThis).setTimeout(() => void this.push(), this.options.pushDebounceMs ?? PUSH_DEBOUNCE_MS) as unknown as number
  }

  schedulePull() {
    if (this.stopped) return
    void this.pull()
  }

  // One full pass: pull others' snapshots, then push ours if it changed.
  syncNow() {
    if (this.running) return this.running
    this.running = (async () => {
      await this.pull()
      await this.push()
    })().finally(() => {
      this.running = null
    })
    return this.running
  }

  async push() {
    if (this.stopped) return
    const vector = Y.encodeStateVector(this.doc)
    const changed = !this.lastPushedVector || !equalBytes(vector, this.lastPushedVector)
    this.update({ busy: true })
    try {
      if (changed) {
        const snapshot = Y.encodeStateAsUpdate(this.doc)
        await this.adapter.write(`${SNAP_DIR}/${this.options.deviceId}.ysnap`, snapshot)
        await this.adapter.write(
          `${SNAP_DIR}/${this.options.deviceId}.json`,
          encoder.encode(JSON.stringify({ id: this.options.deviceId, name: this.options.deviceName, updatedAt: Date.now(), bytes: snapshot.byteLength }))
        )
        this.lastPushedVector = vector
        this.update({ lastPushAt: Date.now(), lastError: null })
      }
      await this.pushAttachments()
    } catch (error) {
      this.update({ lastError: error instanceof Error ? error.message : 'Could not write to the sync folder.' })
    } finally {
      this.update({ busy: false })
    }
  }

  async pull() {
    if (this.stopped) return
    this.update({ busy: true })
    try {
      const entries = await this.adapter.list(SNAP_DIR)
      const peers: Peer[] = []
      for (const entry of entries) {
        if (entry.name.endsWith('.json')) {
          const bytes = await this.adapter.read(`${SNAP_DIR}/${entry.name}`)
          if (bytes) {
            try {
              const meta = JSON.parse(decoder.decode(bytes)) as Peer
              if (meta.id && meta.id !== this.options.deviceId) peers.push({ id: meta.id, name: meta.name || 'Device', updatedAt: meta.updatedAt || entry.modified })
            } catch {
              /* ignore a half-written file */
            }
          }
          continue
        }
        if (!entry.name.endsWith('.ysnap')) continue
        if (entry.name.startsWith(this.options.deviceId)) continue
        const stamp = `${entry.size}:${entry.modified}`
        if (this.seen.get(entry.name) === stamp) continue
        const bytes = await this.adapter.read(`${SNAP_DIR}/${entry.name}`)
        if (!bytes || !bytes.byteLength) continue
        try {
          Y.applyUpdate(this.doc, bytes, REMOTE_ORIGIN)
          this.seen.set(entry.name, stamp)
        } catch (error) {
          console.warn(`Sync skipped ${entry.name}:`, error)
        }
      }
      await this.pullAttachments()
      this.update({ lastPullAt: Date.now(), peers, lastError: null })
    } catch (error) {
      this.update({ lastError: error instanceof Error ? error.message : 'Could not read the sync folder.' })
    } finally {
      this.update({ busy: false })
    }
  }

  // Attachment files: upload local blobs the folder lacks, download the rest.
  private async pushAttachments() {
    const local = await this.db.attachments.toArray()
    if (!local.length) return
    const remote = new Set((await this.adapter.list(ATTACHMENTS_DIR)).map(e => e.name))
    for (const attachment of local) {
      const name = `${attachment.id}.${extensionForType(attachment.type)}`
      if (remote.has(name) && !this.pendingAttachments.has(attachment.id)) continue
      try {
        await this.adapter.write(`${ATTACHMENTS_DIR}/${name}`, await blobToBytes(attachment.blob))
        this.pendingAttachments.delete(attachment.id)
      } catch (error) {
        console.warn(`Sync could not upload attachment ${attachment.id}:`, error)
      }
    }
  }

  private async pullAttachments() {
    const metas = tableMap(this.doc, 'attachments')
    if (!metas.size) return
    const have = new Set((await this.db.attachments.toCollection().primaryKeys()) as string[])
    for (const [id, fields] of metas) {
      if (have.has(id)) continue
      const meta = fields.toJSON() as { type?: string; name?: string; workspaceId?: string; size?: number; createdAt?: number }
      const bytes = await this.adapter.read(`${ATTACHMENTS_DIR}/${id}.${extensionForType(meta.type ?? '')}`)
      if (!bytes) continue
      try {
        await this.db.attachments.put({
        id,
        workspaceId: meta.workspaceId ?? 'default-ws',
        name: meta.name ?? 'image',
        type: meta.type ?? 'application/octet-stream',
        size: bytes.byteLength,
          blob: new Blob([bytes as BlobPart], { type: meta.type }),
          createdAt: meta.createdAt ?? Date.now(),
        })
      } catch (error) {
        console.warn(`Sync could not store attachment ${id}:`, error)
      }
    }
  }
}

function equalBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

// ---------- Adapters ----------
// In-memory folder shared between engines (tests and demos).
export function memoryFolder(label = 'Memory'): FolderAdapter & { files: Map<string, { data: Uint8Array; modified: number }> } {
  const files = new Map<string, { data: Uint8Array; modified: number }>()
  const listeners = new Set<() => void>()
  let clock = 0
  return {
    label,
    files,
    list: async dir =>
      Array.from(files.entries())
        .filter(([path]) => path.startsWith(`${dir}/`))
        .map(([path, file]) => ({ name: path.slice(dir.length + 1), size: file.data.byteLength, modified: file.modified })),
    read: async path => files.get(path)?.data ?? null,
    write: async (path, data) => {
      files.set(path, { data: new Uint8Array(data), modified: ++clock })
      for (const listener of listeners) listener()
    },
    remove: async path => {
      files.delete(path)
    },
    watch: onChange => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
  }
}

type DesktopSync = {
  list: (folder: string, dir: string) => Promise<FolderEntry[]>
  read: (folder: string, path: string) => Promise<Uint8Array | null>
  write: (folder: string, path: string, data: Uint8Array) => Promise<void>
  remove: (folder: string, path: string) => Promise<void>
  watch: (folder: string, onChange: () => void) => () => void
}

// Electron: the main process does the file work (see electron/main.cjs).
export function electronFolder(folder: string, bridge: DesktopSync): FolderAdapter {
  return {
    label: folder,
    list: dir => bridge.list(folder, dir),
    read: path => bridge.read(folder, path),
    write: (path, data) => bridge.write(folder, path, data),
    remove: path => bridge.remove(folder, path),
    watch: onChange => bridge.watch(folder, onChange),
  }
}

// Browser: a directory the person picked with the File System Access API.
export function directoryHandleFolder(handle: FileSystemDirectoryHandle): FolderAdapter {
  const dirFor = async (parts: string[], create: boolean) => {
    let current = handle
    for (const part of parts) current = await current.getDirectoryHandle(part, { create })
    return current
  }
  const split = (path: string) => {
    const parts = path.split('/').filter(Boolean)
    return { dirs: parts.slice(0, -1), file: parts[parts.length - 1] }
  }
  return {
    label: handle.name,
    list: async dir => {
      try {
        const directory = await dirFor(dir.split('/').filter(Boolean), false)
        const out: FolderEntry[] = []
        for await (const [name, entry] of directory as unknown as AsyncIterable<[string, FileSystemHandle]>) {
          if (entry.kind !== 'file') continue
          const file = await (entry as FileSystemFileHandle).getFile()
          out.push({ name, size: file.size, modified: file.lastModified })
        }
        return out
      } catch {
        return []
      }
    },
    read: async path => {
      try {
        const { dirs, file } = split(path)
        const directory = await dirFor(dirs, false)
        const fileHandle = await directory.getFileHandle(file)
        return new Uint8Array(await (await fileHandle.getFile()).arrayBuffer())
      } catch {
        return null
      }
    },
    write: async (path, data) => {
      const { dirs, file } = split(path)
      const directory = await dirFor(dirs, true)
      const fileHandle = await directory.getFileHandle(file, { create: true })
      const writable = await fileHandle.createWritable()
      await writable.write(data as BufferSource)
      await writable.close()
    },
    remove: async path => {
      const { dirs, file } = split(path)
      const directory = await dirFor(dirs, false)
      await directory.removeEntry(file)
    },
  }
}
