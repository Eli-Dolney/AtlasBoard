import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Task } from '../../lib/db'
import { createTask, localDate } from '../../lib/planner'
import { setTaskCompleted } from '../../lib/life'
import { archiveTask, dueBadge } from '../../lib/tasks'
import { deferTask, ensureReviewEntry, moveTaskToWeek, saveWeeklyPlan, shiftWeek, weekStartOf, weekSummary } from '../../lib/review'
import { openAtlasItem } from '../../lib/navigation'
import { PageHeading } from '../planner/PlannerShared'
import { useAction, useToday } from '../planner/plannerHooks'
import './review.css'

const weekdayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })

export default function WeeklyReviewPage({ workspaceId, selectedAreas }: { workspaceId: string; selectedAreas: string[] }) {
  const today = useToday()
  const [weekStart, setWeekStart] = useState(() => weekStartOf(localDate()))
  const summary = useLiveQuery(() => weekSummary(workspaceId, weekStart, selectedAreas), [workspaceId, weekStart, selectedAreas])
  const action = useAction()
  const [intention, setIntention] = useState('')
  const [newTask, setNewTask] = useState('')
  const [showAllDone, setShowAllDone] = useState(false)
  const lists = useLiveQuery(() => db.lists.where('workspaceId').equals(workspaceId).toArray(), [workspaceId], [])
  useEffect(() => setIntention(summary?.plan?.intention ?? ''), [summary?.plan?.intention, weekStart])

  if (!summary) return <div className="planner-page">Loading your week…</div>
  const thisWeek = weekStartOf(today)
  const isCurrent = weekStart === thisWeek
  const priorities = summary.plan?.taskIds ?? []
  const candidates = [...summary.carryOver, ...summary.nextWeekTasks].filter((t, i, all) => all.findIndex(x => x.id === t.id) === i)
  const listName = (task: Task) => lists.find(l => l.id === task.listId)?.title
  const doneShown = showAllDone ? summary.done : summary.done.slice(0, 8)

  const togglePriority = (taskId: string) =>
    action.run(async () => {
      const next = priorities.includes(taskId) ? priorities.filter(id => id !== taskId) : [...priorities, taskId].slice(0, 3)
      await saveWeeklyPlan(workspaceId, summary.next.start, { taskIds: next })
    })

  const taskRow = (task: Task, actions: React.ReactNode) => {
    const due = dueBadge(task, today)
    return (
      <div className="planner-row review-task" key={task.id}>
        <input type="checkbox" aria-label={`Complete ${task.title}`} checked={task.status === 'done'} onChange={e => void action.run(() => setTaskCompleted(task.id, workspaceId, e.target.checked))} />
        <button className="text-button review-task-title" onClick={() => openAtlasItem('task', task.id)}>
          {task.title}
          <span>
            {listName(task) ? `${listName(task)} · ` : ''}
            {due ? <span className={`due-badge is-${due.tone}`}>{due.text}</span> : task.scheduledStartAt ? `Planned ${new Date(task.scheduledStartAt).toLocaleDateString()}` : 'No date'}
          </span>
        </button>
        <div className="review-task-actions">{actions}</div>
      </div>
    )
  }

  return (
    <div className="planner-page review-page">
      <PageHeading eyebrow="WEEKLY REVIEW" title="Close the week. Open the next." description="Ten minutes on Sunday that make Monday lighter.">
        <div className="review-week-nav" role="group" aria-label="Choose week">
          <button className="btn btn-ghost" onClick={() => setWeekStart(w => shiftWeek(w, -1))} aria-label="Previous week">
            ‹
          </button>
          <strong>{summary.range.label}</strong>
          {!isCurrent && (
            <button className="text-button" onClick={() => setWeekStart(thisWeek)}>
              This week
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => setWeekStart(w => shiftWeek(w, 1))} aria-label="Next week">
            ›
          </button>
        </div>
      </PageHeading>

      <div className="review-layout">
        <section className="planner-card review-card">
          <div className="section-title">
            <h2>Looking back</h2>
            <span className="eyebrow">{summary.range.label}</span>
          </div>
          <div className="review-stats">
            <div>
              <strong>{summary.done.length}</strong>
              <span>tasks finished</span>
            </div>
            <div>
              <strong>{summary.focusMinutes}</strong>
              <span>focus minutes · {summary.focusSessions} sessions</span>
            </div>
            <div>
              <strong>{summary.habitCheckIns}</strong>
              <span>habit check-ins</span>
            </div>
            <div>
              <strong>{summary.eventsCount}</strong>
              <span>events</span>
            </div>
            <div>
              <strong>{summary.journalEntries}</strong>
              <span>journal entries</span>
            </div>
          </div>
          <h3>Finished</h3>
          {summary.done.length ? (
            <>
              {doneShown.map(t => (
                <div className="planner-row review-done" key={t.id}>
                  <span className="review-check">✓</span>
                  <button className="text-button review-task-title" onClick={() => openAtlasItem('task', t.id)}>
                    {t.title}
                    <span>{listName(t)}</span>
                  </button>
                </div>
              ))}
              {summary.done.length > 8 && (
                <button className="text-button" onClick={() => setShowAllDone(v => !v)}>
                  {showAllDone ? 'Show fewer' : `Show all ${summary.done.length}`}
                </button>
              )}
            </>
          ) : (
            <p className="planner-empty">Nothing marked done this week yet.</p>
          )}
        </section>

        <section className="planner-card review-card">
          <div className="section-title">
            <h2>Carry over</h2>
            {summary.carryOver.length > 0 && (
              <button className="btn btn-secondary btn-sm" disabled={action.busy} onClick={() => void action.run(async () => { for (const t of summary.carryOver) await moveTaskToWeek(t.id, summary.next.start) })}>
                Move all to next week
              </button>
            )}
          </div>
          <p className="muted">Open tasks that were due or planned by the end of this week. Decide each one: next week, someday, or let it go.</p>
          {summary.carryOver.length ? (
            summary.carryOver.map(t =>
              taskRow(
                t,
                <>
                  <button className="btn btn-ghost btn-sm" onClick={() => void action.run(() => moveTaskToWeek(t.id, summary.next.start))}>
                    Next week
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void action.run(() => deferTask(t.id))} title="Keep it, but without a date">
                    Someday
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void action.run(() => archiveTask(t.id))} title="Archive">
                    Let go
                  </button>
                </>
              )
            )
          ) : (
            <p className="planner-empty">Clean slate. Nothing is carrying over.</p>
          )}
        </section>

        <section className="planner-card review-card review-next">
          <div className="section-title">
            <h2>Next week</h2>
            <span className="eyebrow">{summary.next.label}</span>
          </div>
          <label className="field-label">
            Intention for the week
            <textarea
              className="input"
              rows={2}
              placeholder="One sentence about what matters most…"
              value={intention}
              onChange={e => setIntention(e.target.value)}
              onBlur={() => {
                if (intention !== (summary.plan?.intention ?? '')) void action.run(() => saveWeeklyPlan(workspaceId, summary.next.start, { intention: intention.trim() }))
              }}
            />
          </label>
          <h3>Top 3 for the week</h3>
          {priorities.length ? (
            <ol className="priority-list review-priorities">
              {priorities.map((id, index) => {
                const task = candidates.find(t => t.id === id)
                return (
                  <li key={id}>
                    <span className="priority-number">{String(index + 1).padStart(2, '0')}</span>
                    <button className="text-button priority-title" onClick={() => openAtlasItem('task', id)}>
                      {task?.title ?? 'Task'}
                    </button>
                    <button className="icon-button" aria-label="Remove priority" onClick={() => void togglePriority(id)}>
                      ×
                    </button>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="muted">Pick up to three from the carry-over or next week’s tasks.</p>
          )}
          {priorities.length < 3 && candidates.some(t => !priorities.includes(t.id)) && (
            <select className="select" aria-label="Add a weekly priority" value="" onChange={e => e.target.value && void togglePriority(e.target.value)}>
              <option value="">Add a priority…</option>
              {candidates
                .filter(t => !priorities.includes(t.id))
                .map(t => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          )}
          <form
            className="planner-toolbar"
            onSubmit={e => {
              e.preventDefault()
              void action.run(async () => {
                await createTask(workspaceId, newTask, { dueAt: new Date(`${summary.next.start}T00:00:00`).getTime(), areaId: selectedAreas[0] })
                setNewTask('')
              })
            }}
          >
            <input className="input" aria-label="New task for next week" placeholder="Add something for next week…" value={newTask} onChange={e => setNewTask(e.target.value)} required />
            <button className="btn btn-secondary" disabled={action.busy}>
              Add
            </button>
          </form>
          <div className="review-days">
            {summary.nextWeekByDay.map(day => (
              <div className={`review-day ${day.day === today ? 'is-today' : ''}`} key={day.day}>
                <h4>{weekdayName(day.day)}</h4>
                {day.events.map(e => (
                  <button className="review-chip is-event" key={e.occurrenceId} onClick={() => openAtlasItem('event', e.sourceEventId)} title={e.title}>
                    {e.allDay ? '◆' : new Date(e.startAt).toLocaleTimeString([], { hour: 'numeric' })} {e.title}
                  </button>
                ))}
                {day.tasks.map(t => (
                  <button className="review-chip" key={t.id} onClick={() => openAtlasItem('task', t.id)} title={t.title}>
                    ✓ {t.title}
                  </button>
                ))}
                {!day.events.length && !day.tasks.length && <span className="review-day-empty">—</span>}
              </div>
            ))}
          </div>
        </section>

        <section className="planner-card review-card review-journal">
          <div className="section-title">
            <h2>Write it down</h2>
          </div>
          <p className="muted">A journal entry with this week’s numbers, what you finished, what carries over, and your plan. Add what went well and what got in the way.</p>
          <button className="btn btn-primary" disabled={action.busy} onClick={() => void action.run(async () => openAtlasItem('journal', await ensureReviewEntry(workspaceId, summary)))}>
            {summary.reviewed?.reviewEntryId ? 'Open this week’s review entry' : '☾ Write the review'}
          </button>
        </section>
      </div>
      {action.feedback}
    </div>
  )
}
