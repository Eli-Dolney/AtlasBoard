import { beforeEach, describe, expect, it } from 'vitest'
import { db, type Area } from './db'
import { describeLink, extractUrl, parseAreaTag, parseCapture, parseTrailingDate, safeUrl, saveCapture } from './capture'
import { convertIdea, localDate } from './planner'
import { searchService } from './search'

const areas: Area[] = [
  { id: 'a-you', workspaceId: 'ws', name: 'YouTube', color: '#f00', icon: '▶️', sort: 0 },
  { id: 'a-ai', workspaceId: 'ws', name: 'AI Projects', color: '#0f0', icon: '🤖', sort: 1 },
  { id: 'a-old', workspaceId: 'ws', name: 'Archive me', color: '#00f', icon: '•', sort: 2, archived: true },
]
// Wednesday 14 January 2026, local time.
const now = new Date(2026, 0, 14, 10)

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.workspaces.add({ id: 'ws', name: 'Test', lastModified: 1 })
})

describe('reading a captured line', () => {
  it('pulls out a web link and leaves the words', () => {
    expect(extractUrl('https://youtu.be/abc123')).toEqual({ url: 'https://youtu.be/abc123', rest: '' })
    expect(extractUrl('Thumbnail idea https://www.youtube.com/watch?v=1 for later')).toEqual({
      url: 'https://www.youtube.com/watch?v=1',
      rest: 'Thumbnail idea for later',
    })
    expect(extractUrl('see (https://example.com/page).').url).toBe('https://example.com/page')
    expect(extractUrl('javascript:alert(1) and ftp://files.example.com')).toEqual({ rest: 'javascript:alert(1) and ftp://files.example.com' })
    expect(safeUrl('javascript:alert(1)')).toBeUndefined()
    expect(safeUrl(' https://claude.ai/chat/1 ')).toBe('https://claude.ai/chat/1')
  })

  it('names links from their address', () => {
    expect(describeLink('https://www.youtube.com/watch?v=1').kind).toBe('youtube')
    expect(describeLink('https://youtu.be/1').label).toBe('YouTube video')
    expect(describeLink('https://chatgpt.com/c/1').label).toBe('ChatGPT chat')
    expect(describeLink('https://chat.openai.com/c/1').kind).toBe('chatgpt')
    expect(describeLink('https://claude.ai/chat/1').label).toBe('Claude chat')
    expect(describeLink('https://notyoutube.com/x').kind).toBe('link')
    expect(describeLink('https://www.example.com/a').label).toBe('example.com')
  })

  it('understands dates written at the end', () => {
    expect(parseTrailingDate('Call dentist tomorrow', now)).toEqual({ date: '2026-01-15', rest: 'Call dentist' })
    expect(parseTrailingDate('Pay rent today', now).date).toBe('2026-01-14')
    expect(parseTrailingDate('Film intro friday', now).date).toBe('2026-01-16')
    expect(parseTrailingDate('Review wednesday', now).date).toBe('2026-01-21')
    expect(parseTrailingDate('Trip next friday', now).date).toBe('2026-01-23')
    expect(parseTrailingDate('Plan next monday', now).date).toBe('2026-01-19')
    expect(parseTrailingDate('Follow up in 3 days', now).date).toBe('2026-01-17')
    expect(parseTrailingDate('tomorrow is another day', now)).toEqual({ rest: 'tomorrow is another day' })
  })

  it('matches #category by name prefix and keeps unknown tags', () => {
    expect(parseAreaTag('Script outline #you', areas)).toEqual({ areaId: 'a-you', rest: 'Script outline' })
    expect(parseAreaTag('#ai Agent idea', areas)).toEqual({ areaId: 'a-ai', rest: 'Agent idea' })
    expect(parseAreaTag('Fix issue #42', areas)).toEqual({ rest: 'Fix issue #42' })
    expect(parseAreaTag('Old thing #archive', areas).areaId).toBeUndefined()
  })

  it('combines link, category and date, and only reads dates when asked', () => {
    expect(parseCapture('Watch this https://youtu.be/1 #you tomorrow', areas, { dates: true, now })).toEqual({
      title: 'Watch this',
      url: 'https://youtu.be/1',
      areaId: 'a-you',
      date: '2026-01-15',
    })
    expect(parseCapture('What I learned today', areas).title).toBe('What I learned today')
    expect(parseCapture('https://claude.ai/chat/1', areas).title).toBe('Claude chat')
  })
})

describe('saving a capture', () => {
  it('puts a task in the Inbox with its area, date and link', async () => {
    const result = await saveCapture('ws', { type: 'task', title: ' Call dentist ', areaId: 'a-you', date: '2026-01-15', url: 'https://example.com/x' })
    const task = await db.tasks.get(result.id)
    expect(result.where).toBe('Inbox')
    expect(task).toMatchObject({ title: 'Call dentist', listId: 'inbox-ws', areaId: 'a-you', url: 'https://example.com/x', status: 'not-started' })
    expect(localDate(new Date(task!.dueAt!))).toBe('2026-01-15')
  })

  it('uses the project task list, creating it once', async () => {
    await db.projects.add({ id: 'p1', workspaceId: 'ws', title: 'Channel relaunch', description: '', areaId: 'a-you', tags: [], status: 'active', createdAt: 1, updatedAt: 1 })
    const first = await saveCapture('ws', { type: 'task', title: 'Draft script', projectId: 'p1' })
    const second = await saveCapture('ws', { type: 'task', title: 'Record', projectId: 'p1' })
    const lists = await db.lists.filter(l => l.projectId === 'p1').toArray()
    expect(lists).toHaveLength(1)
    expect(lists[0]).toMatchObject({ title: 'Channel relaunch tasks', areaId: 'a-you' })
    expect((await db.tasks.get(first.id))?.listId).toBe(lists[0].id)
    expect((await db.tasks.get(second.id))?.listId).toBe(lists[0].id)
    expect(first.where).toBe('Channel relaunch tasks')
    await db.projects.add({ id: 'p2', workspaceId: 'other', title: 'Elsewhere', description: '', tags: [], status: 'active', createdAt: 1, updatedAt: 1 })
    await expect(saveCapture('ws', { type: 'task', title: 'Nope', projectId: 'p2' })).rejects.toThrow()
    expect(await db.tasks.count()).toBe(2)
  })

  it('saves a link-only idea with a readable title and keeps the link through conversion and search', async () => {
    const result = await saveCapture('ws', { type: 'idea', title: '', url: 'https://chatgpt.com/c/abc', areaId: 'a-ai' })
    expect(await db.ideas.get(result.id)).toMatchObject({ title: 'ChatGPT chat', url: 'https://chatgpt.com/c/abc', areaId: 'a-ai', tags: [], content: '' })
    const taskId = await convertIdea(result.id, 'task')
    expect((await db.tasks.get(taskId))?.url).toBe('https://chatgpt.com/c/abc')
    await searchService.reindex()
    expect((await searchService.search('chatgpt', { types: ['idea'] })).map(r => r.itemId)).toContain(result.id)
  })

  it('drops links that are not http(s) and refuses an empty capture', async () => {
    const result = await saveCapture('ws', { type: 'idea', title: 'Careful', url: 'javascript:alert(1)' })
    expect((await db.ideas.get(result.id))?.url).toBeUndefined()
    await expect(saveCapture('ws', { type: 'task', title: '   ' })).rejects.toThrow('Type something')
  })

  it('writes a note with an escaped link inside its project', async () => {
    await db.projects.add({ id: 'p1', workspaceId: 'ws', title: 'Research', description: '', tags: [], status: 'active', createdAt: 1, updatedAt: 1 })
    const result = await saveCapture('ws', { type: 'note', title: 'Reference', projectId: 'p1', url: 'https://example.com/?a=1&b=2"><script>' })
    const note = await db.notes.get(result.id)
    expect(note).toMatchObject({ title: 'Reference', projectId: 'p1' })
    expect(note!.content).toBe('<p><a href="https://example.com/?a=1&amp;b=2">https://example.com/?a=1&amp;b=2</a></p>')
    expect(result.where).toBe('Research')
  })

  it('creates an all-day event on the chosen day, or today', async () => {
    const dated = await saveCapture('ws', { type: 'event', title: 'Recital', date: '2026-02-03', areaId: 'a-you' })
    const event = await db.calendarEvents.get(dated.id)
    expect(event).toMatchObject({ title: 'Recital', allDay: true, areaId: 'a-you', recurrence: 'none' })
    expect(localDate(new Date(event!.startAt))).toBe('2026-02-03')
    expect(localDate(new Date(event!.endAt))).toBe('2026-02-03')
    const undated = await saveCapture('ws', { type: 'event', title: 'Sometime' })
    const fallback = await db.calendarEvents.get(undated.id)
    expect(localDate(new Date(fallback!.startAt))).toBe(localDate())
    expect(fallback!.areaId).toBe('ws-area-personal')
  })
})
