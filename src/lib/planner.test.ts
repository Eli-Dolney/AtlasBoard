import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import {
  captureFromJournal,
  convertIdea,
  createJournalEntry,
  createTask,
  deleteLinkedItem,
  ensurePlanner,
  localDate,
  moveTask,
  saveDailyPlan,
  setTaskStatus,
  shiftDate,
  workspaceTasks,
} from './planner'
import { setTaskCompleted } from './life'
import { taskCalendarEntries } from './plannerCalendar'
import { searchService } from './search'
import { importWorkspaceBackup } from './safetyBackup'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.workspaces.add({ id: 'ws', name: 'Test', lastModified: 1 })
})

describe('connected personal planning', () => {
  it('upgrades a version 9 database without replacing existing content', async () => {
    await db.delete()
    const old = new Dexie('atlas-db')
    old.version(9).stores({
      workspaces: 'id, name, lastModified',
      boards: 'id, workspaceId, areaId, updatedAt',
      lists: 'id, workspaceId, sort',
      tasks:
        'id, listId, areaId, dueAt, scheduledStartAt, status, nodeId, nodeBoardId, [nodeBoardId+nodeId], sort',
      notes: 'id, workspaceId, areaId, createdAt, updatedAt',
      areas: 'id, workspaceId, sort, archived',
    })
    await old.open()
    const board = {
      id: 'board',
      workspaceId: 'ws',
      title: 'My canvas',
      data: '{"nodes":[{"id":"n1","data":{"label":"Keep me"}}]}',
      updatedAt: 1,
    }
    await old.table('boards').add(board)
    await old.table('tasks').add({
      id: 'old',
      listId: 'list',
      title: 'School form',
      sort: 2,
      nodeId: 'n1',
      nodeBoardId: 'board',
    })
    await old.table('notes').add({
      id: 'note',
      workspaceId: 'ws',
      title: 'Original',
      content: '<p>Keep this</p>',
      createdAt: 1,
      updatedAt: 1,
    })
    await old
      .table('areas')
      .add({ id: 'family', workspaceId: 'ws', name: 'Family', color: '#fff', icon: 'F', sort: 1 })
    old.close()
    await db.open()
    expect(await db.boards.get('board')).toEqual(board)
    expect((await db.tasks.get('old'))?.nodeBoardId).toBe('board')
    expect((await db.notes.get('note'))?.content).toBe('<p>Keep this</p>')
    expect((await db.areas.get('family'))?.name).toBe('Family')
    expect(await db.projects.count()).toBe(0)
  })
  it('captures unscheduled tasks and isolates workspaces', async () => {
    const id = await createTask('ws', 'Video idea')
    await createTask('other', 'Private')
    expect((await workspaceTasks('ws')).map(t => t.id)).toEqual([id])
    expect(await db.tasks.get(id)).toMatchObject({ title: 'Video idea', listId: 'inbox-ws' })
    expect((await db.tasks.get(id))?.dueAt).toBeUndefined()
    expect((await db.tasks.get(id))?.scheduledStartAt).toBeUndefined()
    await expect(createTask('ws', 'Wrong list', { listId: 'inbox-other' })).rejects.toThrow(
      'another workspace'
    )
  })
  it('stores ordered unique priorities by local date without changing schedules', async () => {
    const a = await createTask('ws', 'A', { dueAt: 50, scheduledStartAt: 10 }),
      b = await createTask('ws', 'B')
    await saveDailyPlan('ws', '2026-10-08', [b, a])
    expect((await db.dailyPlans.get('ws:2026-10-08'))?.taskIds).toEqual([b, a])
    expect(await db.tasks.get(a)).toMatchObject({ dueAt: 50, scheduledStartAt: 10 })
    await expect(saveDailyPlan('ws', '2026-10-08', [a, a])).rejects.toThrow('different')
    await expect(saveDailyPlan('ws', '2026-02-30', [a])).rejects.toThrow('valid date')
    const other = await createTask('other', 'Other')
    await expect(saveDailyPlan('ws', '2026-10-08', [other])).rejects.toThrow('workspace')
    expect(await db.dailyPlans.get('ws:2026-10-09')).toBeUndefined()
    await setTaskCompleted(a, 'ws', true)
    expect((await db.dailyPlans.get('ws:2026-10-08'))?.taskIds).toContain(a)
  })
  it('handles local date boundaries using calendar arithmetic', () => {
    expect(localDate(new Date(2026, 9, 7, 23, 59))).toBe('2026-10-07')
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDate('2026-03-08', 1)).toBe('2026-03-09')
    expect(shiftDate('2026-11-01', -1)).toBe('2026-10-31')
  })
  it('maps custom stages to completion and clears incompatible stages when moving lists', async () => {
    const id = await createTask('ws', 'Publish')
    await db.taskStages.bulkAdd([
      { id: 'edit', listId: 'inbox-ws', title: 'Editing', status: 'in-progress', sort: 0 },
      { id: 'published', listId: 'inbox-ws', title: 'Published', status: 'done', sort: 1 },
    ])
    await setTaskStatus(id, 'in-progress', 'edit')
    await setTaskCompleted(id, 'ws', true)
    expect(await db.tasks.get(id)).toMatchObject({ stageId: 'published', status: 'done' })
    await db.lists.add({ id: 'new', workspaceId: 'ws', title: 'New', sort: 1 })
    await moveTask(id, 'new')
    expect((await db.tasks.get(id))?.stageId).toBeUndefined()
    await setTaskCompleted(id, 'other', false)
    expect((await db.tasks.get(id))?.status).toBe('done')
  })
  it('keeps separate deadline and work-block calendar entries', async () => {
    const id = await createTask('ws', 'Print', { dueAt: 200, scheduledStartAt: 100 })
    const entries = taskCalendarEntries([(await db.tasks.get(id))!])
    expect(entries.map(e => [e.occurrenceKind, e.occurrenceAt])).toEqual([
      ['deadline', 200],
      ['work', 100],
    ])
    expect(new Set(entries.map(e => e.id)).size).toBe(1)
  })
  it('converts ideas once while preserving their notes and links', async () => {
    await db.ideas.add({
      id: 'idea',
      workspaceId: 'ws',
      title: 'Mod concept',
      content: 'Original notes',
      tags: ['minecraft'],
      createdAt: 1,
      updatedAt: 1,
    })
    const task = await convertIdea('idea', 'task'),
      project = await convertIdea('idea', 'project')
    expect(await convertIdea('idea', 'task')).toBe(task)
    expect(await convertIdea('idea', 'project')).toBe(project)
    expect(await db.ideas.get('idea')).toMatchObject({
      content: 'Original notes',
      linkedTaskId: task,
      linkedProjectId: project,
    })
    expect((await db.projects.get(project))?.description).toBe('Original notes')
  })
  it('creates three journals idempotently and snapshots template content', async () => {
    await Promise.all([ensurePlanner('ws'), ensurePlanner('ws')])
    expect(await db.journals.count()).toBe(3)
    const first = await createJournalEntry('ws', 'journal-ws', '2026-10-07', 'nightly-ws')
    await db.journalTemplates.update('nightly-ws', { content: '<p>New prompt</p>' })
    const second = await createJournalEntry('ws', 'journal-ws', '2026-10-07', 'nightly-ws')
    expect((await db.journalEntries.get(first))?.content).toContain('Nightly dump')
    expect((await db.journalEntries.get(second))?.content).toBe('<p>New prompt</p>')
    const task = await captureFromJournal(first, 'School forms', 'task'),
      idea = await captureFromJournal(first, 'Build a game', 'idea')
    expect(await db.journalEntries.get(first)).toMatchObject({
      linkedTaskIds: [task],
      linkedIdeaIds: [idea],
    })
    expect((await db.journalEntries.get(first))?.content).toContain('Nightly dump')
  })
  it('removes deleted item references but retains related writing', async () => {
    await ensurePlanner('ws')
    const entry = await createJournalEntry('ws', 'journal-ws', '2026-10-07')
    const task = await captureFromJournal(entry, 'Task', 'task')
    await saveDailyPlan('ws', '2026-10-08', [task])
    await db.boards.add({
      id: 'b',
      workspaceId: 'ws',
      title: 'Board',
      updatedAt: 1,
      data: JSON.stringify({
        nodes: [{ id: 'n', data: { label: 'Keep text', linkedTaskId: task } }],
      }),
    })
    await db.journalEntries.update(entry, { content: '<p>Keep writing</p>' })
    await deleteLinkedItem('task', task)
    expect((await db.dailyPlans.get('ws:2026-10-08'))?.taskIds).toEqual([])
    expect(await db.journalEntries.get(entry)).toMatchObject({
      content: '<p>Keep writing</p>',
      linkedTaskIds: [],
    })
    expect(JSON.parse((await db.boards.get('b'))!.data).nodes[0].data).toEqual({
      label: 'Keep text',
    })
  })
  it('searches project descriptions, idea notes, and journal writing', async () => {
    await ensurePlanner('ws')
    const entry = await createJournalEntry('ws', 'dream-ws', '2026-10-07')
    await db.journalEntries.update(entry, { content: '<p>Flying dragon</p>' })
    await db.ideas.add({
      id: 'i',
      workspaceId: 'ws',
      title: 'Dragon game',
      content: 'A flying adventure',
      tags: [],
      createdAt: 1,
      updatedAt: 1,
    })
    await convertIdea('i', 'project')
    await searchService.reindex()
    expect(new Set((await searchService.search('dragon')).map(r => r.type))).toEqual(
      new Set(['journal', 'idea', 'project'])
    )
  })
  it('round-trips all new planner data through backup and restore', async () => {
    await ensurePlanner('ws')
    const entry = await createJournalEntry('ws', 'dream-ws', '2026-10-07')
    const task = await captureFromJournal(entry, 'Dream project', 'task')
    await saveDailyPlan('ws', '2026-10-08', [task])
    await db.taskStages.add({
      id: 's',
      listId: 'inbox-ws',
      title: 'Research',
      status: 'in-progress',
      sort: 1,
    })
    const blob = await db.export()
    await db.tasks.clear()
    await db.journalEntries.clear()
    await db.dailyPlans.clear()
    await importWorkspaceBackup(blob)
    expect((await db.journalEntries.get(entry))?.linkedTaskIds).toEqual([task])
    expect((await db.dailyPlans.get('ws:2026-10-08'))?.taskIds).toEqual([task])
    expect((await db.taskStages.get('s'))?.title).toBe('Research')
  })
})

describe('backup compatibility and atomicity', () => {
  const blobJSON = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = reject
      reader.readAsText(blob)
    })
  it('accepts a previous-version backup and initializes journals after restore', async () => {
    await createTask('ws', 'Keep my older task')
    const json = JSON.parse(await blobJSON(await db.export()))
    json.data.databaseVersion = 9
    const added = new Set([
      'projects',
      'ideas',
      'journals',
      'journalTemplates',
      'journalEntries',
      'dailyPlans',
      'taskStages',
      'focusTimers',
    ])
    json.data.tables = json.data.tables.filter((table: { name: string }) => !added.has(table.name))
    json.data.data = json.data.data.filter(
      (table: { tableName: string }) => !added.has(table.tableName)
    )
    await importWorkspaceBackup(new Blob([JSON.stringify(json)]))
    expect((await workspaceTasks('ws'))[0].title).toBe('Keep my older task')
    expect(await db.journals.count()).toBe(3)
  })
  it('rolls back if import fails after clearing, and rejects future backups before clearing', async () => {
    await createTask('ws', 'Keep me safe')
    const json = JSON.parse(await blobJSON(await db.export()))
    json.data.databaseVersion = 100
    await expect(importWorkspaceBackup(new Blob([JSON.stringify(json)]))).rejects.toThrow(
      'newer Atlas'
    )
    expect(await db.tasks.count()).toBe(1)
    json.data.databaseVersion = 10
    json.data.databaseName = 'wrong-database'
    await expect(importWorkspaceBackup(new Blob([JSON.stringify(json)]))).rejects.toThrow()
    expect((await workspaceTasks('ws'))[0].title).toBe('Keep me safe')
  })
})
