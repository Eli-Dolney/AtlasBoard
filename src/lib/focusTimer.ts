import { db, type FocusTimerState } from './db'
import { awardOnce } from './life'

export const remainingTime = (timer: FocusTimerState, now = Date.now()) =>
  Math.max(0, timer.deadline === undefined ? timer.remainingMs : timer.deadline - now)
export async function ensureFocusTimer(workspaceId: string) {
  await db.transaction('rw', db.focusTimers, async () => {
    if (!(await db.focusTimers.get(workspaceId)))
      await db.focusTimers.add({
        id: workspaceId,
        workspaceId,
        sessionId: crypto.randomUUID(),
        mode: 'work',
        durationMinutes: 25,
        remainingMs: 25 * 60_000,
        workMinutes: 25,
        breakMinutes: 5,
        dailyGoalMinutes: 120,
      })
  })
}
export async function finishFocus(workspaceId: string, partial = false, now = Date.now()) {
  let completedId: string | undefined
  await db.transaction('rw', [db.focusTimers, db.focusSessions, db.tasks], async () => {
    const timer = await db.focusTimers.get(workspaceId)
    if (
      !timer ||
      !timer.startedAt ||
      (!partial && (timer.deadline === undefined || timer.deadline > now))
    )
      return
    const remaining = remainingTime(timer, now)
    const elapsed = Math.max(0, timer.durationMinutes * 60_000 - remaining)
    const completedAt = timer.deadline !== undefined && timer.deadline <= now ? timer.deadline : now
    const complete = remaining === 0
    if (elapsed >= 1000) {
      const task = timer.taskId ? await db.tasks.get(timer.taskId) : undefined
      await db.focusSessions.put({
        id: timer.sessionId,
        workspaceId,
        taskId: timer.taskId,
        taskTitle: task?.title,
        areaId: task?.areaId,
        type: timer.mode,
        duration: elapsed / 60_000,
        outcome: complete ? 'completed' : 'partial',
        startedAt: timer.startedAt,
        completedAt,
      })
      if (complete && timer.mode === 'work') completedId = timer.sessionId
    }
    const mode = complete ? (timer.mode === 'work' ? 'break' : 'work') : timer.mode
    const minutes = mode === 'work' ? timer.workMinutes : timer.breakMinutes
    await db.focusTimers.put({
      ...timer,
      sessionId: crypto.randomUUID(),
      mode,
      durationMinutes: minutes,
      remainingMs: minutes * 60_000,
      deadline: undefined,
      startedAt: undefined,
      lastMessage: complete
        ? timer.mode === 'work'
          ? 'Focus complete. Take a breath, then start your break.'
          : 'Break complete. Ready for your next focus session?'
        : 'Session ended. Your actual time has been saved.',
    })
  })
  if (completedId) await awardOnce(workspaceId, `focus:${completedId}`, 'focus', 15)
}
export async function toggleFocus(workspaceId: string, now = Date.now()) {
  await finishFocus(workspaceId, false, now)
  await db.transaction('rw', db.focusTimers, async () => {
    const timer = await db.focusTimers.get(workspaceId)
    if (!timer) return
    if (timer.deadline !== undefined)
      await db.focusTimers.update(workspaceId, {
        remainingMs: remainingTime(timer, now),
        deadline: undefined,
      })
    else
      await db.focusTimers.update(workspaceId, {
        deadline: now + timer.remainingMs,
        startedAt: timer.startedAt ?? now,
        lastMessage: undefined,
      })
  })
}
export async function configureFocus(workspaceId: string, mode: 'work' | 'break', minutes: number) {
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180)
    throw new Error('Choose between 1 and 180 minutes.')
  await db.transaction('rw', db.focusTimers, async () => {
    const timer = await db.focusTimers.get(workspaceId)
    if (!timer || timer.startedAt)
      throw new Error('End your current session before changing its length.')
    await db.focusTimers.update(workspaceId, {
      mode,
      durationMinutes: minutes,
      remainingMs: minutes * 60_000,
      deadline: undefined,
      sessionId: crypto.randomUUID(),
      ...(mode === 'work' ? { workMinutes: minutes } : { breakMinutes: minutes }),
      lastMessage: undefined,
    })
  })
}
