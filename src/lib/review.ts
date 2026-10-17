import { db, type CalendarEvent, type Task, type WeeklyPlan } from './db'
import { createJournalEntry, localDate, shiftDate } from './planner'
import { expandCalendarEvents, type CalendarOccurrence } from './calendar'
import { inSelectedAreas } from './areaSelection'

export type WeekRange = { start: string; end: string; days: string[]; startMs: number; endMs: number; label: string }

const dayMs = (day: string) => new Date(`${day}T00:00:00`).getTime()

// Weeks run Monday to Sunday.
export function weekStartOf(day: string) {
  const dow = new Date(`${day}T12:00:00`).getDay() // 0 = Sunday
  return shiftDate(day, dow === 0 ? -6 : 1 - dow)
}

export function weekRange(weekStart: string): WeekRange {
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(weekStart, i))
  const end = days[6]
  const fmt = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return { start: weekStart, end, days, startMs: dayMs(weekStart), endMs: dayMs(shiftDate(weekStart, 7)), label: `${fmt(weekStart)} – ${fmt(end)}` }
}

export const shiftWeek = (weekStart: string, weeks: number) => shiftDate(weekStart, 7 * weeks)

export type DayAgenda = { day: string; tasks: Task[]; events: CalendarOccurrence[] }
export type WeekSummary = {
  range: WeekRange
  next: WeekRange
  done: Task[]
  carryOver: Task[]
  nextWeekTasks: Task[]
  nextWeekEvents: CalendarOccurrence[]
  nextWeekByDay: DayAgenda[]
  focusMinutes: number
  focusSessions: number
  habitCheckIns: number
  eventsCount: number
  journalEntries: number
  plan: WeeklyPlan | null
  reviewed: WeeklyPlan | null
}

const inRange = (at: number | null | undefined, range: WeekRange) => at != null && at >= range.startMs && at < range.endMs

// Everything the review page shows for one week. Reads only; safe in useLiveQuery.
export async function weekSummary(workspaceId: string, weekStart: string, areaIds: string[] = []): Promise<WeekSummary> {
  const range = weekRange(weekStart)
  const next = weekRange(shiftWeek(weekStart, 1))
  const listIds = await db.lists.where('workspaceId').equals(workspaceId).primaryKeys()
  const tasks = (await db.tasks.where('listId').anyOf(listIds).sortBy('sort')).filter(t => inSelectedAreas(t.areaId, areaIds))
  const events = (await db.calendarEvents.where('workspaceId').equals(workspaceId).toArray()).filter((e: CalendarEvent) => inSelectedAreas(e.areaId, areaIds))
  // Tasks finished before completedAt existed: fall back to the XP record, then to a due/scheduled date in the week.
  const rewardTimes = new Map<string, number>()
  for (const reward of await db.rewardActivities.where('workspaceId').equals(workspaceId).toArray()) {
    if (reward.sourceType === 'task') rewardTimes.set(reward.sourceKey.replace(/^task:/, ''), reward.createdAt)
  }
  const completedAt = (task: Task) => task.completedAt ?? rewardTimes.get(task.id) ?? null
  const done = tasks.filter(t => {
    if (t.status !== 'done') return false
    const at = completedAt(t)
    return at != null ? inRange(at, range) : inRange(t.dueAt, range) || inRange(t.scheduledStartAt, range)
  })
  const open = tasks.filter(t => t.status !== 'done' && !t.archived)
  const carryOver = open.filter(t => (t.dueAt != null && t.dueAt < range.endMs) || inRange(t.scheduledStartAt, range))
  const nextWeekTasks = open.filter(t => inRange(t.dueAt, next) || inRange(t.scheduledStartAt, next))
  const nextWeekEvents = expandCalendarEvents(events, next.startMs, next.endMs)
  const nextWeekByDay: DayAgenda[] = next.days.map(day => ({
    day,
    tasks: nextWeekTasks.filter(t => localDate(new Date(t.scheduledStartAt ?? t.dueAt ?? 0)) === day),
    events: nextWeekEvents.filter(e => localDate(new Date(e.startAt)) === day),
  }))
  const sessions = (await db.focusSessions.where('workspaceId').equals(workspaceId).toArray()).filter(s => s.type === 'work' && inRange(s.completedAt, range))
  const habitIds = new Set(await db.habits.where('workspaceId').equals(workspaceId).primaryKeys())
  const habitCheckIns = (await db.habitLogs.where('date').anyOf(range.days).toArray()).filter(l => l.completed && habitIds.has(l.habitId)).length
  const journalEntries = await db.journalEntries.where('workspaceId').equals(workspaceId).filter(e => range.days.includes(e.date)).count()
  const plan = (await db.weeklyPlans.where('[workspaceId+weekStart]').equals([workspaceId, next.start]).first()) ?? null
  const reviewed = (await db.weeklyPlans.where('[workspaceId+weekStart]').equals([workspaceId, range.start]).first()) ?? null
  return {
    range,
    next,
    done,
    carryOver,
    nextWeekTasks,
    nextWeekEvents,
    nextWeekByDay,
    focusMinutes: sessions.reduce((n, s) => n + s.duration, 0),
    focusSessions: sessions.length,
    habitCheckIns,
    eventsCount: expandCalendarEvents(events, range.startMs, range.endMs).length,
    journalEntries,
    plan,
    reviewed,
  }
}

// Moves a task's dates into a week: the due date lands on that Monday (or the
// same weekday when it already had one), and a scheduled block shifts by whole weeks.
export async function moveTaskToWeek(taskId: string, weekStart: string) {
  const task = await db.tasks.get(taskId)
  if (!task) return
  const changes: Partial<Task> = {}
  if (task.dueAt != null) {
    const oldDay = localDate(new Date(task.dueAt))
    const weekday = (new Date(`${oldDay}T12:00:00`).getDay() + 6) % 7 // Monday = 0
    const newDay = shiftDate(weekStart, weekday)
    const time = task.dueAt - dayMs(oldDay)
    changes.dueAt = dayMs(newDay) + time
  } else {
    changes.dueAt = dayMs(weekStart)
  }
  if (task.scheduledStartAt != null) {
    const oldWeek = weekStartOf(localDate(new Date(task.scheduledStartAt)))
    const delta = dayMs(weekStart) - dayMs(oldWeek)
    changes.scheduledStartAt = task.scheduledStartAt + delta
    if (task.scheduledEndAt != null) changes.scheduledEndAt = task.scheduledEndAt + delta
  }
  await db.tasks.update(taskId, changes)
}

// "Someday": keep the task but drop its dates so it stops carrying over.
export async function deferTask(taskId: string) {
  await db.tasks.update(taskId, { dueAt: null, scheduledStartAt: null, scheduledEndAt: null })
}

export async function saveWeeklyPlan(workspaceId: string, weekStart: string, patch: Partial<Pick<WeeklyPlan, 'taskIds' | 'intention' | 'reviewEntryId'>>) {
  const existing = await db.weeklyPlans.where('[workspaceId+weekStart]').equals([workspaceId, weekStart]).first()
  if (existing) {
    await db.weeklyPlans.update(existing.id, { ...patch, updatedAt: Date.now() })
    return existing.id
  }
  const plan: WeeklyPlan = { id: crypto.randomUUID(), workspaceId, weekStart, taskIds: [], intention: '', ...patch, updatedAt: Date.now() }
  await db.weeklyPlans.add(plan)
  return plan.id
}

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const list = (items: string[]) => (items.length ? `<ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>` : '<p></p>')

export const REVIEW_TAG = 'weekly-review'

// Opens (or creates once) the journal entry for a reviewed week, prefilled
// with its numbers, finished tasks, carry-over, and next week's plan.
export async function ensureReviewEntry(workspaceId: string, summary: WeekSummary) {
  if (summary.reviewed?.reviewEntryId && (await db.journalEntries.get(summary.reviewed.reviewEntryId))) return summary.reviewed.reviewEntryId
  const journalId = `journal-${workspaceId}`
  if (!(await db.journals.get(journalId))) await db.journals.add({ id: journalId, workspaceId, title: 'Daily journal', createdAt: Date.now() })
  const templateId = `weekly-review-${workspaceId}`
  if (!(await db.journalTemplates.get(templateId))) {
    await db.journalTemplates.put({
      id: templateId,
      workspaceId,
      title: 'Weekly review',
      content: '<h2>This week in numbers</h2><p></p><h2>What went well</h2><p></p><h2>What got in the way</h2><p></p><h2>Carrying into next week</h2><p></p><h2>Next week’s focus</h2><p></p>',
      updatedAt: Date.now(),
    })
  }
  const planTitles = summary.plan ? (await db.tasks.bulkGet(summary.plan.taskIds)).filter((t): t is Task => !!t).map(t => t.title) : []
  const entryId = await createJournalEntry(workspaceId, journalId, summary.range.end, templateId)
  const content =
    `<h2>Week of ${escapeHtml(summary.range.label)}</h2>` +
    `<p>Finished ${summary.done.length} task${summary.done.length === 1 ? '' : 's'}, ${summary.focusMinutes} minutes of focus across ${summary.focusSessions} session${summary.focusSessions === 1 ? '' : 's'}, ${summary.habitCheckIns} habit check-in${summary.habitCheckIns === 1 ? '' : 's'}, and ${summary.eventsCount} event${summary.eventsCount === 1 ? '' : 's'}.</p>` +
    `<h3>Finished</h3>${list(summary.done.map(t => t.title))}` +
    `<h2>What went well</h2><p></p><h2>What got in the way</h2><p></p>` +
    `<h2>Carrying into next week</h2>${list(summary.carryOver.map(t => t.title))}` +
    `<h2>Next week’s focus</h2>${summary.plan?.intention ? `<p>${escapeHtml(summary.plan.intention)}</p>` : ''}${list(planTitles)}`
  await db.journalEntries.update(entryId, { title: `Weekly review · ${summary.range.label}`, content, tags: [REVIEW_TAG], updatedAt: Date.now() })
  await saveWeeklyPlan(workspaceId, summary.range.start, { reviewEntryId: entryId })
  return entryId
}
