import { useState } from 'react'
import type { Member, SharedRecord } from './api'
import { statuses, dayKey, onDay } from './planning'
export function TaskPlanner({
  records,
  members,
  online,
  onEdit,
  onCreate,
  onUpdate,
  onDelete,
  onNewList,
  onRenameList,
}: {
  records: SharedRecord[]
  members: Member[]
  online: boolean
  onEdit: (r: SharedRecord) => void
  onCreate: (listId: string) => void
  onUpdate: (r: SharedRecord, data: SharedRecord['data']) => void
  onDelete: (r: SharedRecord) => void
  onNewList: (name: string) => Promise<boolean>
  onRenameList: (r: SharedRecord) => void
}) {
  const [listId, setListId] = useState('all'),
    [person, setPerson] = useState('all'),
    [layout, setLayout] = useState<'list' | 'columns'>('list'),
    [newList, setNewList] = useState(''),
    [adding, setAdding] = useState(false)
  const lists = records.filter(r => r.kind === 'list'),
    tasks = records.filter(r => r.kind === 'task')
  const currentList = lists.find(l => l.id === listId)
  const activeList = listId === 'all' || listId === '' || currentList ? listId : 'all'
  const shown = tasks.filter(
    t =>
      (activeList === 'all' || (t.data.listId || '') === activeList) &&
      (person === 'all' || t.data.assignee === person)
  )
  const subtitle = (r: SharedRecord) => (
    <span className="task-meta">
      <span className={`status-chip status-${r.data.status}`}>
        {statuses[r.data.status as keyof typeof statuses]}
      </span>
      <span>{String(r.data.assignee || 'Unassigned')}</span>
      {r.data.dueAt && (
        <span
          className={
            String(r.data.dueAt) < dayKey(new Date()) && r.data.status !== 'done' ? 'overdue' : ''
          }
        >
          Due {String(r.data.dueAt)}
        </span>
      )}
      <span className={`priority-${r.data.priority}`}>{String(r.data.priority)} priority</span>
    </span>
  )
  return (
    <section className="shared-content task-workspace">
      <aside className="task-lists">
        <div className="section-eyebrow">YOUR LISTS</div>
        <button aria-pressed={activeList === 'all'} onClick={() => setListId('all')}>
          All tasks <span>{tasks.length}</span>
        </button>
        <button aria-pressed={activeList === ''} onClick={() => setListId('')}>
          Unsorted <span>{tasks.filter(t => !t.data.listId).length}</span>
        </button>
        {lists.map(l => (
          <button key={l.id} aria-pressed={activeList === l.id} onClick={() => setListId(l.id)}>
            {String(l.data.title)} <span>{tasks.filter(t => t.data.listId === l.id).length}</span>
          </button>
        ))}
        <form
          onSubmit={async e => {
            e.preventDefault()
            setAdding(true)
            try {
              if (await onNewList(newList)) setNewList('')
            } finally {
              setAdding(false)
            }
          }}
        >
          <label>
            New list
            <input
              aria-label="New list name"
              placeholder="Video title, interviews…"
              required
              maxLength={200}
              value={newList}
              onChange={e => setNewList(e.target.value)}
            />
          </label>
          <button disabled={!online || adding}>+ List</button>
        </form>
        <p className="quiet-text">
          One list per video, project, or part of life. Tasks stay assigned to the right people.
        </p>
      </aside>
      <div className="task-main">
        <div className="planner-toolbar">
          <div>
            <h2>
              {currentList
                ? String(currentList.data.title)
                : activeList === ''
                  ? 'Unsorted tasks'
                  : 'All tasks'}
            </h2>
            <p className="quiet-text">
              {shown.filter(t => t.data.status === 'done').length} of {shown.length} complete
            </p>
          </div>
          <button
            className="primary-action"
            disabled={!online}
            onClick={() => onCreate(activeList === 'all' ? '' : activeList)}
          >
            + Task
          </button>
        </div>
        <div className="planner-filters">
          <select
            aria-label="Filter tasks by person"
            value={person}
            onChange={e => setPerson(e.target.value)}
          >
            <option value="all">Everyone</option>
            <option value="">Unassigned</option>
            {members.map(m => (
              <option key={m.id} value={m.username}>
                {m.username}
              </option>
            ))}
          </select>
          <div className="segmented-control">
            <button aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>
              List
            </button>
            <button aria-pressed={layout === 'columns'} onClick={() => setLayout('columns')}>
              Status columns
            </button>
          </div>
          {currentList && (
            <>
              <button disabled={!online} onClick={() => onRenameList(currentList)}>
                Rename list
              </button>
              <button disabled={!online} onClick={() => onDelete(currentList)}>
                Delete list
              </button>
            </>
          )}
        </div>
        {!shown.length && (
          <div className="shared-empty">
            <strong>Room for the next idea.</strong>
            <p>
              Add a task for a script, an interview, a shift, or anything you’re working on
              together.
            </p>
          </div>
        )}
        {layout === 'list' ? (
          <div className="shared-task-list">
            {shown.map(r => (
              <article key={r.id}>
                <input
                  className="task-checkbox"
                  aria-label={`Complete ${r.data.title}`}
                  type="checkbox"
                  disabled={!online}
                  checked={r.data.status === 'done'}
                  onChange={e =>
                    onUpdate(r, { ...r.data, status: e.target.checked ? 'done' : 'not-started' })
                  }
                />
                <div>
                  <strong className={r.data.status === 'done' ? 'task-done' : ''}>
                    {String(r.data.title)}
                  </strong>
                  {subtitle(r)}
                </div>
                <button disabled={!online} onClick={() => onEdit(r)}>
                  Edit
                </button>
                <button className="subtle-danger" disabled={!online} onClick={() => onDelete(r)}>
                  Delete
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="task-columns">
            {Object.entries(statuses).map(([status, label]) => (
              <section key={status}>
                <h3>
                  {label} <span>{shown.filter(t => t.data.status === status).length}</span>
                </h3>
                {shown
                  .filter(t => t.data.status === status)
                  .map(r => (
                    <article key={r.id}>
                      <button
                        className="task-card-title"
                        disabled={!online}
                        onClick={() => onEdit(r)}
                      >
                        {String(r.data.title)}
                      </button>
                      <p className="quiet-text">
                        {String(r.data.assignee || 'Unassigned')}
                        {r.data.dueAt && ` · ${r.data.dueAt}`}
                      </p>
                      <select
                        aria-label={`Status for ${r.data.title}`}
                        disabled={!online}
                        value={String(r.data.status)}
                        onChange={e => onUpdate(r, { ...r.data, status: e.target.value })}
                      >
                        {Object.entries(statuses).map(([key, text]) => (
                          <option key={key} value={key}>
                            {text}
                          </option>
                        ))}
                      </select>
                    </article>
                  ))}
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
export function CalendarPlanner({
  records,
  members,
  online,
  onEdit,
  onCreate,
}: {
  records: SharedRecord[]
  members: Member[]
  online: boolean
  onEdit: (r: SharedRecord) => void
  onCreate: () => void
}) {
  const [month, setMonth] = useState(
      () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    ),
    [person, setPerson] = useState('all'),
    [view, setView] = useState<'month' | 'agenda'>('month')
  const filtered = records.filter(
    r =>
      (r.kind === 'task' || r.kind === 'event') &&
      (person === 'all' || r.data.assignee === person || (r.kind === 'event' && !r.data.assignee))
  )
  const days = Array.from(
    { length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() },
    (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)
  )
  const entry = (r: SharedRecord) => (
    <button
      className={`calendar-entry category-${r.kind === 'task' ? 'task' : String(r.data.category || 'general')}`}
      disabled={!online}
      key={r.id}
      onClick={() => onEdit(r)}
    >
      <span>
        {r.kind === 'task' ? '✓ ' : ''}
        {String(r.data.title)}
      </span>
      {r.kind === 'event' && (
        <small>
          {r.data.allDay
            ? 'All day'
            : new Date(String(r.data.startAt)).toLocaleTimeString(undefined, {
                hour: 'numeric',
                minute: '2-digit',
              })}
          {r.data.assignee && ` · ${r.data.assignee}`}
        </small>
      )}
    </button>
  )
  return (
    <section className="shared-content">
      <div className="planner-toolbar">
        <div>
          <div className="section-eyebrow">MAKE TIME FOR WHAT MATTERS</div>
          <h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        </div>
        <div className="shared-actions">
          <button
            aria-label="Previous month"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            ←
          </button>
          <button
            onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
          >
            Today
          </button>
          <button
            aria-label="Next month"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            →
          </button>
          <button className="primary-action" disabled={!online} onClick={onCreate}>
            + Event
          </button>
        </div>
      </div>
      <div className="planner-filters">
        <select
          aria-label="Filter calendar by person"
          value={person}
          onChange={e => setPerson(e.target.value)}
        >
          <option value="all">Everyone’s schedule</option>
          {members.map(m => (
            <option key={m.id} value={m.username}>
              {m.username}
            </option>
          ))}
        </select>
        <div className="segmented-control">
          <button aria-pressed={view === 'month'} onClick={() => setView('month')}>
            Month
          </button>
          <button aria-pressed={view === 'agenda'} onClick={() => setView('agenda')}>
            Agenda
          </button>
        </div>
        <span className="quiet-text">
          Task deadlines and events, together · your local timezone
        </span>
      </div>
      {view === 'month' ? (
        <div className="shared-calendar">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
            <strong className="calendar-weekday" key={d}>
              {d}
            </strong>
          ))}
          {Array.from({ length: month.getDay() }, (_, i) => (
            <div className="calendar-blank" key={`blank-${i}`} />
          ))}
          {days.map(day => (
            <div
              className={`shared-calendar-day ${dayKey(day) === dayKey(new Date()) ? 'is-today' : ''}`}
              key={dayKey(day)}
            >
              <strong>{day.getDate()}</strong>
              {filtered.filter(r => onDay(r, day)).map(entry)}
            </div>
          ))}
        </div>
      ) : (
        <div className="calendar-agenda">
          {days
            .filter(day => filtered.some(r => onDay(r, day)))
            .map(day => (
              <section key={dayKey(day)}>
                <h3>
                  {day.toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </h3>
                <div>{filtered.filter(r => onDay(r, day)).map(entry)}</div>
              </section>
            ))}
          {!days.some(day => filtered.some(r => onDay(r, day))) && (
            <div className="shared-empty">
              Nothing scheduled this month. Add an event or give a task a due date.
            </div>
          )}
        </div>
      )}
    </section>
  )
}
