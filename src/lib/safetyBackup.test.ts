import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from './db'
import { createSafetyBackup, getSafetyBackupMeta, restoreLatestSafetyBackup } from './safetyBackup'

vi.mock('dexie-export-import', async importOriginal => ({
  ...await importOriginal<typeof import('dexie-export-import')>(),
  peakImportFile: vi.fn(async () => ({ data: { databaseVersion: 10 } })),
}))

describe('safety backups', () => {
  const responses = new Map<string, Response>()

  beforeEach(() => {
    responses.clear()
    localStorage.clear()
    vi.restoreAllMocks()
    vi.stubGlobal('caches', {
      open: vi.fn(async () => ({
        put: async (key: string, value: Response) => responses.set(key, value.clone()),
        match: async (key: string) => responses.get(key)?.clone(),
      })),
    })
  })

  it('keeps a browser rescue point and records when it was made', async () => {
    vi.spyOn(db, 'export').mockResolvedValue(new Blob(['original']))

    await createSafetyBackup('before-import')

    expect(getSafetyBackupMeta()?.reason).toBe('before-import')
    expect(responses.size).toBe(1)
  })

  it('restores the selected rescue point while preserving the current state as undo', async () => {
    vi.spyOn(db, 'export').mockResolvedValue(new Blob(['current']))
    const importSpy = vi.spyOn(db, 'import').mockResolvedValue(undefined)
    responses.set('/__atlas-safety/latest-backup.json', new Response('rescue'))

    await restoreLatestSafetyBackup()

    const restoredBlob = importSpy.mock.calls[0][0]
    expect(await restoredBlob.text()).toBe('rescue')
    expect(importSpy).toHaveBeenCalledWith(restoredBlob, {
      acceptVersionDiff: true,
      overwriteValues: true,
    })
    expect(responses.size).toBe(1)
  })
})
