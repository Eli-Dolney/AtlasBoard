import { db, type Area, type BoardRecord, type CalendarEvent, type Doc, type Goal, type Habit, type Idea, type Milestone, type Note, type Project, type Task, type TaskList } from '../../lib/db'
import { extractOutboundTitles } from '../../lib/links'
import { assembleMap, tint, type BuiltMap, type MapItem, type MapLink } from './mapBuilder'

// The "second brain" map: one mind map generated from everything in the
// workspace. Areas are the main branches; projects, tasks, notes, docs, goals,
// ideas, habits, events and other maps hang off them, each node linked to the
// real item. Relationships between items become dashed cross-links.

export type WorkspaceSnapshot = {
  name: string
  areas: Area[]
  projects: Project[]
  lists: TaskList[]
  tasks: Task[]
  notes: Note[]
  docs: Doc[]
  goals: Goal[]
  milestones: Milestone[]
  ideas: Idea[]
  habits: Habit[]
  events: CalendarEvent[]
  boards: BoardRecord[]
  now: number
  // The map being generated; it does not list itself.
  excludeBoardId?: string
}

const short = (text: string, max = 70) => {
  const clean = (text || 'Untitled').replace(/\s+/g, ' ').trim() || 'Untitled'
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

const group = (label: string, children: MapItem[]): MapItem[] => (children.length ? [{ label: `${label} · ${children.length}`, children }] : [])

export function buildWorkspaceMap(snapshot: WorkspaceSnapshot, idPrefix = `w${Date.now().toString(36)}_`): BuiltMap {
  const { areas, projects, lists, notes, docs, goals, ideas, habits } = snapshot
  const liveAreas = areas.filter(area => !area.archived).sort((a, b) => a.sort - b.sort)
  const fallbackArea = liveAreas[0]?.id ?? ''
  const areaIds = new Set(liveAreas.map(area => area.id))
  const areaOf = (id?: string) => (id && areaIds.has(id) ? id : fallbackArea)

  const listById = new Map(lists.map(list => [list.id, list]))
  const tasks = snapshot.tasks.filter(task => !task.archived && task.status !== 'done' && listById.has(task.listId))
  const taskIds = new Set(tasks.map(task => task.id))
  const subtasks = new Map<string, Task[]>()
  for (const task of tasks) {
    if (!task.parentId || !taskIds.has(task.parentId)) continue
    if (!subtasks.has(task.parentId)) subtasks.set(task.parentId, [])
    subtasks.get(task.parentId)!.push(task)
  }
  const taskItem = (task: Task): MapItem => ({
    label: short(task.title),
    key: `task:${task.id}`,
    data: { linkedTaskId: task.id },
    children: (subtasks.get(task.id) ?? []).sort((a, b) => a.sort - b.sort).map(taskItem),
  })
  const topTasks = tasks.filter(task => !task.parentId || !taskIds.has(task.parentId)).sort((a, b) => a.sort - b.sort)

  const noteItem = (note: Note): MapItem => ({ label: `📝 ${short(note.title)}`, key: `note:${note.id}`, data: { linkedNoteId: note.id } })
  const ideaItem = (idea: Idea): MapItem => ({ label: `💡 ${short(idea.title)}`, key: `idea:${idea.id}`, data: { linkedIdeaId: idea.id } })
  const boardItem = (board: BoardRecord): MapItem => ({ label: `🗺 ${short(board.title)}`, key: `board:${board.id}`, data: { linkedBoardId: board.id } })
  const boards = snapshot.boards.filter(board => board.id !== snapshot.excludeBoardId)

  const docChildren = new Map<string, Doc[]>()
  const docIds = new Set(docs.map(doc => doc.id))
  for (const doc of docs) {
    if (!doc.parentId || !docIds.has(doc.parentId)) continue
    if (!docChildren.has(doc.parentId)) docChildren.set(doc.parentId, [])
    docChildren.get(doc.parentId)!.push(doc)
  }
  const docItem = (doc: Doc): MapItem => ({
    label: `${doc.icon || '📄'} ${short(doc.title)}`,
    key: `doc:${doc.id}`,
    data: { linkedDocId: doc.id },
    children: (docChildren.get(doc.id) ?? []).map(docItem),
  })

  const milestonesByGoal = new Map<string, Milestone[]>()
  for (const milestone of snapshot.milestones) {
    if (!milestonesByGoal.has(milestone.goalId)) milestonesByGoal.set(milestone.goalId, [])
    milestonesByGoal.get(milestone.goalId)!.push(milestone)
  }

  const liveProjects = projects.filter(project => !project.archived)
  const projectIds = new Set(liveProjects.map(project => project.id))
  const dateLabel = (time: number) => new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  const branches: MapItem[] = liveAreas.map(area => {
    const inArea = (id?: string) => areaOf(id) === area.id
    const projectItems = liveProjects
      .filter(project => inArea(project.areaId))
      .map<MapItem>(project => {
        const projectLists = lists.filter(list => list.projectId === project.id).map(list => list.id)
        return {
          label: `📁 ${short(project.title)}`,
          key: `project:${project.id}`,
          data: { linkedProjectId: project.id },
          children: [
            ...topTasks.filter(task => projectLists.includes(task.listId)).map(taskItem),
            ...notes.filter(note => note.projectId === project.id).map(noteItem),
            ...ideas.filter(idea => idea.linkedProjectId === project.id).map(ideaItem),
            ...boards.filter(board => board.projectId === project.id).map(boardItem),
          ],
        }
      })

    // Tasks outside projects, grouped by their list when there is more than one.
    const looseLists = lists.filter(list => !list.projectId || !projectIds.has(list.projectId))
    const byList = looseLists
      .map(list => ({ list, items: topTasks.filter(task => task.listId === list.id && inArea(task.areaId ?? list.areaId)) }))
      .filter(entry => entry.items.length)
    const taskCount = byList.reduce((sum, entry) => sum + entry.items.length, 0)
    const taskGroup: MapItem[] = !taskCount
      ? []
      : [
          {
            label: `✓ Tasks · ${taskCount}`,
            children: byList.length === 1 ? byList[0].items.map(taskItem) : byList.map(entry => ({ label: short(entry.list.title), children: entry.items.map(taskItem) })),
          },
        ]

    const goalItems = goals
      .filter(goal => goal.status === 'active' && inArea(goal.areaId))
      .map<MapItem>(goal => ({
        label: `${short(goal.title)} · ${Math.round(goal.progress)}%`,
        key: `goal:${goal.id}`,
        data: { linkedGoalId: goal.id },
        children: (milestonesByGoal.get(goal.id) ?? []).sort((a, b) => a.sort - b.sort).map(milestone => ({ label: `${milestone.completed ? '☑' : '☐'} ${short(milestone.title)}` })),
      }))

    const upcoming = snapshot.events
      .filter(event => event.startAt >= snapshot.now && inArea(event.areaId))
      .sort((a, b) => a.startAt - b.startAt)
      .slice(0, 20)
      .map<MapItem>(event => ({ label: `${dateLabel(event.startAt)} · ${short(event.title, 56)}`, key: `event:${event.id}`, data: { linkedEventId: event.id } }))

    return {
      label: `${area.icon} ${area.name}`,
      key: `area:${area.id}`,
      color: { fill: tint(area.color), stroke: area.color },
      data: { areaId: area.id },
      children: [
        ...group('🚀 Projects', projectItems),
        ...taskGroup,
        ...group('🎯 Goals', goalItems),
        ...group('📝 Notes', notes.filter(note => (!note.projectId || !projectIds.has(note.projectId)) && inArea(note.areaId)).map(noteItem)),
        ...group('📄 Docs', docs.filter(doc => (!doc.parentId || !docIds.has(doc.parentId)) && inArea(doc.areaId)).map(docItem)),
        ...group('💡 Ideas', ideas.filter(idea => (!idea.linkedProjectId || !projectIds.has(idea.linkedProjectId)) && inArea(idea.areaId)).map(ideaItem)),
        ...group('🔁 Habits', habits.filter(habit => !habit.archived && inArea(habit.areaId)).map(habit => ({ label: `${habit.icon || '•'} ${short(habit.title)}` }))),
        ...group('📅 Upcoming', upcoming),
        ...group('🗺 Maps', boards.filter(board => (!board.projectId || !projectIds.has(board.projectId)) && inArea(board.areaId)).map(boardItem)),
      ],
    }
  })

  // --- Cross-links: explicit relationships first, then [[wikilinks]] in text.
  const links: MapLink[] = []
  for (const task of tasks) for (const dependency of task.dependencyIds ?? []) links.push({ from: `task:${dependency}`, to: `task:${task.id}`, label: 'blocks' })
  for (const note of notes) {
    for (const taskId of note.linkedTaskIds ?? []) links.push({ from: `note:${note.id}`, to: `task:${taskId}` })
    for (const boardId of note.linkedBoardIds ?? []) links.push({ from: `note:${note.id}`, to: `board:${boardId}` })
  }
  for (const idea of ideas) if (idea.linkedTaskId) links.push({ from: `idea:${idea.id}`, to: `task:${idea.linkedTaskId}`, label: 'became' })
  for (const event of snapshot.events) {
    if (event.linkedTaskId) links.push({ from: `event:${event.id}`, to: `task:${event.linkedTaskId}` })
    if (event.linkedNoteId) links.push({ from: `event:${event.id}`, to: `note:${event.linkedNoteId}` })
  }
  const byTitle = new Map<string, string>()
  const remember = (title: string, key: string) => {
    const name = title.trim().toLowerCase()
    if (name && !byTitle.has(name)) byTitle.set(name, key)
  }
  notes.forEach(note => remember(note.title, `note:${note.id}`))
  docs.forEach(doc => remember(doc.title, `doc:${doc.id}`))
  liveProjects.forEach(project => remember(project.title, `project:${project.id}`))
  goals.forEach(goal => remember(goal.title, `goal:${goal.id}`))
  ideas.forEach(idea => remember(idea.title, `idea:${idea.id}`))
  tasks.forEach(task => remember(task.title, `task:${task.id}`))
  boards.forEach(board => remember(board.title, `board:${board.id}`))
  const mentions = (key: string, text?: string) => {
    if (!text || !text.includes('[[')) return
    for (const title of extractOutboundTitles(text)) {
      const target = byTitle.get(title.toLowerCase())
      if (target && target !== key) links.push({ from: key, to: target })
    }
  }
  notes.forEach(note => mentions(`note:${note.id}`, note.content))
  docs.forEach(doc => mentions(`doc:${doc.id}`, doc.content))
  ideas.forEach(idea => mentions(`idea:${idea.id}`, idea.content))
  tasks.forEach(task => mentions(`task:${task.id}`, task.description))

  // With a single area in use, its groups become the main branches. Small
  // workspaces read best as a classic mind map; big ones need the cluster layout.
  const used = branches.filter(branch => branch.children!.length)
  const top = used.length === 1 ? used[0].children! : used
  const count = (items: MapItem[]): number => items.reduce((sum, item) => sum + 1 + count(item.children ?? []), 0)
  return assembleMap({ label: `🧠 ${snapshot.name || 'My workspace'}`, children: top }, { layout: count(top) > 80 ? 'cluster' : 'mindmap', idPrefix, links })
}

export async function loadWorkspaceSnapshot(workspaceId: string, excludeBoardId?: string): Promise<WorkspaceSnapshot> {
  const inWorkspace = <T>(table: { where: (index: string) => { equals: (value: string) => { toArray: () => Promise<T[]> } } }) => table.where('workspaceId').equals(workspaceId).toArray()
  const [workspace, areas, projects, lists, notes, docs, goals, ideas, habits, events, boards] = await Promise.all([
    db.workspaces.get(workspaceId),
    inWorkspace<Area>(db.areas),
    inWorkspace<Project>(db.projects),
    inWorkspace<TaskList>(db.lists),
    inWorkspace<Note>(db.notes),
    inWorkspace<Doc>(db.docs),
    inWorkspace<Goal>(db.goals),
    inWorkspace<Idea>(db.ideas),
    inWorkspace<Habit>(db.habits),
    inWorkspace<CalendarEvent>(db.calendarEvents),
    inWorkspace<BoardRecord>(db.boards),
  ])
  const listIds = lists.map(list => list.id)
  const goalIds = goals.map(goal => goal.id)
  const [tasks, milestones] = await Promise.all([
    listIds.length ? db.tasks.where('listId').anyOf(listIds).toArray() : Promise.resolve([] as Task[]),
    goalIds.length ? db.milestones.where('goalId').anyOf(goalIds).toArray() : Promise.resolve([] as Milestone[]),
  ])
  return { name: workspace?.name ?? 'My workspace', areas, projects, lists, tasks, notes, docs, goals, milestones, ideas, habits, events, boards, now: Date.now(), excludeBoardId }
}
