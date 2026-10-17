import * as Y from 'yjs'
import type { DBCore, DBCoreMutateRequest, Middleware } from 'dexie'
import type { AtlasDB } from '../db'

// Mirrors the Dexie database into one Y.Doc so devices can merge their
// changes. Each table is a top-level named Y.Map (named types are shared
// deterministically, so two devices never race to create the same table),
// and each row inside it is a Y.Map of fields: last write wins per field.
// Local Dexie writes flow in through a DBCore middleware; changes from other
// devices (Y updates) are written back into Dexie, and the middleware skips
// exactly those write-backs so a local edit made at the same moment still counts.

export const LOCAL_ORIGIN = 'atlas-local'
export const REMOTE_ORIGIN = 'atlas-remote'
const TABLE_PREFIX = 't:'

// Tables that never leave the device.
const EXCLUDED_TABLES = new Set(['focusTimers'])
// Blob columns stay out of the Y.Doc; files travel separately.
const STRIPPED_FIELDS: Record<string, string[]> = { attachments: ['blob'] }

type Plain = Record<string, unknown>
type RowMap = Y.Map<unknown>
type TableMap = Y.Map<RowMap>

export const tableMap = (doc: Y.Doc, table: string) => doc.getMap<RowMap>(`${TABLE_PREFIX}${table}`)

const stripRow = (table: string, row: Plain): Plain => {
  const drop = STRIPPED_FIELDS[table]
  if (!drop) return row
  const copy = { ...row }
  for (const field of drop) delete copy[field]
  return copy
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export type MirrorOptions = {
  persistName?: string // y-indexeddb database name; omit for memory only (tests)
  onLocalMutation?: (table: string, keys: string[]) => void
}

export type Mirror = {
  doc: Y.Doc
  ready: Promise<void>
  isActive: () => boolean
  setActive: (active: boolean) => Promise<void>
  // Writes every Dexie row into the doc (idempotent), then imports doc-only rows.
  reconcile: () => Promise<{ pushed: number; imported: number }>
  // Resolves once pending remote changes have been written to Dexie.
  flush: () => Promise<void>
  // Stops mirroring and empties the doc and its local store (used when sync is turned off).
  reset: () => Promise<void>
  destroy: () => Promise<void>
}

export function createMirror(db: AtlasDB, options: MirrorOptions = {}): Mirror {
  const doc = new Y.Doc({ gc: true })
  let active = false
  let pending: Promise<void> = Promise.resolve()
  // Rows currently being written back from the doc: `${table}/${id}` -> the
  // JSON the middleware will see (or DELETED). Only an exact match is an echo.
  const echoes = new Map<string, string>()
  const echoKey = (table: string, id: string) => `${table}/${id}`
  const DELETED = '\u0000deleted'
  let persistence: { whenSynced: Promise<unknown>; destroy: () => Promise<void>; clearData: () => Promise<void> } | null = null
  const syncedTables = () => db.tables.map(t => t.name).filter(name => !EXCLUDED_TABLES.has(name))

  // ----- Dexie -> Y -----
  const writeRow = (table: string, row: Plain) => {
    const id = String(row.id)
    const rows: TableMap = tableMap(doc, table)
    const clean = stripRow(table, row)
    let fields = rows.get(id)
    if (!fields) {
      fields = new Y.Map<unknown>()
      rows.set(id, fields)
    }
    for (const [key, value] of Object.entries(clean)) {
      if (value === undefined) {
        if (fields.has(key)) fields.delete(key)
        continue
      }
      if (!fields.has(key) || !same(fields.get(key), value)) fields.set(key, value)
    }
    for (const key of Array.from(fields.keys())) if (!(key in clean) || clean[key] === undefined) fields.delete(key)
  }

  const onMutate = (table: string, req: DBCoreMutateRequest) => {
    if (!active || EXCLUDED_TABLES.has(table)) return
    const changed: string[] = []
    doc.transact(() => {
      if (req.type === 'add' || req.type === 'put') {
        for (const value of req.values) {
          if (!value || typeof value !== 'object' || !('id' in value)) continue
          const row = value as Plain
          const id = String(row.id)
          if (echoes.get(echoKey(table, id)) === JSON.stringify(stripRow(table, row))) continue
          writeRow(table, row)
          changed.push(id)
        }
      } else if (req.type === 'delete') {
        const rows = tableMap(doc, table)
        for (const key of req.keys) {
          const id = String(key)
          if (echoes.get(echoKey(table, id)) !== DELETED) rows.delete(id)
        }
      } else if (req.type === 'deleteRange') {
        const rows = tableMap(doc, table)
        for (const key of Array.from(rows.keys())) rows.delete(key)
      }
    }, LOCAL_ORIGIN)
    if (changed.length) options.onLocalMutation?.(table, changed)
  }

  const middleware: Middleware<DBCore> = {
    stack: 'dbcore',
    name: 'atlasSyncMirror',
    create: downlevel => ({
      ...downlevel,
      table: tableName => {
        const downTable = downlevel.table(tableName)
        return {
          ...downTable,
          mutate: req =>
            downTable.mutate(req).then(res => {
              try {
                onMutate(tableName, req)
              } catch (error) {
                console.warn('Sync mirror could not record a change:', error)
              }
              return res
            }),
        }
      },
    }),
  }
  db.use(middleware)

  // ----- Y -> Dexie -----
  const applyRemote = async (table: string, puts: Set<string>, deletes: Set<string>) => {
    const dexieTable = db.table(table)
    const rows = tableMap(doc, table)
    for (const id of puts) {
      const fields = rows.get(id)
      if (!fields) continue
      const row = fields.toJSON() as Plain
      if (table === 'attachments') {
        const existing = (await dexieTable.get(id)) as Plain | undefined
        if (existing?.blob) row.blob = existing.blob
        else continue // the file arrives separately; the sync engine fills it in
      }
      const key = echoKey(table, id)
      echoes.set(key, JSON.stringify(stripRow(table, row)))
      try {
        await dexieTable.put(row)
      } catch (error) {
        console.warn(`Sync could not apply ${table}/${id}:`, error)
      } finally {
        echoes.delete(key)
      }
    }
    if (deletes.size) {
      const ids = Array.from(deletes)
      for (const id of ids) echoes.set(echoKey(table, id), DELETED)
      try {
        await dexieTable.bulkDelete(ids)
      } catch (error) {
        console.warn(`Sync could not delete from ${table}:`, error)
      } finally {
        for (const id of ids) echoes.delete(echoKey(table, id))
      }
    }
  }

  const queueApply = (table: string, puts: Set<string>, deletes: Set<string>) => {
    pending = pending.then(() => applyRemote(table, puts, deletes)).catch(error => console.warn('Sync apply failed:', error))
  }

  const observe = (table: string) => {
    tableMap(doc, table).observeDeep((events, transaction) => {
      if (transaction.origin === LOCAL_ORIGIN) return
      const puts = new Set<string>()
      const deletes = new Set<string>()
      for (const event of events) {
        const path = event.path.map(String)
        if (path.length === 0) {
          for (const [id, change] of event.changes.keys) {
            if (change.action === 'delete') {
              deletes.add(id)
              puts.delete(id)
            } else {
              puts.add(id)
              deletes.delete(id)
            }
          }
        } else {
          puts.add(path[0])
          deletes.delete(path[0])
        }
      }
      if (puts.size || deletes.size) queueApply(table, puts, deletes)
    })
  }
  for (const table of syncedTables()) observe(table)

  // ----- Persistence -----
  let resolveReady: () => void = () => {}
  const ready = new Promise<void>(resolve => {
    resolveReady = resolve
  })
  const openPersistence = async () => {
    if (!options.persistName || persistence) return
    const { IndexeddbPersistence } = await import('y-indexeddb')
    const store = new IndexeddbPersistence(options.persistName, doc)
    persistence = store
    await store.whenSynced
  }

  const reconcile = async () => {
    let pushed = 0
    let imported = 0
    await ready
    for (const name of syncedTables()) {
      const dexieTable = db.table(name)
      const localRows = (await dexieTable.toArray()) as Plain[]
      const localIds = new Set(localRows.map(r => String(r.id)))
      const rows = tableMap(doc, name)
      doc.transact(() => {
        for (const row of localRows) {
          const before = rows.get(String(row.id))?.toJSON()
          if (!before || !same(before, stripRow(name, row))) {
            writeRow(name, row)
            pushed += 1
          }
        }
      }, LOCAL_ORIGIN)
      const missing = new Set<string>()
      for (const id of rows.keys()) if (!localIds.has(id)) missing.add(id)
      imported += missing.size
      if (missing.size) await applyRemote(name, missing, new Set())
    }
    return { pushed, imported }
  }

  const setActive = async (next: boolean) => {
    if (next && !active) {
      await openPersistence()
      active = true
      resolveReady()
    } else if (!next) {
      active = false
    }
  }

  const reset = async () => {
    active = false
    doc.transact(() => {
      for (const name of syncedTables()) {
        const rows = tableMap(doc, name)
        for (const key of Array.from(rows.keys())) rows.delete(key)
      }
    }, LOCAL_ORIGIN)
    if (persistence) {
      await persistence.clearData()
      await persistence.destroy()
      persistence = null
    }
  }

  return {
    doc,
    ready,
    isActive: () => active,
    setActive,
    reconcile,
    flush: () => pending,
    reset,
    destroy: async () => {
      active = false
      await persistence?.destroy()
      doc.destroy()
    },
  }
}
