import { expect, it } from 'vitest'
import { onDay } from './planning'
import type { SharedRecord } from './api'
it('calendar includes task deadlines and excludes the midnight after an event ends', () => {
  const day = new Date(2026, 8, 16)
  const task: SharedRecord = {
    id: 't',
    kind: 'task',
    revision: 1,
    data: { title: 'Upload', dueAt: '2026-09-16' },
  }
  expect(onDay(task, day)).toBe(true)
  const event: SharedRecord = {
    id: 'e',
    kind: 'event',
    revision: 1,
    data: {
      title: 'Shift',
      startAt: new Date(2026, 8, 16, 9).toISOString(),
      endAt: new Date(2026, 8, 17).toISOString(),
    },
  }
  expect(onDay(event, day)).toBe(true)
  expect(onDay(event, new Date(2026, 8, 17))).toBe(false)
  expect(onDay({ ...task, kind: 'list' }, day)).toBe(false)
})
