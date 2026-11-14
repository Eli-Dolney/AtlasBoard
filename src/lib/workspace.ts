import { db, type Workspace } from './db'
import { defaultAreaId, ensureLifeHub } from './lifeBootstrap'
import { ensurePlanner } from './planner'
import { seedStarterWorkspace } from './seed'

// Several workspaces can live in one database (home, work, a shared family
// space). One is active at a time; its id is remembered per browser.

export const DEFAULT_WORKSPACE_ID = 'default-ws'
const ACTIVE_KEY = 'atlas-workspace'
const CHANGE_EVENT = 'atlas-workspace-changed'

export function getActiveWorkspaceId(): string {
  try {
    return localStorage.getItem(ACTIVE_KEY) || DEFAULT_WORKSPACE_ID
  } catch {
    return DEFAULT_WORKSPACE_ID
  }
}

export function setActiveWorkspaceId(id: string) {
  try {
    localStorage.setItem(ACTIVE_KEY, id)
  } catch {
    /* storage may be unavailable */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: id }))
}

export function onActiveWorkspaceChange(listener: (id: string) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail)
  window.addEventListener(CHANGE_EVENT, handler)
  return () => window.removeEventListener(CHANGE_EVENT, handler)
}

export const listWorkspaces = () => db.workspaces.orderBy('name').toArray()

// Makes sure a workspace row and its defaults (areas, player profile,
// journals) exist. Safe to call on every switch.
export async function ensureWorkspaceReady(id: string, name = 'My Workspace') {
  const existing = await db.workspaces.get(id)
  if (!existing) await db.workspaces.put({ id, name, color: '#6366f1', icon: 'A', lastModified: Date.now() })
  else if (existing.icon === 'AB' || existing.icon === 'AH') await db.workspaces.update(id, { icon: 'A' })
  await ensureLifeHub(id)
  await ensurePlanner(id)
}

export async function createWorkspace(name: string, options: { starter?: boolean; icon?: string; color?: string } = {}) {
  const id = `ws-${crypto.randomUUID()}`
  await db.workspaces.put({ id, name: name.trim() || 'New workspace', icon: options.icon ?? '◆', color: options.color ?? '#6366f1', lastModified: Date.now() })
  await ensureLifeHub(id)
  await ensurePlanner(id)
  if (options.starter) await seedStarterWorkspace(id, `${id}-board`)
  else await db.boards.add({ id: `${id}-board`, workspaceId: id, areaId: defaultAreaId(id), title: 'First map', data: '', updatedAt: Date.now() })
  return id
}

export async function updateWorkspace(id: string, changes: Partial<Pick<Workspace, 'name' | 'icon' | 'color'>>) {
  await db.workspaces.update(id, { ...changes, lastModified: Date.now() })
}

export async function workspaceCounts(id: string) {
  const listIds = await db.lists.where('workspaceId').equals(id).primaryKeys()
  const [boards, tasks, notes, docs] = await Promise.all([
    db.boards.where('workspaceId').equals(id).count(),
    db.tasks.where('listId').anyOf(listIds).count(),
    db.notes.where('workspaceId').equals(id).count(),
    db.docs.where('workspaceId').equals(id).count(),
  ])
  return { boards, tasks, notes, docs }
}

// Removes a workspace and everything that belongs to it, including rows
// that only reach the workspace through a parent (tasks via lists, logs via
// habits, cells via tables). The last workspace cannot be deleted.
export async function deleteWorkspace(id: string) {
  if ((await db.workspaces.count()) <= 1) throw new Error('Keep at least one workspace. Create another before deleting this one.')
  await db.transaction('rw', db.tables, async () => {
    const listIds = await db.lists.where('workspaceId').equals(id).primaryKeys()
    const habitIds = await db.habits.where('workspaceId').equals(id).primaryKeys()
    const goalIds = await db.goals.where('workspaceId').equals(id).primaryKeys()
    const tableIds = await db.tableMetas.where('workspaceId').equals(id).primaryKeys()
    await db.tasks.where('listId').anyOf(listIds).delete()
    await db.taskStages.where('listId').anyOf(listIds).delete()
    await db.habitLogs.where('habitId').anyOf(habitIds).delete()
    await db.milestones.where('goalId').anyOf(goalIds).delete()
    await db.tableColumns.where('tableId').anyOf(tableIds).delete()
    await db.tableRows.where('tableId').anyOf(tableIds).delete()
    for (const table of db.tables) {
      if (!table.schema.indexes.some(index => index.name === 'workspaceId') && table.schema.primKey.name !== 'workspaceId') continue
      await table.where('workspaceId').equals(id).delete()
    }
    await db.workspaces.delete(id)
  })
  if (getActiveWorkspaceId() === id) {
    const next = (await db.workspaces.toCollection().first())?.id ?? DEFAULT_WORKSPACE_ID
    setActiveWorkspaceId(next)
  }
}
