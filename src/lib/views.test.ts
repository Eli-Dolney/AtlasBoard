import { beforeEach, describe, expect, it } from 'vitest'
import { db, type Task } from './db'
import { applyFilters, applySort, applyView, dateBucket, dateForBucket, groupItems, isSameConfig, resolveDateValue, saveView, updateView, deleteView, type FieldDef } from './views'
import { taskFields } from './taskFields'

const today = '2026-03-04' // a Wednesday
const day = (s: string) => new Date(`${s}T00:00:00`).getTime()
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, listId: 'l1', title: id, sort: 0, ...extra })

const fields = () =>
  taskFields({
    lists: [{ id: 'l1', workspaceId: 'ws', title: 'Home', sort: 0 }],
    areas: [],
    labels: [
      { id: 'lab-a', workspaceId: 'ws', name: 'Urgent', color: '#f00', sort: 0 },
      { id: 'lab-b', workspaceId: 'ws', name: 'Later', color: '#00f', sort: 1 },
    ],
    tasks: [],
  })

describe('view engine', () => {
  it('resolves relative dates and buckets', () => {
    expect(resolveDateValue('today', today)).toBe('2026-03-04')
    expect(resolveDateValue('tomorrow', today)).toBe('2026-03-05')
    expect(resolveDateValue('weekEnd', today)).toBe('2026-03-08')
    expect(resolveDateValue('nextWeekEnd', today)).toBe('2026-03-15')
    expect(resolveDateValue('2026-04-01', today)).toBe('2026-04-01')
    expect(resolveDateValue('nonsense', today)).toBeNull()
    expect(dateBucket(day('2026-03-01'), today)).toBe('overdue')
    expect(dateBucket(day('2026-03-04'), today)).toBe('today')
    expect(dateBucket(day('2026-03-05'), today)).toBe('tomorrow')
    expect(dateBucket(day('2026-03-08'), today)).toBe('week')
    expect(dateBucket(day('2026-03-09'), today)).toBe('later')
    expect(dateBucket(null, today)).toBe('')
    expect(dateBucket('2026-03-04', today)).toBe('today')
    expect(dateForBucket('week', today)).toBe('2026-03-08')
    expect(dateForBucket('', today)).toBeNull()
    expect(dateForBucket('overdue', today)).toBeUndefined()
  })

  it('filters by select, multi-select, date, text, and number fields', () => {
    const items = [
      task('a', { priority: 'high', labelIds: ['lab-a'], dueAt: day('2026-03-01'), estimateMinutes: 30 }),
      task('b', { priority: 'low', labelIds: [], dueAt: day('2026-03-04') }),
      task('c', { title: 'Call mum', dueAt: day('2026-03-20'), estimateMinutes: 90 }),
    ]
    const f = fields()
    const ids = (rules: Parameters<typeof applyFilters>[1]) => applyFilters(items, rules, f, today).map(t => t.id)
    expect(ids([{ id: '1', field: 'priority', op: 'is', value: 'high' }])).toEqual(['a'])
    expect(ids([{ id: '1', field: 'priority', op: 'isNot', value: 'high' }])).toEqual(['b', 'c'])
    expect(ids([{ id: '1', field: 'labels', op: 'is', value: 'lab-a' }])).toEqual(['a'])
    expect(ids([{ id: '1', field: 'labels', op: 'isEmpty' }])).toEqual(['b', 'c'])
    expect(ids([{ id: '1', field: 'due', op: 'before', value: 'today' }])).toEqual(['a'])
    expect(ids([{ id: '1', field: 'due', op: 'on', value: 'today' }])).toEqual(['b'])
    expect(ids([{ id: '1', field: 'due', op: 'after', value: 'weekEnd' }])).toEqual(['c'])
    expect(ids([{ id: '1', field: 'title', op: 'contains', value: 'MUM' }])).toEqual(['c'])
    expect(ids([{ id: '1', field: 'estimate', op: 'gt', value: '45' }])).toEqual(['c'])
    // Rules without a value are ignored rather than hiding everything.
    expect(ids([{ id: '1', field: 'priority', op: 'is', value: '' }])).toEqual(['a', 'b', 'c'])
    // Several rules combine with AND.
    expect(ids([{ id: '1', field: 'due', op: 'isNotEmpty' }, { id: '2', field: 'estimate', op: 'isNotEmpty' }])).toEqual(['a', 'c'])
  })

  it('sorts by option order, dates, and numbers with empties last', () => {
    const items = [task('a', { priority: 'low', dueAt: day('2026-03-10') }), task('b', { priority: 'high' }), task('c', { priority: 'medium', dueAt: day('2026-03-01') })]
    const f = fields()
    expect(applySort(items, [{ field: 'priority', direction: 'asc' }], f).map(t => t.id)).toEqual(['a', 'c', 'b'])
    expect(applySort(items, [{ field: 'priority', direction: 'desc' }], f).map(t => t.id)).toEqual(['b', 'c', 'a'])
    expect(applySort(items, [{ field: 'due', direction: 'asc' }], f).map(t => t.id)).toEqual(['c', 'a', 'b'])
    expect(applySort(items, [{ field: 'due', direction: 'desc' }], f).map(t => t.id)).toEqual(['a', 'c', 'b'])
  })

  it('groups with every option present and multi-select items under each label', () => {
    const items = [task('a', { labelIds: ['lab-a', 'lab-b'] }), task('b', { labelIds: [] }), task('c', { dueAt: day('2026-03-05') })]
    const f = fields()
    const byLabel = groupItems(items, f.find(x => x.id === 'labels')!, today)
    expect(byLabel.map(g => [g.label, g.items.map(t => t.id)])).toEqual([
      ['Urgent', ['a']],
      ['Later', ['a']],
      ['No labels', ['b', 'c']],
    ])
    const byDue = groupItems(items, f.find(x => x.id === 'due')!, today)
    expect(byDue.find(g => g.key === 'tomorrow')?.items.map(t => t.id)).toEqual(['c'])
    expect(byDue.find(g => g.key === '')?.items.map(t => t.id)).toEqual(['a', 'b'])
    expect(byDue.map(g => g.key)).toEqual(['overdue', 'today', 'tomorrow', 'week', 'later', ''])
  })

  it('applies filters then sort together and compares configs loosely', () => {
    const items = [task('a', { priority: 'low' }), task('b', { priority: 'high' }), task('c', { priority: 'high', title: 'zzz' })]
    const out = applyView(items, { filters: [{ id: '1', field: 'priority', op: 'is', value: 'high' }], sort: [{ field: 'title', direction: 'desc' }] }, fields(), today)
    expect(out.map(t => t.id)).toEqual(['c', 'b'])
    expect(isSameConfig({ filters: [], sort: [], groupBy: '' }, { filters: [], sort: [] })).toBe(true)
    expect(isSameConfig({ filters: [], sort: [], groupBy: 'due' }, { filters: [], sort: [] })).toBe(false)
  })

  it('works over generic items such as table rows', () => {
    type Row = { cells: Record<string, unknown> }
    const f: FieldDef<Row>[] = [
      { id: 'c1', label: 'Done', type: 'checkbox', get: r => r.cells.c1 },
      { id: 'c2', label: 'Qty', type: 'number', get: r => r.cells.c2 },
    ]
    const rows: Row[] = [{ cells: { c1: true, c2: '3' } }, { cells: { c1: false, c2: '10' } }, { cells: { c2: '' } }]
    expect(applyFilters(rows, [{ id: '1', field: 'c1', op: 'checked' }], f)).toHaveLength(1)
    expect(applySort(rows, [{ field: 'c2', direction: 'desc' }], f).map(r => r.cells.c2)).toEqual(['10', '3', ''])
    expect(groupItems(rows, f[0]).map(g => [g.label, g.items.length])).toEqual([
      ['Checked', 1],
      ['Not checked', 2],
    ])
  })
})

describe('saved views', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map(t => t.clear()))
  })

  it('stores, updates, and deletes named views per scope', async () => {
    const id = await saveView('ws', 'tasks', 'Urgent', { filters: [{ id: '1', field: 'priority', op: 'is', value: 'high' }], sort: [], groupBy: '' })
    await saveView('ws', 'table:t1', 'Open', { filters: [], sort: [] })
    const stored = (await db.views.get(id))!
    expect(stored.config.groupBy).toBeUndefined()
    expect(await db.views.where('scope').equals('tasks').count()).toBe(1)
    await updateView(id, { name: 'Hot', config: { filters: [], sort: [{ field: 'due', direction: 'asc' }], groupBy: 'labels' } })
    expect((await db.views.get(id))?.name).toBe('Hot')
    expect((await db.views.get(id))?.config.groupBy).toBe('labels')
    await deleteView(id)
    expect(await db.views.count()).toBe(1)
  })
})
