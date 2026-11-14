import { beforeEach, expect, it } from 'vitest'
import { db } from './db'
import { areaHubData } from './areas'

// Noon on Wednesday 14 January 2026, local time.
const now = new Date(2026, 0, 14, 12).getTime()
const DAY = 24 * 60 * 60 * 1000
const area = (id: string, workspaceId = 'ws') => ({ id, workspaceId, name: id, color: '#000', icon: '•', sort: 0 })

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.areas.bulkAdd([area('yt'), area('home'), area('other-ws-area', 'other')])
  await db.lists.bulkAdd([
    { id: 'l1', workspaceId: 'ws', title: 'List', sort: 0 },
    { id: 'l2', workspaceId: 'other', title: 'Elsewhere', sort: 0 },
  ])
})

it('gathers only this category, leaving out done, archived and other-workspace items', async () => {
  await db.tasks.bulkAdd([
    { id: 'open', listId: 'l1', title: 'Open', areaId: 'yt', status: 'not-started', sort: 2 },
    { id: 'done', listId: 'l1', title: 'Done', areaId: 'yt', status: 'done', sort: 1 },
    { id: 'archived', listId: 'l1', title: 'Archived', areaId: 'yt', archived: true, sort: 3 },
    { id: 'home', listId: 'l1', title: 'Home', areaId: 'home', sort: 4 },
    { id: 'foreign', listId: 'l2', title: 'Foreign', areaId: 'yt', sort: 5 },
  ])
  await db.projects.bulkAdd([
    { id: 'p1', workspaceId: 'ws', title: 'Channel', description: '', areaId: 'yt', tags: [], status: 'active', createdAt: 1, updatedAt: 1 },
    { id: 'p2', workspaceId: 'ws', title: 'Old', description: '', areaId: 'yt', tags: [], status: 'active', archived: true, createdAt: 1, updatedAt: 2 },
  ])
  await db.ideas.bulkAdd([
    { id: 'i1', workspaceId: 'ws', title: 'Older idea', content: '', areaId: 'yt', tags: [], createdAt: 1, updatedAt: 1 },
    { id: 'i2', workspaceId: 'ws', title: 'Newer idea', content: '', areaId: 'yt', tags: [], createdAt: 2, updatedAt: 2 },
    { id: 'i3', workspaceId: 'ws', title: 'Home idea', content: '', areaId: 'home', tags: [], createdAt: 3, updatedAt: 3 },
  ])
  await db.notes.add({ id: 'n1', workspaceId: 'ws', title: 'Note', content: '', areaId: 'yt', createdAt: 1, updatedAt: 1 })
  await db.boards.add({ id: 'b1', workspaceId: 'ws', title: 'Board', data: '', areaId: 'yt', updatedAt: 1 })
  await db.docs.add({ id: 'd1', workspaceId: 'ws', title: 'Doc', content: '', areaId: 'home', createdAt: 1, updatedAt: 1 })

  const hub = await areaHubData('ws', 'yt', now)
  expect(hub.area?.id).toBe('yt')
  expect(hub.tasks.map(t => t.id)).toEqual(['open'])
  expect(hub.projects.map(p => p.id)).toEqual(['p1'])
  expect(hub.ideas.map(i => i.id)).toEqual(['i2', 'i1'])
  expect(hub.notes.map(n => n.id)).toEqual(['n1'])
  expect(hub.boards.map(b => b.id)).toEqual(['b1'])
  expect(hub.docs).toEqual([])
})

it('lists what is coming up in date order, overdue first, within thirty days', async () => {
  await db.tasks.bulkAdd([
    { id: 'late', listId: 'l1', title: 'Late', areaId: 'yt', dueAt: now - 2 * DAY, sort: 1 },
    { id: 'soon', listId: 'l1', title: 'Soon', areaId: 'yt', dueAt: now + 3 * DAY, sort: 2 },
    { id: 'far', listId: 'l1', title: 'Far', areaId: 'yt', dueAt: now + 60 * DAY, sort: 3 },
    { id: 'someday', listId: 'l1', title: 'Someday', areaId: 'yt', sort: 4 },
  ])
  await db.calendarEvents.bulkAdd([
    { id: 'e1', workspaceId: 'ws', areaId: 'yt', title: 'Upload day', startAt: now + DAY, endAt: now + DAY + 3600000, allDay: false, recurrence: 'none', createdAt: 1, updatedAt: 1 },
    { id: 'e2', workspaceId: 'ws', areaId: 'home', title: 'Dinner', startAt: now + DAY, endAt: now + DAY + 3600000, allDay: false, recurrence: 'none', createdAt: 1, updatedAt: 1 },
    { id: 'e3', workspaceId: 'ws', areaId: 'yt', title: 'Past', startAt: now - 5 * DAY, endAt: now - 5 * DAY + 3600000, allDay: false, recurrence: 'none', createdAt: 1, updatedAt: 1 },
  ])
  const hub = await areaHubData('ws', 'yt', now)
  expect(hub.upcoming.map(u => `${u.kind}:${u.id}`)).toEqual(['task:late', 'event:e1', 'task:soon'])
  expect(hub.upcoming[0].overdue).toBe(true)
  expect(hub.upcoming[2].overdue).toBe(false)
  expect(hub.tasks.map(t => t.id)).toEqual(['late', 'soon', 'far', 'someday'])
})

it('does not show a category from another workspace', async () => {
  expect((await areaHubData('ws', 'other-ws-area', now)).area).toBeUndefined()
  expect((await areaHubData('ws', 'missing', now)).area).toBeUndefined()
})
