import { describe, expect, it } from 'vitest'
import { ROUTES, routeFromHash } from './routes'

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
})
