import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { attachmentIdFromSrc, attachmentSrc, pruneOrphanAttachments, referencedAttachmentIds, saveAttachment } from './attachments'

describe('attachments', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map(t => t.clear()))
  })

  it('round-trips the src scheme', () => {
    expect(attachmentIdFromSrc(attachmentSrc('abc'))).toBe('abc')
    expect(attachmentIdFromSrc('https://example.com/x.png')).toBeNull()
  })

  it('stores images and rejects other files', async () => {
    const saved = await saveAttachment('ws', new Blob(['png'], { type: 'image/png' }), 'shot.png')
    expect((await db.attachments.get(saved.id))?.name).toBe('shot.png')
    await expect(saveAttachment('ws', new Blob(['x'], { type: 'text/plain' }))).rejects.toThrow(/images/)
  })

  it('prunes old attachments nothing refers to, keeping referenced and recent ones', async () => {
    const old = Date.now() - 3 * 24 * 60 * 60 * 1000
    const blob = new Blob(['p'], { type: 'image/png' })
    const ids = ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333']
    await db.attachments.bulkAdd(ids.map((id, i) => ({ id, workspaceId: 'ws', name: 'a', type: 'image/png', size: 1, blob, createdAt: i === 2 ? Date.now() : old })))
    await db.docs.add({ id: 'd', workspaceId: 'ws', title: 'Doc', content: `<img src="${attachmentSrc(ids[0])}">`, createdAt: 1, updatedAt: 1 })
    expect(referencedAttachmentIds([`<img src="${attachmentSrc(ids[0])}">`])).toEqual(new Set([ids[0]]))

    const removed = await pruneOrphanAttachments('ws')
    expect(removed).toEqual([ids[1]])
    expect((await db.attachments.toArray()).map(a => a.id).sort()).toEqual([ids[0], ids[2]])
  })
})
