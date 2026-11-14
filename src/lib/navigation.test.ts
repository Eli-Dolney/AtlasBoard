import { afterEach, describe, expect, it } from 'vitest'
import { areaHash, itemHash, itemIdFromHash, openAtlasItem } from './navigation'

afterEach(() => {
  window.location.hash = ''
})

describe('cross-feature item navigation', () => {
  it('puts the target in the hash and reads it back for the right page only', () => {
    openAtlasItem('note', 'n1')
    expect(window.location.hash).toBe('#/notes/n1')
    expect(itemIdFromHash('note')).toBe('n1')
    expect(itemIdFromHash('doc')).toBeNull()
    expect(itemHash('task')).toBe('#/tasks')
    expect(itemHash('task', 't 1')).toBe('#/tasks/t%201')
    expect(areaHash('ws 1-area-daughter')).toBe('#/area/ws%201-area-daughter')
  })

  it('does not mistake sub-paths for item ids', () => {
    expect(itemIdFromHash('task', '#/tasks/list/l1')).toBeNull()
    expect(itemIdFromHash('task', '#/tasks')).toBeNull()
    expect(itemIdFromHash('task', '#/tasks/t1')).toBe('t1')
  })
})
