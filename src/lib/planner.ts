import { db, type Task, type JournalEntry } from './db'

export const taskStatuses = [
  { status: 'not-started' as const, title: 'To do' },
  { status: 'in-progress' as const, title: 'In progress' },
  { status: 'blocked' as const, title: 'Blocked' },
  { status: 'done' as const, title: 'Done' },
]
export const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
export function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00`)
  value.setDate(value.getDate() + days)
  return localDate(value)
}
export const splitTags = (value: string) => [
  ...new Set(
    value
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)
  ),
]
export async function workspaceTasks(workspaceId: string) {
  const lists = await db.lists.where('workspaceId').equals(workspaceId).primaryKeys()
  return db.tasks.where('listId').anyOf(lists).sortBy('sort')
}
export async function ensurePlanner(workspaceId: string) {
  await db.transaction('rw', [db.journals, db.journalTemplates], async () => {
    if (!(await db.journals.where('workspaceId').equals(workspaceId).count())) {
      await db.journals.add({
        id: `journal-${workspaceId}`,
        workspaceId,
        title: 'Daily journal',
        createdAt: Date.now(),
      })
      await db.journalTemplates.put({
        id: `nightly-${workspaceId}`,
        workspaceId,
        title: 'Nightly Review',
        content:
          '<h2>Nightly dump</h2><p></p><h2>Today’s reflection</h2><p></p><h2>Loose ends</h2><p></p><h2>Tomorrow’s Top 3</h2><p>Choose your priorities in the planning panel.</p>',
        updatedAt: Date.now(),
      })
    }
    for (const [key, title] of [
      ['dream', 'Dream journal'],
      ['random', 'Random & whatever'],
    ]) {
      const id = `${key}-${workspaceId}`
      if (!(await db.journals.get(id)))
        await db.journals.add({ id, workspaceId, title, createdAt: Date.now() })
    }
  })
}
export async function createTask(
  workspaceId: string,
  title: string,
  options: Partial<Omit<Task, 'id' | 'title'>> = {}
) {
  if (!title.trim()) throw new Error('Give your task a title.')
  let listId = options.listId
  if (listId) {
    const list = await db.lists.get(listId)
    if (!list || list.workspaceId !== workspaceId)
      throw new Error('This list is in another workspace.')
  } else {
    const id = `inbox-${workspaceId}`
    await db.lists.put((await db.lists.get(id)) ?? { id, workspaceId, title: 'Inbox', sort: -1 })
    listId = id
  }
  const task: Task = {
    ...options,
    id: crypto.randomUUID(),
    listId,
    title: title.trim(),
    status: options.status ?? 'not-started',
    sort: options.sort ?? Date.now(),
  }
  await db.tasks.add(task)
  return task.id
}
export async function saveDailyPlan(workspaceId: string, date: string, taskIds: string[]) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || localDate(new Date(`${date}T12:00:00`)) !== date)
    throw new Error('Choose a valid date.')
  if (taskIds.length > 3 || new Set(taskIds).size !== taskIds.length)
    throw new Error('Choose up to three different tasks.')
  await db.transaction('rw', [db.dailyPlans, db.tasks, db.lists], async () => {
    const available = new Set((await workspaceTasks(workspaceId)).map(t => t.id))
    if (taskIds.some(id => !available.has(id)))
      throw new Error('A selected task is no longer available in this workspace.')
    await db.dailyPlans.put({
      id: `${workspaceId}:${date}`,
      workspaceId,
      date,
      taskIds,
      updatedAt: Date.now(),
    })
  })
}
export async function setTaskStatus(
  taskId: string,
  status: NonNullable<Task['status']>,
  stageId?: string
) {
  const task = await db.tasks.get(taskId)
  if (!task) return
  const stages = await db.taskStages.where('listId').equals(task.listId).sortBy('sort')
  const stage =
    stages.find(s => s.id === stageId && s.status === status) ??
    stages.find(s => s.id === task.stageId && s.status === status) ??
    stages.find(s => s.status === status)
  const completedAt = status === 'done' ? (task.status === 'done' ? task.completedAt ?? Date.now() : Date.now()) : undefined
  await db.tasks.update(taskId, { status, stageId: stage?.id, completedAt })
  if (status === 'done' && task.status !== 'done') await rollOverRecurringTask(taskId)
}

const MS_PER_DAY = 24 * 60 * 60 * 1000
const startOfDay = (at: number) => {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
const addPeriods = (base: Date, recurrence: NonNullable<Task['recurrence']>, n: number) => {
  const next = new Date(base)
  if (recurrence === 'daily') next.setDate(base.getDate() + n)
  if (recurrence === 'weekly') next.setDate(base.getDate() + 7 * n)
  if (recurrence === 'monthly') {
    // Keep the original day of month, clamped to shorter months (Jan 31 → Feb 28 → Mar 31).
    next.setDate(1)
    next.setMonth(base.getMonth() + n)
    const daysInMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
    next.setDate(Math.min(base.getDate(), daysInMonth))
  }
  return next.getTime()
}

// The next due date after finishing a recurring task: at least one period on
// from the old due date, and never earlier than tomorrow (finishing an overdue
// daily task on Thursday schedules Friday, not the missed days).
export function nextOccurrenceDue(
  dueAt: number | null | undefined,
  recurrence: NonNullable<Task['recurrence']>,
  completedAt = Date.now()
) {
  if (recurrence === 'none') return null
  const base = new Date(dueAt ?? completedAt)
  const tomorrow = startOfDay(completedAt) + MS_PER_DAY
  for (let n = 1; n < 1000; n += 1) {
    const candidate = addPeriods(base, recurrence, n)
    if (candidate >= tomorrow) return candidate
  }
  return addPeriods(base, recurrence, 1)
}

// Trello-style roll-over: the finished task stays done, and a fresh copy with
// the next due date appears in the same list. Safe to call twice.
export async function rollOverRecurringTask(taskId: string, completedAt = Date.now()) {
  return db.transaction('rw', [db.tasks, db.taskStages], async () => {
    const task = await db.tasks.get(taskId)
    if (!task || !task.recurrence || task.recurrence === 'none') return null
    if (task.nextOccurrenceId && (await db.tasks.get(task.nextOccurrenceId))) return task.nextOccurrenceId
    const dueAt = nextOccurrenceDue(task.dueAt, task.recurrence, completedAt)
    if (dueAt === null) return null
    const shift = task.dueAt ? dueAt - task.dueAt : null
    const stages = await db.taskStages.where('listId').equals(task.listId).sortBy('sort')
    const next: Task = {
      ...task,
      id: crypto.randomUUID(),
      status: 'not-started',
      stageId: stages.find(s => s.status === 'not-started')?.id,
      dueAt,
      scheduledStartAt: shift !== null && task.scheduledStartAt ? task.scheduledStartAt + shift : null,
      scheduledEndAt: shift !== null && task.scheduledEndAt ? task.scheduledEndAt + shift : null,
      checklist: task.checklist?.map(item => ({ ...item, done: false })),
      nextOccurrenceId: undefined,
      recurrenceSourceId: task.id,
      archived: false,
      archivedAt: undefined,
      completedAt: undefined,
      nodeId: null,
      nodeBoardId: null,
      sort: task.sort + 0.001,
    }
    await db.tasks.add(next)
    await db.tasks.update(task.id, { nextOccurrenceId: next.id })
    return next.id
  })
}
export async function moveTask(taskId: string, listId: string) {
  const task = await db.tasks.get(taskId),
    target = await db.lists.get(listId)
  const source = task && (await db.lists.get(task.listId))
  if (!task || !target || target.workspaceId !== source?.workspaceId)
    throw new Error('Choose a list in this workspace.')
  await db.tasks.update(taskId, { listId, stageId: undefined, parentId: null, sort: Date.now() })
  await db.tasks.filter(t => t.parentId === taskId).modify({ parentId: null })
  await setTaskStatus(taskId, task.status ?? 'not-started')
}
export async function convertIdea(id: string, kind: 'task' | 'project') {
  return db.transaction('rw', [db.ideas, db.tasks, db.lists, db.projects], async () => {
    const idea = await db.ideas.get(id)
    if (!idea) throw new Error('Idea not found.')
    if (kind === 'task') {
      if (idea.linkedTaskId && (await db.tasks.get(idea.linkedTaskId))) return idea.linkedTaskId
      const taskId = await createTask(idea.workspaceId, idea.title, {
        description: idea.content,
        areaId: idea.areaId,
        tags: idea.tags,
        url: idea.url,
      })
      await db.ideas.update(id, { linkedTaskId: taskId, updatedAt: Date.now() })
      return taskId
    }
    if (idea.linkedProjectId && (await db.projects.get(idea.linkedProjectId)))
      return idea.linkedProjectId
    const projectId = crypto.randomUUID()
    await db.projects.add({
      id: projectId,
      workspaceId: idea.workspaceId,
      title: idea.title,
      description: [idea.content, idea.url].filter(Boolean).join('\n\n'),
      areaId: idea.areaId,
      tags: idea.tags,
      status: 'idea',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
    await db.ideas.update(id, { linkedProjectId: projectId, updatedAt: Date.now() })
    return projectId
  })
}
export async function createJournalEntry(
  workspaceId: string,
  journalId: string,
  date: string,
  templateId?: string
) {
  const template = templateId ? await db.journalTemplates.get(templateId) : undefined
  const journal = await db.journals.get(journalId)
  if (journal?.workspaceId !== workspaceId || (template && template.workspaceId !== workspaceId))
    throw new Error('Journal is not in this workspace.')
  const entry: JournalEntry = {
    id: crypto.randomUUID(),
    workspaceId,
    journalId,
    date,
    title: template?.title ?? 'Untitled entry',
    content: template?.content ?? '<p></p>',
    tags: [],
    templateId,
    linkedTaskIds: [],
    linkedIdeaIds: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  await db.journalEntries.add(entry)
  return entry.id
}
export async function captureFromJournal(entryId: string, title: string, kind: 'task' | 'idea') {
  if (!title.trim()) throw new Error('Write a thought to capture.')
  return db.transaction('rw', [db.journalEntries, db.tasks, db.lists, db.ideas], async () => {
    const entry = await db.journalEntries.get(entryId)
    if (!entry) throw new Error('Entry not found.')
    if (kind === 'task') {
      const id = await createTask(entry.workspaceId, title, {
        areaId: entry.areaId,
        tags: entry.tags,
      })
      await db.journalEntries.update(entry.id, { linkedTaskIds: [...entry.linkedTaskIds, id] })
      return id
    }
    const id = crypto.randomUUID()
    await db.ideas.add({
      id,
      workspaceId: entry.workspaceId,
      title: title.trim(),
      content: '',
      areaId: entry.areaId,
      tags: entry.tags,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
    await db.journalEntries.update(entry.id, { linkedIdeaIds: [...entry.linkedIdeaIds, id] })
    return id
  })
}
// Explicit transactions keep links and content consistent, including backup restores.
export async function deleteLinkedItem(
  kind: 'task' | 'board' | 'note' | 'idea' | 'project',
  id: string
) {
  await db.transaction('rw', db.tables, async () => {
    if (kind === 'task') {
      await db.dailyPlans.toCollection().modify(p => {
        p.taskIds = p.taskIds.filter(t => t !== id)
      })
      await db.journalEntries.toCollection().modify(e => {
        e.linkedTaskIds = e.linkedTaskIds.filter(t => t !== id)
      })
      await db.notes.toCollection().modify(n => {
        if (n.linkedTaskIds) n.linkedTaskIds = n.linkedTaskIds.filter(t => t !== id)
      })
      await db.tasks.toCollection().modify(t => {
        if (t.parentId === id) t.parentId = null
        if (t.dependencyIds) t.dependencyIds = t.dependencyIds.filter(d => d !== id)
      })
      await db.ideas.filter(i => i.linkedTaskId === id).modify({ linkedTaskId: undefined })
      await db.calendarEvents.filter(e => e.linkedTaskId === id).modify({ linkedTaskId: undefined })
    }
    if (kind === 'board') {
      await db.tasks.where('nodeBoardId').equals(id).modify({ nodeId: null, nodeBoardId: null })
      await db.notes.toCollection().modify(n => {
        if (n.linkedBoardIds) n.linkedBoardIds = n.linkedBoardIds.filter(b => b !== id)
      })
    }
    if (kind === 'note')
      await db.calendarEvents.filter(e => e.linkedNoteId === id).modify({ linkedNoteId: undefined })
    if (kind === 'idea')
      await db.journalEntries.toCollection().modify(e => {
        e.linkedIdeaIds = e.linkedIdeaIds.filter(i => i !== id)
      })
    if (kind === 'project') {
      for (const name of ['lists', 'notes', 'boards'])
        await db.table(name).where('projectId').equals(id).modify({ projectId: undefined })
      await db.ideas.filter(i => i.linkedProjectId === id).modify({ linkedProjectId: undefined })
    }
    if (kind === 'task' || kind === 'note')
      await db.boards.toCollection().modify(b => {
        try {
          const data = JSON.parse(b.data)
          const key = kind === 'task' ? 'linkedTaskId' : 'linkedNoteId'
          for (const node of data.nodes ?? []) if (node.data?.[key] === id) delete node.data[key]
          b.data = JSON.stringify(data)
        } catch {
          /* Keep legacy unstructured boards untouched. */
        }
      })
    const table = {
      task: db.tasks,
      board: db.boards,
      note: db.notes,
      idea: db.ideas,
      project: db.projects,
    }[kind]
    await table.delete(id)
  })
}
