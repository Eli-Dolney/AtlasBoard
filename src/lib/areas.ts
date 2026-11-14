import { db, type Area, type BoardRecord, type Doc, type Idea, type Note, type Project, type Task } from './db'
import { expandCalendarEvents } from './calendar'
import { activeWorkspaceTasks } from './tasks'

// Everything that belongs to one category, gathered for its hub page.

export type UpcomingItem = {
  kind: 'task' | 'event'
  id: string
  title: string
  at: number
  allDay: boolean
  overdue: boolean
}
export type AreaHub = {
  area: Area | undefined
  upcoming: UpcomingItem[]
  tasks: Task[]
  projects: Project[]
  ideas: Idea[]
  notes: Note[]
  boards: BoardRecord[]
  docs: Doc[]
}

const DAY = 24 * 60 * 60 * 1000
export const HUB_HORIZON_DAYS = 30

const startOfDay = (at: number) => {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export async function areaHubData(workspaceId: string, areaId: string, now = Date.now()): Promise<AreaHub> {
  const inArea = <T extends { areaId?: string }>(items: T[]) => items.filter(item => item.areaId === areaId)
  const newestFirst = <T extends { updatedAt: number }>(items: T[]) => [...items].sort((a, b) => b.updatedAt - a.updatedAt)
  const today = startOfDay(now)
  const horizon = today + HUB_HORIZON_DAYS * DAY
  const [area, allTasks, projects, ideas, notes, boards, docs, events] = await Promise.all([
    db.areas.get(areaId),
    activeWorkspaceTasks(workspaceId),
    db.projects.where('workspaceId').equals(workspaceId).toArray(),
    db.ideas.where('workspaceId').equals(workspaceId).toArray(),
    db.notes.where('workspaceId').equals(workspaceId).toArray(),
    db.boards.where('workspaceId').equals(workspaceId).toArray(),
    db.docs.where('workspaceId').equals(workspaceId).toArray(),
    db.calendarEvents.where('workspaceId').equals(workspaceId).toArray(),
  ])
  const when = (task: Task) => task.scheduledStartAt || task.dueAt || null
  const tasks = inArea(allTasks)
    .filter(t => t.status !== 'done')
    .sort((a, b) => (when(a) ?? Infinity) - (when(b) ?? Infinity) || a.sort - b.sort)
  const upcoming: UpcomingItem[] = [
    ...tasks
      .filter(t => when(t) !== null && when(t)! < horizon)
      .map(t => ({ kind: 'task' as const, id: t.id, title: t.title, at: when(t)!, allDay: !t.scheduledStartAt, overdue: when(t)! < today })),
    ...expandCalendarEvents(inArea(events), today, horizon).map(e => ({
      kind: 'event' as const,
      id: e.sourceEventId,
      title: e.title,
      at: e.startAt,
      allDay: e.allDay,
      overdue: false,
    })),
  ].sort((a, b) => a.at - b.at)
  return {
    area: area?.workspaceId === workspaceId ? area : undefined,
    upcoming,
    tasks,
    projects: newestFirst(inArea(projects).filter(p => !p.archived)),
    ideas: newestFirst(inArea(ideas)),
    notes: newestFirst(inArea(notes)),
    boards: newestFirst(inArea(boards)),
    docs: newestFirst(inArea(docs)),
  }
}
