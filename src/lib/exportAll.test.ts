import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { boardToOutline, buildMarkdownArchive } from './exportAll'

describe('markdown archive', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map(t => t.clear()))
  })

  it('turns a mind map into an outline', () => {
    const data = JSON.stringify({
      nodes: [
        { id: 'a', data: { label: 'Root' } },
        { id: 'b', data: { label: 'Child', text: '<p>note</p>' } },
        { id: 'c', data: { label: 'Loose' } },
      ],
      edges: [{ source: 'a', target: 'b' }],
    })
    expect(boardToOutline(data)).toBe('- Root\n  - Child\n- Loose')
  })

  it('bundles docs by folder, notes, tasks, boards, and tables', async () => {
    const now = Date.now()
    await db.docs.bulkAdd([
      { id: 'd1', workspaceId: 'ws', parentId: null, title: 'Parent', content: '<p>top</p>', createdAt: now, updatedAt: now },
      { id: 'd2', workspaceId: 'ws', parentId: 'd1', title: 'Child/Doc', content: '<p>inner</p>', createdAt: now, updatedAt: now },
    ])
    await db.notes.add({ id: 'n1', workspaceId: 'ws', title: 'Note', content: '<p>hi</p>', createdAt: now, updatedAt: now })
    await db.lists.add({ id: 'l1', workspaceId: 'ws', title: 'Errands', sort: 0 })
    await db.tasks.bulkAdd([
      { id: 't1', listId: 'l1', title: 'Buy milk', status: 'done', sort: 0 },
      { id: 't2', listId: 'l1', title: 'Sub', status: 'not-started', parentId: 't1', sort: 1 },
    ])
    await db.boards.add({ id: 'b1', workspaceId: 'ws', title: 'Map', data: JSON.stringify({ nodes: [{ id: 'x', data: { label: 'X' } }], edges: [] }), updatedAt: now })
    await db.tableMetas.add({ id: 'tb', workspaceId: 'ws', name: 'Books', createdAt: now })
    await db.tableColumns.add({ id: 'c1', tableId: 'tb', name: 'Title', type: 'text', sort: 1 })
    await db.tableRows.add({ id: 'r1', tableId: 'tb', sort: 1, cells: { c1: 'Dune' } })

    const { blob, summary, files } = await buildMarkdownArchive('ws')
    expect(summary).toEqual({ docs: 2, notes: 1, 'task lists': 1, 'mind maps': 1, tables: 1 })
    expect(files).toBe(8)
    const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()))
    expect(text).toContain('docs/Parent/Child Doc.md')
    expect(text).toContain('- [x] Buy milk\n  - [ ] Sub')
    expect(text).toContain('Title\r\nDune\r\n')
    expect(text).toContain('boards/Map.opml')
    expect(text).toContain('<outline text="X"/>')
  })
})
