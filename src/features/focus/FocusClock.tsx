import { useAction } from '../planner/plannerHooks'
import { activeWorkspaceTasks } from '../../lib/tasks'
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../lib/db'
import {
  configureFocus,
  ensureFocusTimer,
  finishFocus,
  remainingTime,
  toggleFocus,
} from '../../lib/focusTimer'

export function FocusRuntime({ workspaceId }: { workspaceId: string }) {
  const [error, setError] = useState('')
  const timer = useLiveQuery(() => db.focusTimers.get(workspaceId), [workspaceId])
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    void ensureFocusTimer(workspaceId).catch(() => setError('Could not load your focus timer.'))
    const tick = () => {
      setNow(Date.now())
      void finishFocus(workspaceId).catch(() =>
        setError('Focus session could not save. Keep this app open and retry.')
      )
    }
    const interval = setInterval(tick, 1000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', tick)
    }
  }, [workspaceId])
  if (error)
    return (
      <div className="focus-mini" role="alert">
        {error}
        <button
          onClick={() => {
            setError('')
            void finishFocus(workspaceId).catch(() => setError('Unable to save focus session.'))
          }}
        >
          Retry
        </button>
      </div>
    )
  if (!timer?.startedAt) return null
  return (
    <button
      className="focus-mini"
      onClick={() => {
        window.location.hash = '/focus'
      }}
    >
      ◷ {formatClock(remainingTime(timer, now))} ·{' '}
      {timer.deadline ? (timer.mode === 'work' ? 'Focusing' : 'Taking a break') : 'Paused'} ↗
    </button>
  )
}
const formatClock = (ms: number) => {
  const seconds = Math.ceil(ms / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
export default function FocusClock({ workspaceId }: { workspaceId: string }) {
  const timer = useLiveQuery(() => db.focusTimers.get(workspaceId), [workspaceId])
  const tasks = useLiveQuery(() => activeWorkspaceTasks(workspaceId), [workspaceId], [])
  const [now, setNow] = useState(Date.now()),
    [custom, setCustom] = useState('50')
  const action = useAction()
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])
  if (!timer) return <section className="planner-card">Preparing your focus space…</section>
  const remaining = remainingTime(timer, now),
    progress = (1 - remaining / (timer.durationMinutes * 60_000)) * 100
  return (
    <section className="planner-card focus-clock">
      <div className="focus-clock-top">
        <div className="segmented-control">
          <button
            className={timer.mode === 'work' ? 'active' : ''}
            disabled={!!timer.startedAt}
            onClick={() =>
              void action.run(() => configureFocus(workspaceId, 'work', timer.workMinutes))
            }
          >
            Deep work
          </button>
          <button
            className={timer.mode === 'break' ? 'active' : ''}
            disabled={!!timer.startedAt}
            onClick={() =>
              void action.run(() => configureFocus(workspaceId, 'break', timer.breakMinutes))
            }
          >
            Take a break
          </button>
        </div>
        <time className="wall-clock">
          {new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </time>
      </div>
      <p className="eyebrow">
        {timer.mode === 'work'
          ? 'ONE TASK. A LITTLE UNDIVIDED ATTENTION.'
          : 'STEP AWAY. LET YOUR MIND WANDER.'}
      </p>
      <div
        className="clock-face"
        role="timer"
        aria-label={`${timer.mode === 'work' ? 'Focus' : 'Break'} time remaining`}
      >
        {formatClock(remaining)}
      </div>
      <div
        className="clock-progress"
        role="progressbar"
        aria-label="Session progress"
        aria-valuenow={Math.round(progress)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${progress}%` }} />
      </div>
      <div className="clock-controls">
        <button
          className="btn btn-primary btn-lg"
          disabled={action.busy}
          onClick={() => void action.run(() => toggleFocus(workspaceId))}
        >
          {timer.deadline
            ? 'Pause'
            : timer.startedAt
              ? 'Resume focus'
              : timer.mode === 'work'
                ? 'Begin focus'
                : 'Start break'}
        </button>
        {timer.startedAt && (
          <button
            className="btn btn-secondary"
            disabled={action.busy}
            onClick={() => void action.run(() => finishFocus(workspaceId, true))}
          >
            End & save time
          </button>
        )}
      </div>
      <p className="muted" role="status">
        {timer.lastMessage ??
          (timer.deadline
            ? 'You can navigate away. Your timer keeps going.'
            : 'A small commitment to whatever matters next.')}
      </p>
      <div className="focus-task-picker">
        <label className="field-label">
          What are you focusing on?
          <select
            className="select"
            aria-label="Focus task"
            disabled={!!timer.startedAt}
            value={timer.taskId ?? ''}
            onChange={e =>
              void action.run(() =>
                db.focusTimers.update(workspaceId, { taskId: e.target.value || undefined })
              )
            }
          >
            <option value="">Open focus · no task selected</option>
            {tasks
              .filter(t => t.status !== 'done' || t.id === timer.taskId)
              .map(t => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="clock-presets">
        {(timer.mode === 'work' ? [15, 25, 50, 90] : [5, 10, 15, 20]).map(m => (
          <button
            className={`btn ${timer.durationMinutes === m ? 'btn-secondary' : 'btn-ghost'}`}
            disabled={!!timer.startedAt}
            key={m}
            onClick={() => void action.run(() => configureFocus(workspaceId, timer.mode, m))}
          >
            {m} min
          </button>
        ))}
        <form
          onSubmit={e => {
            e.preventDefault()
            void action.run(() => configureFocus(workspaceId, timer.mode, Number(custom)))
          }}
        >
          <input
            className="input"
            aria-label="Custom timer minutes"
            type="number"
            min="1"
            max="180"
            value={custom}
            onChange={e => setCustom(e.target.value)}
            disabled={!!timer.startedAt}
          />
          <button className="btn btn-ghost" disabled={!!timer.startedAt}>
            Set
          </button>
        </form>
      </div>
      {action.feedback}
    </section>
  )
}
