import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useAtlasItemSelection } from './itemSelection'
import { openAtlasItem } from './navigation'

afterEach(() => {
  window.location.hash = ''
})

describe('useAtlasItemSelection', () => {
  it('starts from the hash, follows jumps, and records local selections', async () => {
    window.location.hash = '#/docs/d1'
    const { result } = renderHook(() => useAtlasItemSelection('doc'))
    expect(result.current[0]).toBe('d1')

    await act(async () => {
      openAtlasItem('doc', 'd2')
      await new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }))
    })
    expect(result.current[0]).toBe('d2')

    act(() => result.current[1]('d3'))
    expect(result.current[0]).toBe('d3')
    expect(window.location.hash).toBe('#/docs/d3')

    act(() => result.current[1](null))
    expect(result.current[0]).toBeNull()
    expect(window.location.hash).toBe('#/docs')
  })

  it('ignores hashes for other pages', () => {
    window.location.hash = '#/notes/n1'
    const { result } = renderHook(() => useAtlasItemSelection('doc'))
    expect(result.current[0]).toBeNull()
  })
})
