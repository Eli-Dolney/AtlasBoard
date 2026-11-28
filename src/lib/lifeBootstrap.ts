import { db, type Area } from './db'

export const DEFAULT_AREAS: Area[] = [
  { id: 'area-personal', workspaceId: 'default-ws', name: 'Personal', color: '#8b5cf6', icon: '👤', sort: 0 },
  { id: 'area-family', workspaceId: 'default-ws', name: 'Family', color: '#ec4899', icon: '👨‍👧', sort: 1 },
  { id: 'area-work', workspaceId: 'default-ws', name: 'Work', color: '#3b82f6', icon: '💼', sort: 2 },
  { id: 'area-youtube', workspaceId: 'default-ws', name: 'YouTube', color: '#ef4444', icon: '▶️', sort: 3 },
  { id: 'area-daughter', workspaceId: 'default-ws', name: 'Daughter', color: '#f59e0b', icon: '🌸', sort: 4 },
  { id: 'area-ai-projects', workspaceId: 'default-ws', name: 'AI Projects', color: '#14b8a6', icon: '🤖', sort: 5 },
]

// Bump when DEFAULT_AREAS gains entries that existing workspaces should receive once.
const AREA_SEED = 2
// Defaults added after the first release, with the seed version that introduced them.
const TOP_UP_SLUGS: Record<string, number> = { 'area-daughter': 2, 'area-ai-projects': 2 }

// Default areas keep their plain id in the first workspace and are prefixed
// with the workspace id everywhere else, so ids never collide.
export const areaIdFor = (workspaceId: string, slug: string) =>
  workspaceId === 'default-ws' ? slug : `${workspaceId}-${slug}`

// The area new items fall back to when no category is chosen.
export const defaultAreaId = (workspaceId: string) => areaIdFor(workspaceId, 'area-personal')

// A default category's id in this workspace, if it still exists and is in use.
export async function presentDefaultAreaId(workspaceId: string, slug: string) {
  const area = await db.areas.get(areaIdFor(workspaceId, slug))
  return area && area.workspaceId === workspaceId && !area.archived ? area.id : undefined
}

const forWorkspace = (area: Area, workspaceId: string): Area => ({ ...area, id: areaIdFor(workspaceId, area.id), workspaceId })

export async function ensureLifeHub(workspaceId: string) {
  await db.transaction('rw', [db.areas, db.workspaces, db.playerProfiles], async () => {
    const existing = await db.areas.where('workspaceId').equals(workspaceId).toArray()
    const workspace = await db.workspaces.get(workspaceId)
    if (!existing.length) {
      await db.areas.bulkPut(DEFAULT_AREAS.map(a => forWorkspace(a, workspaceId)))
      if (workspace) await db.workspaces.update(workspaceId, { areaSeed: AREA_SEED })
    } else {
      const personal = await db.areas.get('area-personal')
      if (personal?.workspaceId === workspaceId && personal.name === 'Personal' && personal.icon === '✨') await db.areas.update(personal.id, { icon: '👤' })
      // One-time top-up of newer defaults. It runs once per workspace, so a
      // category archived or renamed afterwards is never brought back.
      const seeded = workspace?.areaSeed ?? 1
      if (workspace && seeded < AREA_SEED) {
        const names = new Set(existing.map(a => a.name.trim().toLowerCase()))
        for (const area of DEFAULT_AREAS) {
          if (!((TOP_UP_SLUGS[area.id] ?? 0) > seeded)) continue
          const next = forWorkspace(area, workspaceId)
          if (names.has(next.name.toLowerCase()) || (await db.areas.get(next.id))) continue
          await db.areas.add(next)
        }
        await db.workspaces.update(workspaceId, { areaSeed: AREA_SEED })
      }
    }
    const profile = await db.playerProfiles.where('workspaceId').equals(workspaceId).first()
    if (!profile) await db.playerProfiles.put({ id: `player-${workspaceId}`, workspaceId, lifetimeXp: 0, rewardsEnabled: true, animationsEnabled: true, soundsEnabled: false, streaksEnabled: true, showXp: true, updatedAt: Date.now() })
  })
}
