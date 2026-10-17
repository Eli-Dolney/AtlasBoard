import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { createTask, setTaskStatus } from './planner'
import { deferTask, ensureReviewEntry, moveTaskToWeek, saveWeeklyPlan, weekRange, weekStartOf, weekSummary } from './review'

const at = (day: string, h = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime()

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.workspaces.add({ id: 'ws', name: 'Test', lastModified: 1 })
  await db.lists.add({ id: 'l1', workspaceId: 'ws', title: 'Home', sort: 0 })
})

describe('weeks', () => {
  it('starts weeks on Monday and labels the range', () => {
    expect(weekStartOf('2026-03-04')).toBe('2026-03-02') // Wednesday
    expect(weekStartOf('2026-03-08')).toBe('2026-03-02') // Sunday
    expect(weekStartOf('2026-03-02')).toBe('2026-03-02') // Monday
    const range = weekRange('2026-03-02')
    expect(range.days).toHaveLength(7)
    expect(range.end).toBe('2026-03-08')
    expect(range.endMs).toBe(at('2026-03-09'))
  })
})

describe('week summary', () => {
  it('collects done, carry-over, next week, and activity for the week', async () => {
    const week = '2026-03-02'
    const done = await createTask('ws', 'Done this week', { listId: 'l1', dueAt: at('2026-03-03') })
    await setTaskStatus(done, 'done')
    await db.tasks.update(done, { completedAt: at('2026-03-04', 10) })
    const legacy = await createTask('ws', 'Legacy done', { listId: 'l1', status: 'done' })
    await db.rewardActivities.add({ id: 'r1', workspaceId: 'ws', sourceKey: `task:${legacy}`, sourceType: 'task', xp: 20, createdAt: at('2026-03-05') })
    const overdue = await createTask('ws', 'Overdue', { listId: 'l1', dueAt: at('2026-02-20') })
    const scheduled = await createTask('ws', 'Planned but open', { listId: 'l1', scheduledStartAt: at('2026-03-06', 9), scheduledEndAt: at('2026-03-06', 10) })
    const nextWeek = await createTask('ws', 'Next week', { listId: 'l1', dueAt: at('2026-03-11') })
    await createTask('ws', 'Far future', { listId: 'l1', dueAt: at('2026-05-01') })
    await db.calendarEvents.add({ id: 'ev', workspaceId: 'ws', areaId: 'area-personal', title: 'Dentist', startAt: at('2026-03-10', 14), endAt: at('2026-03-10', 15), allDay: false, createdAt: 1, updatedAt: 1 })
    await db.focusSessions.bulkAdd([
      { id: 'f1', workspaceId: 'ws', duration: 25, completedAt: at('2026-03-03', 9), type: 'work' },
      { id: 'f2', workspaceId: 'ws', duration: 5, completedAt: at('2026-03-03', 9), type: 'break' },
      { id: 'f3', workspaceId: 'ws', duration: 50, completedAt: at('2026-02-20'), type: 'work' },
    ])
    await db.habits.add({ id: 'h1', workspaceId: 'ws', title: 'Walk', frequency: 'daily', timeOfDay: 'anytime', color: '#0f0', createdAt: 1 })
    await db.habitLogs.bulkAdd([
      { id: 'hl1', habitId: 'h1', date: '2026-03-02', completed: true },
      { id: 'hl2', habitId: 'h1', date: '2026-03-03', completed: false },
      { id: 'hl3', habitId: 'h1', date: '2026-02-01', completed: true },
    ])
    await saveWeeklyPlan('ws', '2026-03-09', { intention: 'Ship it', taskIds: [nextWeek] })

    const summary = await weekSummary('ws', week)
    expect(summary.done.map(t => t.title).sort()).toEqual(['Done this week', 'Legacy done'])
    expect(summary.carryOver.map(t => t.id).sort()).toEqual([overdue, scheduled].sort())
    expect(summary.nextWeekTasks.map(t => t.id)).toEqual([nextWeek])
    expect(summary.nextWeekEvents.map(e => e.title)).toEqual(['Dentist'])
    expect(summary.nextWeekByDay.find(d => d.day === '2026-03-10')?.events).toHaveLength(1)
    expect(summary.nextWeekByDay.find(d => d.day === '2026-03-11')?.tasks.map(t => t.id)).toEqual([nextWeek])
    expect(summary.focusMinutes).toBe(25)
    expect(summary.focusSessions).toBe(1)
    expect(summary.habitCheckIns).toBe(1)
    expect(summary.eventsCount).toBe(0)
    expect(summary.plan?.intention).toBe('Ship it')
  })

  it('moves tasks into a week and defers them', async () => {
    const id = await createTask('ws', 'Report', { listId: 'l1', dueAt: at('2026-02-18', 17), scheduledStartAt: at('2026-02-17', 9), scheduledEndAt: at('2026-02-17', 10) })
    await moveTaskToWeek(id, '2026-03-09')
    const moved = (await db.tasks.get(id))!
    expect(moved.dueAt).toBe(at('2026-03-11', 17)) // same weekday (Wednesday) and time
    expect(moved.scheduledStartAt).toBe(at('2026-03-10', 9))
    expect(moved.scheduledEndAt).toBe(at('2026-03-10', 10))
    const dateless = await createTask('ws', 'Someday', { listId: 'l1' })
    await moveTaskToWeek(dateless, '2026-03-09')
    expect((await db.tasks.get(dateless))?.dueAt).toBe(at('2026-03-09'))
    await deferTask(id)
    const deferred = (await db.tasks.get(id))!
    expect(deferred.dueAt).toBeNull()
    expect(deferred.scheduledStartAt).toBeNull()
  })

  it('records completion time when a task is finished and clears it when reopened', async () => {
    const id = await createTask('ws', 'Timed', { listId: 'l1' })
    await setTaskStatus(id, 'done')
    expect((await db.tasks.get(id))?.completedAt).toBeTypeOf('number')
    await setTaskStatus(id, 'in-progress')
    expect((await db.tasks.get(id))?.completedAt).toBeUndefined()
  })

  it('creates the review journal entry once, prefilled with the week', async () => {
    const week = '2026-03-02'
    const done = await createTask('ws', 'Painted <fence>', { listId: 'l1' })
    await setTaskStatus(done, 'done')
    await db.tasks.update(done, { completedAt: at('2026-03-04') })
    await createTask('ws', 'Late one', { listId: 'l1', dueAt: at('2026-03-01') })
    await saveWeeklyPlan('ws', '2026-03-09', { intention: 'Rest more' })
    const summary = await weekSummary('ws', week)
    const entryId = await ensureReviewEntry('ws', summary)
    const entry = (await db.journalEntries.get(entryId))!
    expect(entry.date).toBe('2026-03-08')
    expect(entry.tags).toEqual(['weekly-review'])
    expect(entry.content).toContain('Painted &lt;fence&gt;')
    expect(entry.content).toContain('Late one')
    expect(entry.content).toContain('Rest more')
    expect(await db.journalTemplates.get('weekly-review-ws')).toBeTruthy()
    const again = await ensureReviewEntry('ws', await weekSummary('ws', week))
    expect(again).toBe(entryId)
    expect(await db.journalEntries.count()).toBe(1)
  })
})
