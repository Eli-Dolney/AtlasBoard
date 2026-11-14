import { beforeEach, expect, it } from 'vitest'
import { db } from './db'
import { areaIdFor, defaultAreaId, ensureLifeHub } from './lifeBootstrap'

const workspace = (id: string, areaSeed?: number) => db.workspaces.put({ id, name: id, lastModified: 1, areaSeed })
const legacyAreas = (workspaceId: string) =>
  db.areas.bulkPut(
    ['personal', 'family', 'work', 'youtube'].map((slug, sort) => ({ id: areaIdFor(workspaceId, `area-${slug}`), workspaceId, name: slug, color: '#000', icon: '•', sort }))
  )

beforeEach(async () => {
  await db.areas.clear()
  await db.playerProfiles.clear()
  await db.workspaces.clear()
})

it('initializing another workspace preserves personal areas and uses distinct IDs', async () => {
  await ensureLifeHub('default-ws')
  await ensureLifeHub('project-one')
  await ensureLifeHub('project-two')
  expect((await db.areas.get('area-personal'))?.workspaceId).toBe('default-ws')
  const areas = await db.areas.toArray()
  expect(areas).toHaveLength(18)
  expect(new Set(areas.map(a => a.id)).size).toBe(18)
  await ensureLifeHub('project-one')
  expect(await db.areas.count()).toBe(18)
})

it('builds default area ids per workspace', () => {
  expect(defaultAreaId('default-ws')).toBe('area-personal')
  expect(defaultAreaId('ws-1')).toBe('ws-1-area-personal')
  expect(areaIdFor('ws-1', 'area-daughter')).toBe('ws-1-area-daughter')
})

it('a fresh workspace gets Daughter and AI Projects and is marked as seeded', async () => {
  await workspace('default-ws')
  await ensureLifeHub('default-ws')
  expect((await db.areas.get('area-daughter'))?.name).toBe('Daughter')
  expect((await db.areas.get('area-ai-projects'))?.name).toBe('AI Projects')
  expect((await db.workspaces.get('default-ws'))?.areaSeed).toBe(2)
})

it('an existing workspace gains the new areas exactly once', async () => {
  await workspace('ws-1')
  await legacyAreas('ws-1')
  await ensureLifeHub('ws-1')
  expect(await db.areas.where('workspaceId').equals('ws-1').count()).toBe(6)
  expect((await db.areas.get('ws-1-area-daughter'))?.workspaceId).toBe('ws-1')
  await db.areas.delete('ws-1-area-daughter')
  await ensureLifeHub('ws-1')
  expect(await db.areas.get('ws-1-area-daughter')).toBeUndefined()
})

it('keeps an archived default archived and does not duplicate a same-named category', async () => {
  await workspace('default-ws')
  await legacyAreas('default-ws')
  await db.areas.put({ id: 'area-ai-projects', workspaceId: 'default-ws', name: 'Old AI', color: '#000', icon: '•', sort: 9, archived: true })
  await db.areas.put({ id: 'custom', workspaceId: 'default-ws', name: 'daughter', color: '#000', icon: '•', sort: 10 })
  await ensureLifeHub('default-ws')
  expect((await db.areas.get('area-ai-projects'))?.archived).toBe(true)
  expect(await db.areas.get('area-daughter')).toBeUndefined()
  expect(await db.areas.where('workspaceId').equals('default-ws').count()).toBe(6)
})
