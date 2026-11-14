import { describe, expect, it } from 'vitest'
import { ROUTES, hashFor, parseHash, replaceHash, routeFromHash } from './routes'

describe('routes', () => {
  it('maps hashes to pages, with nested paths and a Today fallback', () => {
    expect(routeFromHash('#/tasks')).toBe('tasks')
    expect(routeFromHash('#/tasks/abc')).toBe('tasks')
    expect(routeFromHash('#tables')).toBe('tables')
    expect(routeFromHash('#/review')).toBe('review')
    expect(routeFromHash('')).toBe('dashboard')
    expect(routeFromHash('#/nonsense')).toBe('dashboard')
  })

  it('has a title for every page', () => {
    for (const title of Object.values(ROUTES)) expect(title.length).toBeGreaterThan(0)
  })

  it('carries item ids and sub-paths in the hash', () => {
    expect(parseHash('#/docs/abc')).toEqual({ route: 'docs', params: ['abc'] })
    expect(parseHash('#/tasks/list/l%201')).toEqual({ route: 'tasks', params: ['list', 'l 1'] })
    expect(parseHash('#/mind/b1/node/n2')).toEqual({ route: 'mind', params: ['b1', 'node', 'n2'] })
    expect(parseHash('#/nonsense/x')).toEqual({ route: 'dashboard', params: [] })
    expect(parseHash('#/area/area-youtube')).toEqual({ route: 'area', params: ['area-youtube'] })
    expect(routeFromHash('#/categories')).toBe('categories')
    expect(hashFor('tasks', 'list', 'l 1')).toBe('#/tasks/list/l%201')
    expect(hashFor('docs', undefined)).toBe('#/docs')
    window.location.hash = '#/docs'
    replaceHash('#/docs/abc')
    expect(window.location.hash).toBe('#/docs/abc')
    window.location.hash = ''
  })
})
