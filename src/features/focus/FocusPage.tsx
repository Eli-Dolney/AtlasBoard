import { useAction, useToday } from '../planner/plannerHooks'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../lib/db'
import { localDate, shiftDate } from '../../lib/planner'
import { PageHeading } from '../planner/PlannerShared'
import FocusClock from './FocusClock'

export default function FocusPage({ workspaceId }: { workspaceId: string }) {
  const today = useToday()
  const sessions = useLiveQuery(
    () => db.focusSessions.where('workspaceId').equals(workspaceId).reverse().sortBy('completedAt'),
    [workspaceId],
    []
  )
  const timer = useLiveQuery(() => db.focusTimers.get(workspaceId), [workspaceId])
  const [period, setPeriod] = useState('7')
  const action = useAction()
  const work = sessions.filter(s => s.type === 'work')
  const todayWork = work.filter(s => localDate(new Date(s.completedAt)) === today)
  const minutes = todayWork.reduce((n, s) => n + s.duration, 0)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(today, i - 6)
    return {
      date,
      minutes: work
        .filter(s => localDate(new Date(s.completedAt)) === date)
        .reduce((n, s) => n + s.duration, 0),
    }
  })
  const max = Math.max(...days.map(d => d.minutes), 60)
  const since = new Date(`${shiftDate(today, -(Number(period) - 1))}T00:00:00`).getTime()
  const recent = sessions.filter(s => s.completedAt >= since)
  const taskTotals = new Map<string, number>()
  for (const session of recent.filter(s => s.type === 'work')) {
    const name = session.taskTitle || 'Open focus'
    taskTotals.set(name, (taskTotals.get(name) ?? 0) + session.duration)
  }
  return (
    <div className="planner-page">
      <PageHeading
        eyebrow="LESS NOISE. MORE PRESENCE."
        title="A space for deep work"
        description="Choose one thing. Give it your attention. Let the rest wait."
      />
      <div className="focus-layout">
        <FocusClock workspaceId={workspaceId} />
        <div className="focus-side">
          <section className="planner-card">
            <p className="eyebrow">TODAY’S MOMENTUM</p>
            <div className="focus-minutes">
              {Math.round(minutes)}
              <span>minutes of focus</span>
            </div>
            <p className="muted">
              {todayWork.filter(s => s.outcome !== 'partial').length} completed sessions ·{' '}
              {todayWork.filter(s => s.outcome === 'partial').length} shorter sessions
            </p>
            <label className="field-label goal-field">
              Daily focus goal
              <input
                className="input"
                type="number"
                aria-label="Daily focus goal in minutes"
                min="1"
                max="1440"
                key={timer?.dailyGoalMinutes}
                defaultValue={timer?.dailyGoalMinutes ?? 120}
                onBlur={e => {
                  const value = Number(e.target.value)
                  if (value >= 1 && value <= 1440)
                    void action.run(() =>
                      db.focusTimers.update(workspaceId, { dailyGoalMinutes: value })
                    )
                  else e.target.value = String(timer?.dailyGoalMinutes ?? 120)
                }}
              />
            </label>
            <div className="clock-progress">
              <i
                style={{
                  width: `${Math.min(100, (minutes / (timer?.dailyGoalMinutes ?? 120)) * 100)}%`,
                }}
              />
            </div>
            <p className="muted">
              {Math.max(0, Math.ceil((timer?.dailyGoalMinutes ?? 120) - minutes))} minutes to your
              goal. Small sessions count too.
            </p>
          </section>
          <section className="planner-card">
            <h2>The last seven days</h2>
            <div className="focus-week-chart">
              {days.map(d => (
                <div key={d.date}>
                  <span>{Math.round(d.minutes)}m</span>
                  <i style={{ height: `${Math.max(3, (d.minutes / max) * 110)}px` }} />
                  <small>
                    {new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, {
                      weekday: 'short',
                    })}
                  </small>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      <div className="section-title">
        <h2>Your focus history</h2>
        <select
          className="select"
          aria-label="Focus history period"
          value={period}
          onChange={e => setPeriod(e.target.value)}
        >
          <option value="1">Today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>
      <div className="today-layout">
        <section className="planner-card">
          <h2>Where your attention went</h2>
          {[...taskTotals]
            .sort((a, b) => b[1] - a[1])
            .map(([name, total]) => (
              <div className="planner-row" key={name}>
                <span>{name}</span>
                <strong>{Math.round(total)} min</strong>
              </div>
            ))}
          {!taskTotals.size && (
            <p className="planner-empty">Your first session starts the story.</p>
          )}
        </section>
        <section className="planner-card">
          <h2>Recent sessions</h2>
          {recent.slice(0, 30).map(s => (
            <div className="planner-row" key={s.id}>
              <span>
                {s.type === 'work' ? s.taskTitle || 'Open focus' : 'Break'}
                <small className="session-detail">
                  {new Date(s.completedAt).toLocaleString()} ·{' '}
                  {s.outcome === 'partial' ? 'Ended early' : 'Completed'}
                </small>
              </span>
              <strong>{Math.round(s.duration * 10) / 10}m</strong>
            </div>
          ))}
          {!recent.length && <p className="planner-empty">No sessions in this period.</p>}
        </section>
      </div>
      {action.feedback}
    </div>
  )
}
