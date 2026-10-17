import { db, type ChecklistItem, type Task, type TaskLabel, type TaskStage } from './db'
import { localDate, setTaskStatus, workspaceTasks } from './planner'
import { setTaskCompleted } from './life'

// ---------- Due dates ----------
export function dueBadge(task: Task, today = localDate()) {
  if (!task.dueAt) return null
  const due = localDate(new Date(task.dueAt))
  const date = new Date(task.dueAt).toLocaleDateString()
  if (task.status === 'done') return { text: due === today ? 'Done today' : `Done · ${date}`, tone: 'done' as const }
  if (due < today) return { text: `Overdue · ${date}`, tone: 'overdue' as const }
  if (due === today) return { text: 'Due today', tone: 'today' as const }
  return { text: `Due ${date}`, tone: 'later' as const }
}

// ---------- Archive ----------
export const isActiveTask = (task: Task) => !task.archived

export async function activeWorkspaceTasks(workspaceId: string) {
  return (await workspaceTasks(workspaceId)).filter(isActiveTask)
}

export async function archiveTask(taskId: string, archived = true) {
  await db.tasks.update(taskId, archived ? { archived: true, archivedAt: Date.now() } : { archived: false, archivedAt: undefined })
}

export async function archiveDoneTasks(listId: string) {
  const done = await db.tasks.where('listId').equals(listId).filter(t => t.status === 'done' && !t.archived).toArray()
  const at = Date.now()
  await db.transaction('rw', db.tasks, async () => {
    for (const task of done) await db.tasks.update(task.id, { archived: true, archivedAt: at })
  })
  return done.length
}

// ---------- Labels ----------
export const LABEL_COLORS = [
  { id: 'green', value: '#4bce97' },
  { id: 'yellow', value: '#f5cd47' },
  { id: 'orange', value: '#fea362' },
  { id: 'red', value: '#f87168' },
  { id: 'purple', value: '#9f8fef' },
  { id: 'blue', value: '#579dff' },
  { id: 'teal', value: '#60c6d2' },
  { id: 'pink', value: '#e774bb' },
  { id: 'gray', value: '#8590a2' },
]

export async function ensureDefaultLabels(workspaceId: string) {
  if (await db.taskLabels.where('workspaceId').equals(workspaceId).count()) return
  await db.taskLabels.bulkAdd(
    LABEL_COLORS.slice(0, 6).map((color, sort) => ({ id: `label-${workspaceId}-${color.id}`, workspaceId, name: '', color: color.value, sort }))
  )
}

export async function createLabel(workspaceId: string, name: string, color: string) {
  const sort = (await db.taskLabels.where('workspaceId').equals(workspaceId).count()) + 1
  const label: TaskLabel = { id: crypto.randomUUID(), workspaceId, name: name.trim(), color, sort }
  await db.taskLabels.add(label)
  return label.id
}

export async function deleteLabel(labelId: string) {
  await db.transaction('rw', [db.taskLabels, db.tasks], async () => {
    await db.tasks
      .filter(t => !!t.labelIds?.includes(labelId))
      .modify(t => {
        t.labelIds = t.labelIds?.filter(id => id !== labelId)
      })
    await db.taskLabels.delete(labelId)
  })
}

export async function toggleTaskLabel(taskId: string, labelId: string) {
  const task = await db.tasks.get(taskId)
  if (!task) return
  const current = task.labelIds ?? []
  const labelIds = current.includes(labelId) ? current.filter(id => id !== labelId) : [...current, labelId]
  await db.tasks.update(taskId, { labelIds })
}

// ---------- Checklist ----------
export async function addChecklistItem(taskId: string, text: string) {
  if (!text.trim()) return
  const task = await db.tasks.get(taskId)
  if (!task) return
  const item: ChecklistItem = { id: crypto.randomUUID(), text: text.trim(), done: false }
  await db.tasks.update(taskId, { checklist: [...(task.checklist ?? []), item] })
  return item.id
}

export async function updateChecklistItem(taskId: string, itemId: string, changes: Partial<Omit<ChecklistItem, 'id'>>) {
  const task = await db.tasks.get(taskId)
  if (!task) return
  await db.tasks.update(taskId, { checklist: (task.checklist ?? []).map(item => (item.id === itemId ? { ...item, ...changes } : item)) })
}

export async function removeChecklistItem(taskId: string, itemId: string) {
  const task = await db.tasks.get(taskId)
  if (!task) return
  await db.tasks.update(taskId, { checklist: (task.checklist ?? []).filter(item => item.id !== itemId) })
}

export const checklistProgress = (task: Task) => {
  const items = task.checklist ?? []
  return { done: items.filter(i => i.done).length, total: items.length }
}

// ---------- Drag and drop ----------
// A sort value strictly between two neighbours, or null when there is no room.
export function sortBetween(prev?: number, next?: number): number | null {
  if (prev === undefined && next === undefined) return Date.now()
  if (prev === undefined) return next! - 1
  if (next === undefined) return prev + 1
  if (next - prev < 1e-6) return null
  return prev + (next - prev) / 2
}

// Spreads sort values out again. Ties keep the order the column displays.
async function renumberList(listId: string, displayedOrder: string[]) {
  const rank = new Map(displayedOrder.map((id, index) => [id, index]))
  const tasks = (await db.tasks.where('listId').equals(listId).toArray()).sort(
    (a, b) => a.sort - b.sort || (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)
  )
  await db.transaction('rw', db.tasks, async () => {
    for (let i = 0; i < tasks.length; i++) await db.tasks.update(tasks[i].id, { sort: (i + 1) * 1000 })
  })
}

export type DropTarget = {
  // Tasks currently shown in the target column, top to bottom, without the dragged one.
  columnTasks: Task[]
  index: number
  stage?: Pick<TaskStage, 'id' | 'status'> | null
  workspaceId: string
}

// Persists a card drop: new stage/status when the column changed, then a sort
// value between its new neighbours (renumbering the list if they are too close).
export async function dropTask(taskId: string, target: DropTarget) {
  const task = await db.tasks.get(taskId)
  if (!task) return
  if (target.stage && (target.stage.id !== task.stageId || target.stage.status !== (task.status ?? 'not-started'))) {
    if (target.stage.status === 'done') {
      await setTaskStatus(taskId, 'done', target.stage.id)
      await setTaskCompleted(taskId, target.workspaceId, true)
    } else await setTaskStatus(taskId, target.stage.status, target.stage.id)
  }
  const neighbours = target.columnTasks.filter(t => t.id !== taskId)
  const place = async () => {
    const prev = neighbours[target.index - 1]
    const next = neighbours[target.index]
    const prevSort = prev ? (await db.tasks.get(prev.id))?.sort : undefined
    const nextSort = next ? (await db.tasks.get(next.id))?.sort : undefined
    return sortBetween(prevSort, nextSort)
  }
  let sort = await place()
  if (sort === null) {
    await renumberList(task.listId, neighbours.map(t => t.id))
    sort = await place()
  }
  if (sort !== null) await db.tasks.update(taskId, { sort })
}
