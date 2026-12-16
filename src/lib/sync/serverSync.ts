import * as Y from 'yjs'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { tableMap, type Mirror } from './yjsMirror'
import type { Peer, SyncStatus } from './folderSync'
import type { AtlasDB } from '../db'
import { blobToBytes } from '../attachments'

// Sync through the Atlas server this page was loaded from. The mirror's Y.Doc
// is shared with the server as `personal:<user id>` over the same live
// connection shared boards use, so only changes travel, in both directions.
// Files (images, uploads) stay out of the doc and move over plain HTTP.

export type ServerAccount = { id: string; username: string }
export type ServerProbe =
  | { state: 'unavailable' } // no Atlas server at this address (GitHub Pages, desktop app)
  | { state: 'signed-out' }
  | { state: 'signed-in'; account: ServerAccount; hasData: boolean }

const ATTACHMENT_SWEEP_MS = 60_000
const FIRST_SYNC_TIMEOUT_MS = 30_000

const isJson = (response: Response) => (response.headers.get('content-type') ?? '').includes('application/json')

// Looks for a server without assuming one: a static host answers /api with a page, not JSON.
export async function probeServer(fetcher: typeof fetch = fetch): Promise<ServerProbe> {
  if (typeof location === 'undefined' || !location.protocol.startsWith('http')) return { state: 'unavailable' }
  try {
    const me = await fetcher('/api/me', { credentials: 'same-origin', cache: 'no-store' })
    if (!isJson(me)) return { state: 'unavailable' }
    if (me.status === 401) return { state: 'signed-out' }
    if (!me.ok) return { state: 'unavailable' }
    const account = (await me.json()) as ServerAccount
    const personal = await fetcher('/api/personal', { credentials: 'same-origin', cache: 'no-store' })
    // An older server without personal sync answers 404 here.
    if (!personal.ok || !isJson(personal)) return { state: 'unavailable' }
    return { state: 'signed-in', account, hasData: !!((await personal.json()) as { hasData?: boolean }).hasData }
  } catch {
    return { state: 'unavailable' }
  }
}

export type ServerEngineOptions = {
  account: ServerAccount
  deviceId: string
  deviceName: string
  onStatus?: (status: SyncStatus) => void
  onSignedOut?: () => void
  // Test seams.
  fetcher?: typeof fetch
  createProvider?: (options: ConstructorParameters<typeof HocuspocusProvider>[0]) => Promise<HocuspocusProvider> | HocuspocusProvider
}

export class ServerSyncEngine {
  private db: AtlasDB
  private doc: Y.Doc
  private options: ServerEngineOptions
  private status: SyncStatus
  private provider: HocuspocusProvider | null = null
  private stopped = false
  private sweepTimer: ReturnType<typeof setInterval> | null = null
  private pendingAttachments = new Set<string>()
  // Files being saved after a download; storing one is not a local edit to send back.
  private storing = new Set<string>()
  private sweeping: Promise<void> | null = null
  private firstSync: { resolve: () => void; reject: (error: Error) => void } | null = null

  constructor(db: AtlasDB, doc: Y.Doc, options: ServerEngineOptions) {
    this.db = db
    this.doc = doc
    this.options = options
    this.status = {
      enabled: true,
      folderLabel: `${typeof location === 'undefined' ? 'server' : location.host} · ${options.account.username}`,
      lastPushAt: null,
      lastPullAt: null,
      lastError: null,
      busy: true,
      peers: [],
    }
  }

  // Wrapped, not borrowed: the browser's fetch refuses to run detached from window.
  private fetcher: typeof fetch = (input, init) => (this.options.fetcher ?? fetch)(input, init)

  private update(patch: Partial<SyncStatus>) {
    if (this.stopped) return
    this.status = { ...this.status, ...patch }
    this.options.onStatus?.(this.status)
  }

  getStatus() {
    return this.status
  }

  // Opens the connection. The promise settles on the first full exchange with
  // the server, so a caller can wait before merging this device's data in;
  // later reconnects are automatic and silent.
  async start(): Promise<void> {
    const settled = new Promise<void>((resolve, reject) => {
      this.firstSync = { resolve, reject }
    })
    const timeout = setTimeout(() => this.firstSync?.reject(new Error('The server did not answer. Check the connection and try again.')), FIRST_SYNC_TIMEOUT_MS)
    void settled.catch(() => undefined).finally(() => clearTimeout(timeout))

    const create =
      this.options.createProvider ??
      (async options => {
        const { HocuspocusProvider } = await import('@hocuspocus/provider')
        return new HocuspocusProvider(options)
      })
    this.provider = await create({
      url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collaboration`,
      name: `personal:${this.options.account.id}`,
      document: this.doc,
      token: 'cookie',
      onStatus: ({ status }) => {
        if (status === 'connected') this.update({ lastError: null })
        else if (status === 'disconnected') this.update({ busy: false, peers: [] })
      },
      onSynced: () => {
        this.update({ busy: false, lastPullAt: Date.now(), lastError: null })
        this.firstSync?.resolve()
        this.firstSync = null
        void this.sweepAttachments()
      },
      onAuthenticationFailed: () => {
        this.update({ busy: false, lastError: 'Signed out of the server. Sign in under Shared projects to keep syncing.' })
        this.firstSync?.reject(new Error('Sign in under Shared projects first.'))
        this.firstSync = null
        this.options.onSignedOut?.()
      },
      onStateless: ({ payload }) => {
        try {
          const message = JSON.parse(payload) as { type?: string }
          if (message.type === 'saved') this.update({ lastPushAt: Date.now(), lastError: null })
          else if (message.type === 'save-error') this.update({ lastError: 'The server could not save. Changes stay on this device and will be sent again.' })
        } catch {
          /* not for us */
        }
      },
      onAwarenessUpdate: ({ states }) => {
        const peers = new Map<string, Peer>()
        for (const state of states) {
          const device = (state as { device?: { id?: string; name?: string } }).device
          if (device?.id && device.id !== this.options.deviceId) peers.set(device.id, { id: device.id, name: device.name || 'Device', updatedAt: Date.now() })
        }
        this.update({ peers: [...peers.values()] })
      },
    })
    if (this.stopped) {
      this.provider.destroy()
      this.provider = null
      return
    }
    this.provider.setAwarenessField('device', { id: this.options.deviceId, name: this.options.deviceName })
    this.doc.on('update', this.onDocUpdate)
    this.sweepTimer = setInterval(() => void this.sweepAttachments(), ATTACHMENT_SWEEP_MS)
    return settled
  }

  private onDocUpdate = (_update: Uint8Array, origin: unknown) => {
    if (origin !== this.provider) return
    this.update({ lastPullAt: Date.now() })
    // A new file's details arrived; fetch the file itself.
    void this.sweepAttachments()
  }

  stop() {
    this.doc.off('update', this.onDocUpdate)
    if (this.sweepTimer) clearInterval(this.sweepTimer)
    this.provider?.destroy()
    this.provider = null
    this.firstSync?.reject(new Error('Sync was stopped.'))
    this.firstSync = null
    this.update({ enabled: false, busy: false, peers: [] })
    this.stopped = true
  }

  noteLocalAttachment(id: string) {
    if (this.storing.has(id)) return
    this.pendingAttachments.add(id)
    void this.sweepAttachments()
  }

  // "Sync now": ask the server to confirm it has saved, and re-check files.
  async syncNow() {
    this.provider?.sendStateless('save-status')
    await this.sweepAttachments()
  }

  // Files: upload the ones the server lacks, download the ones this device lacks.
  sweepAttachments() {
    if (this.stopped) return Promise.resolve()
    if (this.sweeping) return this.sweeping
    this.sweeping = (async () => {
      try {
        const listing = await this.fetcher('/api/personal/attachments', { credentials: 'same-origin', cache: 'no-store' })
        if (!listing.ok) return
        const remote = new Set(((await listing.json()) as { ids: string[] }).ids)
        const local = await this.db.attachments.toArray()
        for (const attachment of local) {
          if (remote.has(attachment.id) && !this.pendingAttachments.has(attachment.id)) continue
          const sent = await this.fetcher(`/api/personal/attachments/${encodeURIComponent(attachment.id)}`, {
            method: 'PUT',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: (await blobToBytes(attachment.blob)) as BodyInit,
          })
          if (sent.ok) this.pendingAttachments.delete(attachment.id)
        }
        const have = new Set(local.map(a => a.id))
        for (const [id, fields] of tableMap(this.doc, 'attachments')) {
          if (have.has(id) || !remote.has(id)) continue
          const response = await this.fetcher(`/api/personal/attachments/${encodeURIComponent(id)}`, { credentials: 'same-origin' })
          if (!response.ok) continue
          const meta = fields.toJSON() as { type?: string; name?: string; workspaceId?: string; createdAt?: number }
          const bytes = await response.arrayBuffer()
          this.storing.add(id)
          try {
            await this.db.attachments.put({
              id,
              workspaceId: meta.workspaceId ?? 'default-ws',
              name: meta.name ?? 'image',
              type: meta.type ?? 'application/octet-stream',
              size: bytes.byteLength,
              blob: new Blob([bytes], { type: meta.type }),
              createdAt: meta.createdAt ?? Date.now(),
            })
          } finally {
            this.storing.delete(id)
          }
        }
      } catch (error) {
        console.warn('Sync could not exchange files with the server:', error)
      } finally {
        this.sweeping = null
      }
    })()
    return this.sweeping
  }
}

// A device's first connection: take in what the server already has, then add
// what only this device has. The server's rows land in the local database
// before this device's are compared, so where both hold the same item the
// server's copy is the one kept and nothing local is sent over it.
export async function joinServer(mirror: Mirror, engine: ServerSyncEngine) {
  await engine.start()
  await mirror.flush()
  return mirror.reconcile()
}
