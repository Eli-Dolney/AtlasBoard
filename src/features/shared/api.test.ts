import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
afterEach(() => vi.unstubAllGlobals())
describe('optional shared server', () => {
  it('treats a local SPA HTML response as unavailable instead of accepting it as project data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>Local app</html>', { status: 200 }))
    )
    await expect(api('/projects')).rejects.toThrow('Shared server is unavailable')
  })
  it('keeps valid shared server responses unchanged', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(JSON.stringify([{ id: 'p', name: 'Shared' }]), { status: 200 })
      )
    )
    expect(await api('/projects')).toEqual([{ id: 'p', name: 'Shared' }])
  })
})
