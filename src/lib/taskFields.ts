import { db, type Area, type Task, type TaskLabel, type TaskList } from './db'
import { moveTask, setTaskStatus, taskStatuses } from './planner'
import { toggleTaskLabel } from './tasks'
import type { FieldDef } from './views'

export const PRIORITY_OPTIONS = [
  { id: 'low', label: 'Low', color: '#4bce97' },
  { id: 'medium', label: 'Medium', color: '#f5cd47' },
  { id: 'high', label: 'High', color: '#f87168' },
]

type Context = { lists: TaskList[]; areas: Area[]; labels: TaskLabel[]; tasks: Task[] }

const dayFromInput = (value: string | null) => (value ? new Date(`${value}T00:00:00`).getTime() : null)

// The task schema the view engine sees. Keep the ids stable: saved views store them.
export function taskFields({ lists, areas, labels, tasks }: Context): FieldDef<Task>[] {
  const tagOptions = [...new Set(tasks.flatMap(t => t.tags ?? []))].sort().map(tag => ({ id: tag, label: `#${tag}` }))
  return [
    { id: 'title', label: 'Title', type: 'text', get: t => t.title },
    {
      id: 'status',
      label: 'Status',
      type: 'select',
      options: taskStatuses.map(s => ({ id: s.status, label: s.title })),
      get: t => t.status ?? 'not-started',
      set: (t, value) => setTaskStatus(t.id, (value as Task['status']) ?? 'not-started'),
    },
    {
      id: 'priority',
      label: 'Priority',
      type: 'select',
      options: PRIORITY_OPTIONS,
      get: t => t.priority ?? '',
      set: (t, value) => db.tasks.update(t.id, { priority: (value as Task['priority']) || undefined }).then(() => undefined),
    },
    {
      id: 'list',
      label: 'List',
      type: 'select',
      options: lists.map(l => ({ id: l.id, label: l.title })),
      get: t => t.listId,
      set: (t, value) => (value ? moveTask(t.id, value) : Promise.resolve()),
    },
    {
      id: 'area',
      label: 'Category',
      type: 'select',
      options: areas.filter(a => !a.archived).map(a => ({ id: a.id, label: `${a.icon} ${a.name}`, color: a.color })),
      get: t => t.areaId ?? '',
      set: (t, value) => db.tasks.update(t.id, { areaId: value || undefined }).then(() => undefined),
    },
    {
      id: 'labels',
      label: 'Labels',
      type: 'multiSelect',
      options: labels.map(l => ({ id: l.id, label: l.name || 'Unnamed', color: l.color })),
      get: t => t.labelIds ?? [],
      set: (t, value) => (value && !(t.labelIds ?? []).includes(value) ? toggleTaskLabel(t.id, value) : Promise.resolve()),
      unset: (t, value) => ((t.labelIds ?? []).includes(value) ? toggleTaskLabel(t.id, value) : Promise.resolve()),
    },
    { id: 'tags', label: 'Tags', type: 'multiSelect', options: tagOptions, get: t => t.tags ?? [] },
    {
      id: 'due',
      label: 'Due date',
      type: 'date',
      get: t => t.dueAt ?? null,
      set: (t, value) => db.tasks.update(t.id, { dueAt: dayFromInput(value) }).then(() => undefined),
    },
    { id: 'scheduled', label: 'Scheduled', type: 'date', get: t => t.scheduledStartAt ?? null },
    { id: 'estimate', label: 'Estimate (min)', type: 'number', get: t => t.estimateMinutes ?? null },
    { id: 'checklist', label: 'Checklist done', type: 'checkbox', get: t => !!t.checklist?.length && t.checklist.every(i => i.done) },
    { id: 'repeats', label: 'Repeats', type: 'checkbox', get: t => !!t.recurrence && t.recurrence !== 'none' },
  ]
}

export const TASK_VIEW_SCOPE = 'tasks'
