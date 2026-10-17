import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { AtlasDB } from '../db'
import { createMirror, REMOTE_ORIGIN, tableMap, type Mirror } from './yjsMirror'
import { SyncEngine, memoryFolder } from './folderSync'
import { blobToBytes } from '../attachments'

let counter = 0
const openDb = async () => {
  const db = new AtlasDB(`sync-test-${++counter}-${Date.now()}`)
  const mirror = createMirror(db)
  await mirror.setActive(true)
  await db.open()
  return { db, mirror }
}
const cleanup: Array<{ db: AtlasDB; mirror: Mirror }> = []
afterEach(async () => {
  for (const item of cleanup.splice(0)) {
    await item.mirror.destroy()
    await item.db.delete()
  }
})

describe('Dexie ⇄ Yjs mirror', () => {
  it('records local writes, updates, and deletes in the doc', async () => {
    const a = await openDb()
    cleanup.push(a)
    await a.db.lists.add({ id: 'l1', workspaceId: 'ws', title: 'Home', sort: 0 })
    await a.db.tasks.add({ id: 't1', listId: 'l1', title: 'Water plants', sort: 0, tags: ['home'] })
    await a.db.tasks.update('t1', { title: 'Water the plants', priority: 'high' })
    const rows = tableMap(a.mirror.doc, 'tasks')
    expect(rows.get('t1')!.toJSON()).toMatchObject({ id: 't1', title: 'Water the plants', priority: 'high', tags: ['home'] })
    await a.db.tasks.delete('t1')
    expect(rows.has('t1')).toBe(false)
    await a.db.lists.clear()
    expect(tableMap(a.mirror.doc, 'lists').size).toBe(0)
  })

  it('applies remote updates into Dexie and merges field-level edits', async () => {
    const a = await openDb()
    const b = await openDb()
    cleanup.push(a, b)
    await a.db.tasks.add({ id: 't1', listId: 'l1', title: 'Shared', sort: 0 })
    Y.applyUpdate(b.mirror.doc, Y.encodeStateAsUpdate(a.mirror.doc), REMOTE_ORIGIN)
    await b.mirror.flush()
    expect((await b.db.tasks.get('t1'))?.title).toBe('Shared')

    // Different fields changed on each device merge without losing either.
    await a.db.tasks.update('t1', { priority: 'high' })
    await b.db.tasks.update('t1', { dueAt: 123 })
    Y.applyUpdate(b.mirror.doc, Y.encodeStateAsUpdate(a.mirror.doc), REMOTE_ORIGIN)
    Y.applyUpdate(a.mirror.doc, Y.encodeStateAsUpdate(b.mirror.doc), REMOTE_ORIGIN)
    await a.mirror.flush()
    await b.mirror.flush()
    expect(await a.db.tasks.get('t1')).toMatchObject({ priority: 'high', dueAt: 123 })
    expect(await b.db.tasks.get('t1')).toMatchObject({ priority: 'high', dueAt: 123 })

    // A delete on one device removes the row on the other.
    await b.db.tasks.delete('t1')
    Y.applyUpdate(a.mirror.doc, Y.encodeStateAsUpdate(b.mirror.doc), REMOTE_ORIGIN)
    await a.mirror.flush()
    expect(await a.db.tasks.get('t1')).toBeUndefined()
  })

  it('keeps a local write made while a remote row is being written back', async () => {
    const a = await openDb()
    const b = await openDb()
    cleanup.push(a, b)
    await a.db.tasks.add({ id: 't1', listId: 'l1', title: 'From A', sort: 0 })
    // Slow B's write-back down so a local add lands while it is still in flight.
    const put = b.db.tasks.put.bind(b.db.tasks)
    vi.spyOn(b.db.tasks, 'put').mockImplementation((async (row: Parameters<typeof put>[0]) => {
      await new Promise(resolve => setTimeout(resolve, 30))
      return put(row)
    }) as typeof b.db.tasks.put)
    Y.applyUpdate(b.mirror.doc, Y.encodeStateAsUpdate(a.mirror.doc), REMOTE_ORIGIN)
    await new Promise(resolve => setTimeout(resolve, 5))
    await b.db.tasks.add({ id: 't2', listId: 'l1', title: 'Typed on B meanwhile', sort: 1 })
    await b.mirror.flush()
    expect((await b.db.tasks.get('t1'))?.title).toBe('From A')
    expect(tableMap(b.mirror.doc, 'tasks').get('t2')?.get('title')).toBe('Typed on B meanwhile')
  })

  it('reconciles rows written before the mirror was active, both directions', async () => {
    const db = new AtlasDB(`sync-test-pre-${Date.now()}`)
    const mirror = createMirror(db)
    cleanup.push({ db, mirror })
    await db.open()
    await db.notes.add({ id: 'n1', workspaceId: 'ws', title: 'Early', content: '', createdAt: 1, updatedAt: 1 })
    await mirror.setActive(true)
    // A row that only the doc knows about (as if it came from another device earlier).
    mirror.doc.transact(() => {
      const row = new Y.Map<unknown>()
      tableMap(mirror.doc, 'notes').set('n2', row)
      for (const [k, v] of Object.entries({ id: 'n2', workspaceId: 'ws', title: 'From doc', content: '', createdAt: 2, updatedAt: 2 })) row.set(k, v)
    }, 'test-setup')
    await mirror.flush()
    const result = await mirror.reconcile()
    expect(result.pushed).toBeGreaterThanOrEqual(1)
    expect(tableMap(mirror.doc, 'notes').get('n1')!.get('title')).toBe('Early')
    expect((await db.notes.get('n2'))?.title).toBe('From doc')
  })

  it('keeps blobs out of the doc', async () => {
    const a = await openDb()
    cleanup.push(a)
    await a.db.attachments.add({ id: 'att1', workspaceId: 'ws', name: 'x.png', type: 'image/png', size: 3, blob: new Blob(['abc'], { type: 'image/png' }), createdAt: 1 })
    const row = tableMap(a.mirror.doc, 'attachments').get('att1')!.toJSON()
    expect(row).toMatchObject({ id: 'att1', type: 'image/png' })
    expect('blob' in row).toBe(false)
  })
})

describe('folder sync between two devices', () => {
  it('converges through a shared folder, including attachments', async () => {
    const a = await openDb()
    const b = await openDb()
    cleanup.push(a, b)
    const folder = memoryFolder()
    const engineA = new SyncEngine(a.db, a.mirror.doc, folder, { deviceId: 'dev-a', deviceName: 'Laptop', pollMs: 0, pushDebounceMs: 5 })
    const engineB = new SyncEngine(b.db, b.mirror.doc, folder, { deviceId: 'dev-b', deviceName: 'Desktop', pollMs: 0, pushDebounceMs: 5 })

    await a.db.tasks.add({ id: 't1', listId: 'l1', title: 'From A', sort: 0 })
    // fake-indexeddb cannot store Blobs, so the attachment table is stubbed with a real one.
    const attachment = { id: 'att1', workspaceId: 'ws', name: 'x.png', type: 'image/png', size: 3, blob: new Blob(['abc'], { type: 'image/png' }), createdAt: 1 }
    await a.db.attachments.add(attachment) // metadata reaches the doc through the mirror
    vi.spyOn(a.db.attachments, 'toArray').mockResolvedValue([attachment])
    const stored: unknown[] = []
    vi.spyOn(b.db.attachments, 'put').mockImplementation((async (row: { id: string }) => {
      stored.push(row)
      return row.id
    }) as unknown as typeof b.db.attachments.put)
    await b.db.tasks.add({ id: 't2', listId: 'l1', title: 'From B', sort: 1 })

    await engineA.syncNow()
    expect(folder.files.has('devices/dev-a.ysnap')).toBe(true)
    expect(folder.files.has('attachments/att1.png')).toBe(true)
    await engineB.syncNow()
    await b.mirror.flush()
    expect((await b.db.tasks.get('t1'))?.title).toBe('From A')
    // B's own rows survive the merge of A's snapshot.
    expect(tableMap(b.mirror.doc, 'tasks').has('t2')).toBe(true)
    const received = stored.find(r => (r as { id: string }).id === 'att1') as { blob: Blob; type: string } | undefined
    expect(received?.type).toBe('image/png')
    expect(new TextDecoder().decode(await blobToBytes(received!.blob))).toBe('abc')
    expect(engineB.getStatus().peers.map(p => p.name)).toEqual(['Laptop'])
    expect(engineA.getStatus().lastError).toBeNull()

    await engineA.syncNow()
    await a.mirror.flush()
    expect((await a.db.tasks.get('t2'))?.title).toBe('From B')

    // Nothing changed: no new snapshot is written.
    const before = folder.files.get('devices/dev-a.ysnap')!.modified
    await engineA.syncNow()
    expect(folder.files.get('devices/dev-a.ysnap')!.modified).toBe(before)

    // A later edit on B reaches A through the folder.
    await b.db.tasks.update('t1', { title: 'Edited on B' })
    await engineB.syncNow()
    await engineA.syncNow()
    await a.mirror.flush()
    expect((await a.db.tasks.get('t1'))?.title).toBe('Edited on B')
    engineA.stop()
    engineB.stop()
  })
})
