import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { createTask, nextOccurrenceDue, setTaskStatus } from './planner'
import { setTaskCompleted } from './life'
import {
  activeWorkspaceTasks,
  addChecklistItem,
  archiveDoneTasks,
  archiveTask,
  checklistProgress,
  deleteLabel,
  dropTask,
  dueBadge,
  ensureDefaultLabels,
  sortBetween,
  toggleTaskLabel,
  updateChecklistItem,
} from './tasks'

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime()

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.workspaces.add({ id: 'ws', name: 'Test', lastModified: 1 })
  await db.lists.add({ id: 'l1', workspaceId: 'ws', title: 'Chores', sort: 0 })
})

describe('recurring tasks', () => {
  it('schedules the next occurrence after the old due date and never before tomorrow', () => {
    expect(nextOccurrenceDue(at(2026, 3, 2), 'daily', at(2026, 3, 2, 9))).toBe(at(2026, 3, 3))
    // Overdue daily task finished on Thursday the 5th: next is Friday, not the missed days.
    expect(nextOccurrenceDue(at(2026, 3, 2), 'daily', at(2026, 3, 5, 18))).toBe(at(2026, 3, 6))
    expect(nextOccurrenceDue(at(2026, 3, 2), 'weekly', at(2026, 3, 2, 9))).toBe(at(2026, 3, 9))
    // Month ends clamp but the original day comes back.
    expect(nextOccurrenceDue(at(2026, 1, 31), 'monthly', at(2026, 1, 31))).toBe(at(2026, 2, 28))
    expect(nextOccurrenceDue(at(2026, 1, 31), 'monthly', at(2026, 2, 28))).toBe(at(2026, 3, 31))
    // No due date: count from when it was finished.
    expect(nextOccurrenceDue(undefined, 'weekly', at(2026, 3, 2, 9))).toBe(at(2026, 3, 9, 9))
    expect(nextOccurrenceDue(at(2026, 3, 2), 'none')).toBeNull()
  })

  it('creates the next copy when a recurring task is completed, once', async () => {
    await db.taskStages.bulkAdd([
      { id: 's-todo', listId: 'l1', title: 'Queue', status: 'not-started', sort: 0 },
      { id: 's-done', listId: 'l1', title: 'Finished', status: 'done', sort: 1 },
    ])
    const id = await createTask('ws', 'Water plants', {
      listId: 'l1',
      recurrence: 'weekly',
      dueAt: at(2026, 3, 2),
      scheduledStartAt: at(2026, 3, 2, 8),
      scheduledEndAt: at(2026, 3, 2, 9),
      checklist: [{ id: 'c1', text: 'Fern', done: true }],
      tags: ['home'],
    })
    await setTaskCompleted(id, 'ws', true)
    const original = (await db.tasks.get(id))!
    expect(original.status).toBe('done')
    expect(original.nextOccurrenceId).toBeTruthy()
    const next = (await db.tasks.get(original.nextOccurrenceId!))!
    expect(next.title).toBe('Water plants')
    expect(next.status).toBe('not-started')
    expect(next.stageId).toBe('s-todo')
    expect(next.recurrenceSourceId).toBe(id)
    expect(next.tags).toEqual(['home'])
    expect(next.checklist).toEqual([{ id: 'c1', text: 'Fern', done: false }])
    expect(next.scheduledStartAt! - next.dueAt!).toBe(8 * 60 * 60 * 1000)
    expect(next.dueAt).toBeGreaterThan(original.dueAt!)

    // Un-completing and completing again does not spawn another copy.
    await setTaskStatus(id, 'in-progress')
    await setTaskStatus(id, 'done')
    expect(await db.tasks.count()).toBe(2)
  })

  it('does nothing for one-off tasks', async () => {
    const id = await createTask('ws', 'Once', { listId: 'l1', dueAt: at(2026, 3, 2) })
    await setTaskCompleted(id, 'ws', true)
    expect(await db.tasks.count()).toBe(1)
  })
})

describe('due badges', () => {
  it('names overdue, today, upcoming, and finished tasks', () => {
    const base = { id: 't', listId: 'l1', title: 'T', sort: 0 }
    expect(dueBadge({ ...base, dueAt: at(2026, 3, 1) }, '2026-03-02')?.tone).toBe('overdue')
    expect(dueBadge({ ...base, dueAt: at(2026, 3, 2) }, '2026-03-02')).toEqual({ text: 'Due today', tone: 'today' })
    expect(dueBadge({ ...base, dueAt: at(2026, 3, 9) }, '2026-03-02')?.tone).toBe('later')
    expect(dueBadge({ ...base, dueAt: at(2026, 3, 1), status: 'done' }, '2026-03-02')?.tone).toBe('done')
    expect(dueBadge(base)).toBeNull()
  })
})

describe('archive', () => {
  it('hides archived tasks from active lists and archives finished ones in bulk', async () => {
    const a = await createTask('ws', 'A', { listId: 'l1', status: 'done' })
    const b = await createTask('ws', 'B', { listId: 'l1' })
    const c = await createTask('ws', 'C', { listId: 'l1', status: 'done' })
    await archiveTask(c)
    expect((await activeWorkspaceTasks('ws')).map(t => t.id).sort()).toEqual([a, b].sort())
    expect(await archiveDoneTasks('l1')).toBe(1)
    expect((await activeWorkspaceTasks('ws')).map(t => t.id)).toEqual([b])
    await archiveTask(c, false)
    expect((await db.tasks.get(c))?.archived).toBe(false)
  })
})

describe('labels and checklists', () => {
  it('seeds default labels once and toggles them on tasks', async () => {
    await ensureDefaultLabels('ws')
    await ensureDefaultLabels('ws')
    const labels = await db.taskLabels.where('workspaceId').equals('ws').sortBy('sort')
    expect(labels).toHaveLength(6)
    const id = await createTask('ws', 'Tagged', { listId: 'l1' })
    await toggleTaskLabel(id, labels[0].id)
    await toggleTaskLabel(id, labels[1].id)
    expect((await db.tasks.get(id))?.labelIds).toEqual([labels[0].id, labels[1].id])
    await toggleTaskLabel(id, labels[0].id)
    expect((await db.tasks.get(id))?.labelIds).toEqual([labels[1].id])
    await deleteLabel(labels[1].id)
    expect((await db.tasks.get(id))?.labelIds).toEqual([])
    expect(await db.taskLabels.count()).toBe(5)
  })

  it('tracks checklist progress', async () => {
    const id = await createTask('ws', 'Pack', { listId: 'l1' })
    const first = (await addChecklistItem(id, 'Socks'))!
    await addChecklistItem(id, 'Charger')
    await updateChecklistItem(id, first, { done: true })
    expect(checklistProgress((await db.tasks.get(id))!)).toEqual({ done: 1, total: 2 })
  })
})

describe('card drops', () => {
  it('finds room between neighbours and renumbers when there is none', async () => {
    expect(sortBetween(undefined, undefined)).toBeGreaterThan(0)
    expect(sortBetween(10, undefined)).toBe(11)
    expect(sortBetween(undefined, 10)).toBe(9)
    expect(sortBetween(10, 20)).toBe(15)
    expect(sortBetween(10, 10)).toBeNull()
  })

  it('moves a card to another column and between two cards', async () => {
    await db.taskStages.bulkAdd([
      { id: 's-todo', listId: 'l1', title: 'Queue', status: 'not-started', sort: 0 },
      { id: 's-doing', listId: 'l1', title: 'Doing', status: 'in-progress', sort: 1 },
    ])
    const a = await createTask('ws', 'A', { listId: 'l1', sort: 1, stageId: 's-doing', status: 'in-progress' })
    const b = await createTask('ws', 'B', { listId: 'l1', sort: 2, stageId: 's-doing', status: 'in-progress' })
    const x = await createTask('ws', 'X', { listId: 'l1', sort: 3, stageId: 's-todo' })
    const doing = [await db.tasks.get(a), await db.tasks.get(b)].map(t => t!)
    await dropTask(x, { columnTasks: doing, index: 1, stage: { id: 's-doing', status: 'in-progress' }, workspaceId: 'ws' })
    const moved = (await db.tasks.get(x))!
    expect(moved.status).toBe('in-progress')
    expect(moved.stageId).toBe('s-doing')
    expect(moved.sort).toBe(1.5)
    // Equal neighbours force a renumber, after which the card still lands between them.
    await db.tasks.update(a, { sort: 5 })
    await db.tasks.update(b, { sort: 5 })
    await dropTask(x, { columnTasks: [(await db.tasks.get(a))!, (await db.tasks.get(b))!], index: 1, stage: { id: 's-doing', status: 'in-progress' }, workspaceId: 'ws' })
    const [sa, sb, sx] = await Promise.all([a, b, x].map(async id => (await db.tasks.get(id))!.sort))
    expect(sa).toBeLessThan(sx)
    expect(sx).toBeLessThan(sb)
  })
})
