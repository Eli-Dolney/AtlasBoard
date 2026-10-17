import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatBytes, getStorageStatus, requestPersistentStorage } from './storage'

describe('persistent storage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks the browser to persist when not already persisted', async () => {
    const persist = vi.fn(async () => true)
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist } })
    expect(await requestPersistentStorage()).toBe(true)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('does not ask again when already persisted', async () => {
    const persist = vi.fn(async () => true)
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, persist } })
    expect(await requestPersistentStorage()).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('reports null when the Storage API is missing', async () => {
    vi.stubGlobal('navigator', {})
    expect(await requestPersistentStorage()).toBeNull()
    expect(await getStorageStatus()).toEqual({ persisted: null })
  })

  it('reports usage and quota', async () => {
    vi.stubGlobal('navigator', {
      storage: { persisted: async () => true, estimate: async () => ({ usage: 2048, quota: 1_073_741_824 }) },
    })
    expect(await getStorageStatus()).toEqual({ persisted: true, usage: 2048, quota: 1_073_741_824 })
  })

  it('formats byte counts', () => {
    expect(formatBytes(undefined)).toBe('—')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(1_073_741_824)).toBe('1.0 GB')
  })
})
