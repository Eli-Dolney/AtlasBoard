import Dexie, { type Table } from 'dexie'

export type Workspace = {
  id: string
  name: string
  color?: string
  icon?: string
  lastModified: number
  // Which round of default categories this workspace has received (see lifeBootstrap).
  areaSeed?: number
}

export type Area = { id: string; workspaceId: string; name: string; color: string; icon: string; sort: number; archived?: boolean }
export type CalendarEvent = { id: string; workspaceId: string; areaId: string; title: string; description?: string; startAt: number; endAt: number; allDay: boolean; location?: string; recurrence?: 'none' | 'daily' | 'weekly' | 'monthly'; reminderMinutes?: number; color?: string; linkedTaskId?: string; linkedNoteId?: string; createdAt: number; updatedAt: number }
export type PlayerProfile = { id: string; workspaceId: string; lifetimeXp: number; rewardsEnabled: boolean; animationsEnabled: boolean; soundsEnabled: boolean; streaksEnabled: boolean; showXp: boolean; updatedAt: number }
export type RewardActivity = { id: string; workspaceId: string; sourceKey: string; sourceType: 'task' | 'habit' | 'milestone' | 'focus'; xp: number; createdAt: number }
export type AchievementProgress = { id: string; workspaceId: string; achievementId: string; unlockedAt: number; progress: number }

export type BoardRecord = {
  id: string
  workspaceId: string
  title: string
  data: string // JSON string of React Flow graph
  updatedAt: number
  areaId?: string
  projectId?: string
}

export type TaskList = {
  id: string
  workspaceId: string
  title: string
  sort: number
  projectId?: string
  areaId?: string
}

export type ChecklistItem = { id: string; text: string; done: boolean }
// Trello-style colored labels, shared by every list in a workspace.
export type TaskLabel = { id: string; workspaceId: string; name: string; color: string; sort: number }

export type Task = {
  id: string
  listId: string
  stageId?: string
  title: string
  description?: string
  status?: 'not-started' | 'in-progress' | 'blocked' | 'done'
  labelIds?: string[]
  checklist?: ChecklistItem[]
  archived?: boolean
  archivedAt?: number
  completedAt?: number
  // Recurring tasks: completing one creates the next copy and links them.
  nextOccurrenceId?: string
  recurrenceSourceId?: string
  assignee?: string
  dueAt?: number | null
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly'
  priority?: 'low' | 'medium' | 'high'
  tags?: string[]
  estimateMinutes?: number
  points?: number
  parentId?: string | null
  dependencyIds?: string[]
  // backlink to mind map node
  nodeId?: string | null
  nodeBoardId?: string | null
  sort: number
  areaId?: string
  scheduledStartAt?: number | null
  scheduledEndAt?: number | null
  reminderMinutes?: number
  // A web link saved with the task (a chat, a video, a reference).
  url?: string
}

export type TableMeta = {
  id: string
  workspaceId: string
  name: string
  createdAt: number
}

export type RollupFn = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'checked'
export type TableColumn = {
  id: string
  tableId: string
  name: string
  type: 'text' | 'number' | 'select' | 'date' | 'checkbox' | 'url' | 'relation' | 'rollup'
  options?: string[] // for select
  // relation: which table the cell's row ids point at (cells hold string[]).
  relation?: { tableId: string; multiple?: boolean }
  // rollup: computed from the rows linked through a relation column in this table.
  rollup?: { relationColumnId: string; targetColumnId?: string; fn: RollupFn }
  sort: number
}

export type TableRow = {
  id: string
  tableId: string
  // cells are stored as a map from column id to value
  cells: Record<string, unknown>
  sort: number
}

export type BoardTemplate = {
  id: string
  name: string
  // JSON string of React Flow graph
  data: string
  createdAt: number
}

export type Note = {
  id: string
  workspaceId: string
  title: string
  content: string // HTML content from rich text editor
  tags?: string[]
  color?: string
  linkedTaskIds?: string[]
  linkedBoardIds?: string[]
  createdAt: number
  updatedAt: number
  areaId?: string
  projectId?: string
}

// Focus/Pomodoro
export type FocusSession = {
  outcome?: 'completed' | 'partial'
  startedAt?: number
  taskTitle?: string
  areaId?: string
  id: string
  workspaceId: string
  taskId?: string
  duration: number // in minutes
  completedAt: number
  type: 'work' | 'break'
}

// Habits
export type Habit = {
  id: string
  workspaceId: string
  title: string
  description?: string
  frequency: 'daily' | 'weekly' | 'weekdays' | 'weekends' | 'custom'
  customDays?: number[] // 0-6 for custom frequency
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'anytime'
  color: string
  icon?: string
  archived?: boolean
  createdAt: number
  areaId?: string
}

export type HabitLog = {
  id: string
  habitId: string
  date: string // YYYY-MM-DD format
  completed: boolean
  completedAt?: number
  note?: string
}

// Goals
export type Goal = {
  id: string
  workspaceId: string
  title: string
  description?: string
  category: 'personal' | 'work' | 'health' | 'learning' | 'finance' | 'other'
  targetDate?: number
  progress: number // 0-100
  status: 'active' | 'completed' | 'archived'
  color?: string
  createdAt: number
  updatedAt: number
  areaId?: string
}

export type Milestone = {
  id: string
  goalId: string
  title: string
  targetDate?: number
  completed: boolean
  completedAt?: number
  sort: number
}

// Docs/Wiki
export type Doc = {
  id: string
  workspaceId: string
  parentId?: string | null
  title: string
  content: string // HTML or Markdown content
  icon?: string
  cover?: string
  isFavorite?: boolean
  createdAt: number
  updatedAt: number
  areaId?: string
}

export type Project = { id: string; workspaceId: string; title: string; description: string; areaId?: string; tags: string[]; status: 'idea' | 'active' | 'paused' | 'completed'; archived?: boolean; createdAt: number; updatedAt: number }
export type Idea = { id: string; workspaceId: string; title: string; content: string; areaId?: string; tags: string[]; linkedTaskId?: string; linkedProjectId?: string; url?: string; /* What to do with a saved chat: the takeaway or next action. */ takeaway?: string; createdAt: number; updatedAt: number }
export type Journal = { id: string; workspaceId: string; title: string; createdAt: number }
export type JournalTemplate = { id: string; workspaceId: string; title: string; content: string; updatedAt: number }
export type JournalEntry = { id: string; workspaceId: string; journalId: string; date: string; title: string; content: string; areaId?: string; tags: string[]; templateId?: string; linkedTaskIds: string[]; linkedIdeaIds: string[]; createdAt: number; updatedAt: number }
export type DailyPlan = { id: string; workspaceId: string; date: string; taskIds: string[]; updatedAt: number }
export type TaskStage = { id: string; listId: string; title: string; status: NonNullable<Task['status']>; sort: number }

// One record per week: next week's intention and priorities, and the id of
// the journal entry that reviewed it.
export type WeeklyPlan = { id: string; workspaceId: string; weekStart: string; taskIds: string[]; intention: string; reviewEntryId?: string; updatedAt: number }

// Saved filter/sort/group configurations for tasks ('tasks') or a table ('table:<id>').
export type ViewFilterRule = { id: string; field: string; op: string; value?: string }
export type ViewSortRule = { field: string; direction: 'asc' | 'desc' }
export type ViewConfig = { filters: ViewFilterRule[]; sort: ViewSortRule[]; groupBy?: string; layout?: 'list' | 'board' }
export type SavedView = { id: string; workspaceId: string; scope: string; name: string; config: ViewConfig; sort: number; createdAt: number; updatedAt: number }

// Images pasted or dropped into documents, notes, and journals. Stored as
// blobs so page HTML stays small; content refers to them as atlas-attachment:<id>.
export type Attachment = { id: string; workspaceId: string; name: string; type: string; size: number; blob: Blob; createdAt: number }

export type FocusTimerState = { id: string; workspaceId: string; sessionId: string; mode: 'work' | 'break'; durationMinutes: number; remainingMs: number; deadline?: number; startedAt?: number; taskId?: string; workMinutes: number; breakMinutes: number; dailyGoalMinutes: number; lastMessage?: string }

export class AtlasDB extends Dexie {
  focusTimers!: Table<FocusTimerState, string>
  attachments!: Table<Attachment, string>
  taskLabels!: Table<TaskLabel, string>
  views!: Table<SavedView, string>
  weeklyPlans!: Table<WeeklyPlan, string>
  projects!: Table<Project, string>
  ideas!: Table<Idea, string>
  journals!: Table<Journal, string>
  journalTemplates!: Table<JournalTemplate, string>
  journalEntries!: Table<JournalEntry, string>
  dailyPlans!: Table<DailyPlan, string>
  taskStages!: Table<TaskStage, string>
  workspaces!: Table<Workspace, string>
  boards!: Table<BoardRecord, string>
  lists!: Table<TaskList, string>
  tasks!: Table<Task, string>
  tableMetas!: Table<TableMeta, string>
  tableColumns!: Table<TableColumn, string>
  tableRows!: Table<TableRow, string>
  templates!: Table<BoardTemplate, string>
  notes!: Table<Note, string>
  focusSessions!: Table<FocusSession, string>
  habits!: Table<Habit, string>
  habitLogs!: Table<HabitLog, string>
  goals!: Table<Goal, string>
  milestones!: Table<Milestone, string>
  docs!: Table<Doc, string>
  areas!: Table<Area, string>
  calendarEvents!: Table<CalendarEvent, string>
  playerProfiles!: Table<PlayerProfile, string>
  rewardActivities!: Table<RewardActivity, string>
  achievementProgress!: Table<AchievementProgress, string>

  // Tests open extra databases under other names; the app uses the default.
  constructor(name = 'atlas-db') {
    super(name)
    this.version(1).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, updatedAt',
    })
    this.version(2).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, updatedAt',
      lists: 'id, workspaceId, sort',
      tasks: 'id, listId, sort',
    })
    this.version(3).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, updatedAt',
      lists: 'id, workspaceId, sort',
      tasks: 'id, listId, sort',
      tables: 'id, workspaceId, createdAt',
      tableColumns: 'id, tableId, sort',
      tableRows: 'id, tableId, sort',
    })
    this.version(4).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, updatedAt',
      lists: 'id, workspaceId, sort',
      tasks: 'id, listId, sort',
      tables: 'id, workspaceId, createdAt',
      tableColumns: 'id, tableId, sort',
      tableRows: 'id, tableId, sort',
      templates: 'id, createdAt, name',
    })
    this.version(5).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, updatedAt',
      lists: 'id, workspaceId, sort',
      tasks: 'id, listId, dueAt, status, sort',
      tables: 'id, workspaceId, createdAt',
      tableColumns: 'id, tableId, sort',
      tableRows: 'id, tableId, sort',
      templates: 'id, createdAt, name',
    })
    this.version(6).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, updatedAt',
      lists: 'id, workspaceId, sort',
      tasks: 'id, listId, dueAt, status, sort',
      tables: 'id, workspaceId, createdAt',
      tableColumns: 'id, tableId, sort',
      tableRows: 'id, tableId, sort',
      templates: 'id, createdAt, name',
      notes: 'id, workspaceId, createdAt, updatedAt',
    })
    this.version(7).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, updatedAt',
      lists: 'id, workspaceId, sort',
      tasks: 'id, listId, dueAt, status, sort',
      tables: 'id, workspaceId, createdAt',
      tableColumns: 'id, tableId, sort',
      tableRows: 'id, tableId, sort',
      templates: 'id, createdAt, name',
      notes: 'id, workspaceId, createdAt, updatedAt',
      focusSessions: 'id, workspaceId, completedAt, type',
      habits: 'id, workspaceId, createdAt',
      habitLogs: 'id, habitId, date',
      goals: 'id, workspaceId, status, createdAt',
      milestones: 'id, goalId, sort',
      docs: 'id, workspaceId, parentId, createdAt, updatedAt',
    })
    this.version(8).stores({
      workspaces: 'id, name, lastModified', boards: 'id, workspaceId, areaId, updatedAt', lists: 'id, workspaceId, sort',
      tasks: 'id, listId, areaId, dueAt, scheduledStartAt, status, sort', tables: 'id, workspaceId, createdAt', tableColumns: 'id, tableId, sort', tableRows: 'id, tableId, sort', templates: 'id, createdAt, name',
      notes: 'id, workspaceId, areaId, createdAt, updatedAt', focusSessions: 'id, workspaceId, completedAt, type', habits: 'id, workspaceId, areaId, createdAt', habitLogs: 'id, habitId, date', goals: 'id, workspaceId, areaId, status, createdAt', milestones: 'id, goalId, sort', docs: 'id, workspaceId, areaId, parentId, createdAt, updatedAt',
      areas: 'id, workspaceId, sort, archived', calendarEvents: 'id, workspaceId, areaId, startAt, endAt', playerProfiles: 'id, workspaceId', rewardActivities: 'id, workspaceId, &sourceKey, createdAt', achievementProgress: 'id, workspaceId, achievementId'
    }).upgrade(async tx => {
      const areaId = 'area-personal'
      await tx.table('areas').put({ id: areaId, workspaceId: 'default-ws', name: 'Personal', color: '#8b5cf6', icon: '👤', sort: 0 })
      for (const name of ['boards', 'tasks', 'notes', 'habits', 'goals', 'docs']) await tx.table(name).toCollection().modify((item: { areaId?: string }) => { if (!item.areaId) item.areaId = areaId })
    })

    this.version(9).stores({
      workspaces: 'id, name, lastModified', boards: 'id, workspaceId, areaId, updatedAt', lists: 'id, workspaceId, sort',
      tasks: 'id, listId, areaId, dueAt, scheduledStartAt, status, nodeId, nodeBoardId, [nodeBoardId+nodeId], sort', tables: 'id, workspaceId, createdAt', tableColumns: 'id, tableId, sort', tableRows: 'id, tableId, sort', templates: 'id, createdAt, name',
      notes: 'id, workspaceId, areaId, createdAt, updatedAt', focusSessions: 'id, workspaceId, completedAt, type', habits: 'id, workspaceId, areaId, createdAt', habitLogs: 'id, habitId, date', goals: 'id, workspaceId, areaId, status, createdAt', milestones: 'id, goalId, sort', docs: 'id, workspaceId, areaId, parentId, createdAt, updatedAt',
      areas: 'id, workspaceId, sort, archived', calendarEvents: 'id, workspaceId, areaId, startAt, endAt', playerProfiles: 'id, workspaceId', rewardActivities: 'id, workspaceId, &sourceKey, createdAt', achievementProgress: 'id, workspaceId, achievementId'
    })

    this.version(10).stores({
      focusTimers: 'id, workspaceId',
      projects: 'id, workspaceId, areaId, status, updatedAt',
      ideas: 'id, workspaceId, areaId, updatedAt',
      journals: 'id, workspaceId',
      journalTemplates: 'id, workspaceId',
      journalEntries: 'id, workspaceId, journalId, date, updatedAt',
      dailyPlans: 'id, &[workspaceId+date], workspaceId, date',
      taskStages: 'id, listId, sort',
      lists: 'id, workspaceId, projectId, sort',
      boards: 'id, workspaceId, areaId, projectId, updatedAt',
      notes: 'id, workspaceId, areaId, projectId, createdAt, updatedAt',
    })
    this.version(11).stores({
      attachments: 'id, workspaceId, createdAt',
    })
    this.version(12).stores({
      taskLabels: 'id, workspaceId, sort',
    })
    this.version(13).stores({
      views: 'id, workspaceId, scope, sort',
    })
    this.attachments = this.table('attachments')
    this.taskLabels = this.table('taskLabels')
    this.version(14).stores({
      weeklyPlans: 'id, &[workspaceId+weekStart], workspaceId, weekStart',
    })
    this.views = this.table('views')
    this.weeklyPlans = this.table('weeklyPlans')
    this.focusTimers = this.table('focusTimers')
    this.projects = this.table('projects')
    this.ideas = this.table('ideas')
    this.journals = this.table('journals')
    this.journalTemplates = this.table('journalTemplates')
    this.journalEntries = this.table('journalEntries')
    this.dailyPlans = this.table('dailyPlans')
    this.taskStages = this.table('taskStages')

    // Bind typed properties to actual stores
    this.workspaces = this.table('workspaces')
    this.boards = this.table('boards')
    this.lists = this.table('lists')
    this.tasks = this.table('tasks')
    this.tableMetas = this.table('tables')
    this.tableColumns = this.table('tableColumns')
    this.tableRows = this.table('tableRows')
    this.templates = this.table('templates')
    this.notes = this.table('notes')
    this.focusSessions = this.table('focusSessions')
    this.habits = this.table('habits')
    this.habitLogs = this.table('habitLogs')
    this.goals = this.table('goals')
    this.milestones = this.table('milestones')
    this.docs = this.table('docs')
    this.areas = this.table('areas')
    this.calendarEvents = this.table('calendarEvents')
    this.playerProfiles = this.table('playerProfiles')
    this.rewardActivities = this.table('rewardActivities')
    this.achievementProgress = this.table('achievementProgress')
  }
}

export const db = new AtlasDB()
