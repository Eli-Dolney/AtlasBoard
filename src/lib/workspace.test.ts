import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { createTask } from './planner'
import { isWorkspaceEmpty } from './seed'
import { createWorkspace, deleteWorkspace, ensureWorkspaceReady, getActiveWorkspaceId, setActiveWorkspaceId, workspaceCounts } from './workspace'

beforeEach(async () => {
  await db.delete()
  await db.open()
  localStorage.clear()
})

describe('workspaces', () => {
  it('defaults to the first workspace and remembers a switch', () => {
    expect(getActiveWorkspaceId()).toBe('default-ws')
    setActiveWorkspaceId('ws-2')
    expect(getActiveWorkspaceId()).toBe('ws-2')
  })

  it('creates a workspace with its own areas, journals, and a first map', async () => {
    const id = await createWorkspace('Work')
    expect((await db.workspaces.get(id))?.name).toBe('Work')
    expect(await db.areas.where('workspaceId').equals(id).count()).toBe(6)
    expect(await db.journals.where('workspaceId').equals(id).count()).toBe(3)
    expect(await db.boards.where('workspaceId').equals(id).count()).toBe(1)
    expect(await workspaceCounts(id)).toEqual({ boards: 1, tasks: 0, notes: 0, docs: 0 })
    const starter = await createWorkspace('Play', { starter: true })
    expect((await workspaceCounts(starter)).tasks).toBeGreaterThan(0)
    expect((await db.workspaces.get(starter))?.name).toBe('Play') // seed does not rename it
  })

  it('judges emptiness per workspace, not across the database', async () => {
    await ensureWorkspaceReady('default-ws')
    await createTask('default-ws', 'Only here')
    const other = await createWorkspace('Other')
    expect(await isWorkspaceEmpty(other)).toBe(true)
    expect(await isWorkspaceEmpty('default-ws')).toBe(false)
  })

  it('deletes a workspace with everything nested under it, but never the last one', async () => {
    await ensureWorkspaceReady('default-ws')
    const id = await createWorkspace('Temp')
    await createTask(id, 'Task in temp')
    await db.habits.add({ id: 'h', workspaceId: id, title: 'Walk', frequency: 'daily', timeOfDay: 'anytime', color: '#0f0', createdAt: 1 })
    await db.habitLogs.add({ id: 'hl', habitId: 'h', date: '2026-01-01', completed: true })
    await db.tableMetas.add({ id: 't', workspaceId: id, name: 'T', createdAt: 1 })
    await db.tableRows.add({ id: 'r', tableId: 't', sort: 1, cells: {} })
    setActiveWorkspaceId(id)
    await deleteWorkspace(id)
    expect(await db.workspaces.get(id)).toBeUndefined()
    expect(await db.tasks.count()).toBe(0)
    expect(await db.habitLogs.count()).toBe(0)
    expect(await db.tableRows.count()).toBe(0)
    expect(await db.areas.where('workspaceId').equals(id).count()).toBe(0)
    expect(getActiveWorkspaceId()).toBe('default-ws')
    await expect(deleteWorkspace('default-ws')).rejects.toThrow(/at least one/)
  })
})
