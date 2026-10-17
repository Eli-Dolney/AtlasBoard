import { beforeEach, expect, it } from 'vitest'
import { db } from './db'
import { ensureLifeHub } from './lifeBootstrap'
beforeEach(async () => {
  await db.areas.clear()
  await db.playerProfiles.clear()
})
it('initializing another workspace preserves personal areas and uses distinct IDs', async () => {
  await ensureLifeHub('default-ws')
  await ensureLifeHub('project-one')
  await ensureLifeHub('project-two')
  expect((await db.areas.get('area-personal'))?.workspaceId).toBe('default-ws')
  const areas = await db.areas.toArray()
  expect(areas).toHaveLength(12)
  expect(new Set(areas.map(a => a.id)).size).toBe(12)
  await ensureLifeHub('project-one')
  expect(await db.areas.count()).toBe(12)
})
