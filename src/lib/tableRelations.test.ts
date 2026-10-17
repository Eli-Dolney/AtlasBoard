import { beforeEach, describe, expect, it } from 'vitest'
import { db, type TableColumn, type TableRow } from './db'
import { buildLookup, cellText, computeRollup, linkedTitles, loadLookup, removeRowReferences, rowTitle, setLink } from './tableRelations'

const projectColumns: TableColumn[] = [
  { id: 'p-name', tableId: 'projects', name: 'Name', type: 'text', sort: 1 },
  { id: 'p-tasks', tableId: 'projects', name: 'Tasks', type: 'relation', relation: { tableId: 'tasks', multiple: true }, sort: 2 },
  { id: 'p-count', tableId: 'projects', name: 'Open', type: 'rollup', rollup: { relationColumnId: 'p-tasks', fn: 'count' }, sort: 3 },
  { id: 'p-hours', tableId: 'projects', name: 'Hours', type: 'rollup', rollup: { relationColumnId: 'p-tasks', targetColumnId: 't-hours', fn: 'sum' }, sort: 4 },
  { id: 'p-done', tableId: 'projects', name: 'Done', type: 'rollup', rollup: { relationColumnId: 'p-tasks', targetColumnId: 't-done', fn: 'checked' }, sort: 5 },
  { id: 'p-avg', tableId: 'projects', name: 'Avg', type: 'rollup', rollup: { relationColumnId: 'p-tasks', targetColumnId: 't-hours', fn: 'avg' }, sort: 6 },
]
const taskColumns: TableColumn[] = [
  { id: 't-title', tableId: 'tasks', name: 'Title', type: 'text', sort: 1 },
  { id: 't-hours', tableId: 'tasks', name: 'Hours', type: 'number', sort: 2 },
  { id: 't-done', tableId: 'tasks', name: 'Done', type: 'checkbox', sort: 3 },
]
const taskRows: TableRow[] = [
  { id: 'ta', tableId: 'tasks', sort: 1, cells: { 't-title': 'Design', 't-hours': '3', 't-done': true } },
  { id: 'tb', tableId: 'tasks', sort: 2, cells: { 't-title': 'Build', 't-hours': '5', 't-done': false } },
  { id: 'tc', tableId: 'tasks', sort: 3, cells: { 't-title': '', 't-hours': '' } },
]
const project: TableRow = { id: 'pa', tableId: 'projects', sort: 1, cells: { 'p-name': 'Website', 'p-tasks': ['ta', 'tb', 'missing'] } }

describe('relations and rollups', () => {
  const lookup = buildLookup([...projectColumns, ...taskColumns], [...taskRows, project])

  it('resolves linked rows to titles and ignores dangling ids', () => {
    expect(linkedTitles(project, projectColumns[1], lookup)).toEqual([
      { id: 'ta', title: 'Design' },
      { id: 'tb', title: 'Build' },
    ])
    expect(rowTitle(taskRows[2], taskColumns)).toBe('Untitled')
    expect(cellText(project, projectColumns[1], projectColumns, lookup)).toBe('Design; Build')
  })

  it('computes count, sum, checked, and average rollups', () => {
    expect(computeRollup(project, projectColumns[2], projectColumns, lookup)).toBe(2)
    expect(computeRollup(project, projectColumns[3], projectColumns, lookup)).toBe(8)
    expect(computeRollup(project, projectColumns[4], projectColumns, lookup)).toBe(1)
    expect(computeRollup(project, projectColumns[5], projectColumns, lookup)).toBe(4)
    expect(cellText(project, projectColumns[3], projectColumns, lookup)).toBe('8')
    const empty: TableRow = { id: 'pb', tableId: 'projects', sort: 2, cells: {} }
    expect(computeRollup(empty, projectColumns[2], projectColumns, lookup)).toBe(0)
    expect(computeRollup(empty, projectColumns[3], projectColumns, lookup)).toBeNull()
  })
})

describe('relation persistence', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map(t => t.clear()))
    await db.tableMetas.bulkAdd([
      { id: 'projects', workspaceId: 'ws', name: 'Projects', createdAt: 1 },
      { id: 'tasks', workspaceId: 'ws', name: 'Tasks', createdAt: 1 },
    ])
    await db.tableColumns.bulkAdd([...projectColumns, ...taskColumns])
    await db.tableRows.bulkAdd([...taskRows, { ...project, cells: { ...project.cells, 'p-tasks': ['ta'] } }])
  })

  it('links and unlinks rows, honouring single-value relations', async () => {
    await setLink('pa', 'p-tasks', 'tb', true, true)
    expect((await db.tableRows.get('pa'))?.cells['p-tasks']).toEqual(['ta', 'tb'])
    await setLink('pa', 'p-tasks', 'ta', false, true)
    expect((await db.tableRows.get('pa'))?.cells['p-tasks']).toEqual(['tb'])
    await setLink('pa', 'p-tasks', 'tc', true, false)
    expect((await db.tableRows.get('pa'))?.cells['p-tasks']).toEqual(['tc'])
    const lookup = await loadLookup('ws')
    expect(lookup.rowsByTable.get('tasks')).toHaveLength(3)
  })

  it('removes references when a linked row is deleted', async () => {
    await removeRowReferences('ta', 'tasks')
    expect((await db.tableRows.get('pa'))?.cells['p-tasks']).toEqual([])
  })
})
