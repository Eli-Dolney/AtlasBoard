import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import {
  configureFocus,
  ensureFocusTimer,
  finishFocus,
  remainingTime,
  toggleFocus,
} from './focusTimer'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await ensureFocusTimer('ws')
})
const start = new Date(2026, 9, 7, 20).getTime()
describe('persistent focus clock', () => {
  it('uses elapsed wall time across reloads and records completion exactly once', async () => {
    await configureFocus('ws', 'work', 25)
    await toggleFocus('ws', start)
    db.close()
    await db.open()
    expect(remainingTime((await db.focusTimers.get('ws'))!, start + 10 * 60_000)).toBe(15 * 60_000)
    await Promise.all([
      finishFocus('ws', false, start + 30 * 60_000),
      finishFocus('ws', false, start + 30 * 60_000),
    ])
    const sessions = await db.focusSessions.toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({
      duration: 25,
      completedAt: start + 25 * 60_000,
      outcome: 'completed',
      type: 'work',
    })
    expect(await db.focusTimers.get('ws')).toMatchObject({
      mode: 'break',
      remainingMs: 5 * 60_000,
      deadline: undefined,
    })
  })
  it('excludes paused time and logs only actual time when ended early', async () => {
    await toggleFocus('ws', start)
    await toggleFocus('ws', start + 5 * 60_000)
    expect(remainingTime((await db.focusTimers.get('ws'))!, start + 60 * 60_000)).toBe(20 * 60_000)
    await toggleFocus('ws', start + 60 * 60_000)
    await finishFocus('ws', true, start + 63 * 60_000)
    expect((await db.focusSessions.toArray())[0]).toMatchObject({ duration: 8, outcome: 'partial' })
  })
  it('does not log a skipped, unstarted session and keeps break stats separate', async () => {
    await finishFocus('ws', true, start)
    expect(await db.focusSessions.count()).toBe(0)
    await configureFocus('ws', 'break', 5)
    await toggleFocus('ws', start)
    await finishFocus('ws', false, start + 5 * 60_000)
    expect((await db.focusSessions.toArray())[0]).toMatchObject({ duration: 5, type: 'break' })
  })
  it('keeps settings and sessions scoped to each workspace', async () => {
    await ensureFocusTimer('other')
    await configureFocus('other', 'work', 50)
    expect((await db.focusTimers.get('ws'))?.workMinutes).toBe(25)
    expect((await db.focusTimers.get('other'))?.workMinutes).toBe(50)
    await toggleFocus('ws', start)
    await expect(configureFocus('ws', 'work', 90)).rejects.toThrow('End your current session')
  })
})
