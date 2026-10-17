import { useAction } from './plannerHooks'
import { activeWorkspaceTasks } from '../../lib/tasks'
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Area } from '../../lib/db'
import { createTask, saveDailyPlan, shiftDate } from '../../lib/planner'
import { setTaskCompleted } from '../../lib/life'
import { openAtlasItem } from '../../lib/navigation'
import { useAreaSelection, inSelectedAreas } from '../../lib/areaSelection'

export function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string
  title: string
  description?: string
  children?: React.ReactNode
}) {
  return (
    <header className="planner-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  )
}
export function AreaSelect({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string
  value?: string
  onChange: (value: string) => void
}) {
  const areas = useLiveQuery(
    () => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'),
    [workspaceId],
    []
  )
  return (
    <select
      aria-label="Category"
      className="select"
      value={value ?? ''}
      onChange={e => onChange(e.target.value)}
    >
      <option value="">Uncategorized</option>
      {areas
        .filter(a => !a.archived || a.id === value)
        .map(a => (
          <option key={a.id} value={a.id}>
            {a.icon} {a.name}
            {a.archived ? ' (archived)' : ''}
          </option>
        ))}
    </select>
  )
}
export function QuickCapture({ workspaceId }: { workspaceId: string }) {
  const selected = useAreaSelection()
  const [title, setTitle] = useState(''),
    [kind, setKind] = useState('task'),
    [areaId, setArea] = useState(selected[0] ?? ''),
    [date, setDate] = useState('')
  const action = useAction()
  const submit = () =>
    action.run(async () => {
      if (!title.trim()) return
      if (kind === 'task')
        await createTask(workspaceId, title, {
          areaId,
          dueAt: date ? new Date(`${date}T00:00:00`).getTime() : undefined,
        })
      else
        await db.ideas.add({
          id: crypto.randomUUID(),
          workspaceId,
          title: title.trim(),
          content: '',
          tags: [],
          areaId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        })
      setTitle('')
      setDate('')
    })
  return (
    <section className="planner-card capture-card">
      <div className="section-title">
        <h2>Make a little room in your head</h2>
        <span className="muted">Capture now. Organize later.</span>
      </div>
      <form
        className="capture-line"
        onSubmit={e => {
          e.preventDefault()
          void submit()
        }}
      >
        <select
          className="select"
          aria-label="Capture type"
          value={kind}
          onChange={e => setKind(e.target.value)}
        >
          <option value="task">Task</option>
          <option value="idea">Idea</option>
        </select>
        <input
          className="input"
          aria-label="Quick capture"
          placeholder="Something to do, make, or remember…"
          value={title}
          onChange={e => setTitle(e.target.value)}
          required
        />
        <button className="btn btn-primary" disabled={action.busy}>
          Capture ＋
        </button>
      </form>
      <details className="capture-options">
        <summary>Category & optional deadline</summary>
        <div className="planner-toolbar">
          <AreaSelect workspaceId={workspaceId} value={areaId} onChange={setArea} />
          {kind === 'task' && (
            <label className="field-label">
              Deadline
              <input
                className="input"
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </label>
          )}
        </div>
      </details>
      {action.feedback}
    </section>
  )
}
export function TopThree({
  workspaceId,
  initialDate,
  review = false,
}: {
  workspaceId: string
  initialDate: string
  review?: boolean
}) {
  const [date, setDate] = useState(initialDate),
    [query, setQuery] = useState('')
  useEffect(() => setDate(initialDate), [initialDate])
  const tasks = useLiveQuery(() => activeWorkspaceTasks(workspaceId), [workspaceId], [])
  const plan = useLiveQuery(
    () => db.dailyPlans.where('[workspaceId+date]').equals([workspaceId, date]).first(),
    [workspaceId, date]
  )
  const previous = useLiveQuery(
    () =>
      db.dailyPlans
        .where('[workspaceId+date]')
        .equals([workspaceId, shiftDate(date, -1)])
        .first(),
    [workspaceId, date]
  )
  const action = useAction()
  const ids = plan?.taskIds ?? []
  const update = (next: string[]) => action.run(() => saveDailyPlan(workspaceId, date, next))
  const selected = useAreaSelection()
  const available = tasks.filter(
    t =>
      t.status !== 'done' &&
      !ids.includes(t.id) &&
      inSelectedAreas(t.areaId, selected) &&
      t.title.toLowerCase().includes(query.toLowerCase())
  )
  const unfinished = tasks.filter(
    t => previous?.taskIds.includes(t.id) && t.status !== 'done' && !ids.includes(t.id)
  )
  return (
    <section className="planner-card top-three">
      <div className="section-title">
        <div>
          <p className="eyebrow">A LITTLE FOCUS GOES A LONG WAY</p>
          <h2>Your Top 3</h2>
        </div>
        <input
          className="input"
          aria-label="Priority date"
          type="date"
          value={date}
          onChange={e => {
            if (e.target.value) setDate(e.target.value)
          }}
        />
      </div>
      <p className="muted">What would make this day feel worthwhile?</p>
      <ol className="priority-list">
        {[0, 1, 2].map(index => {
          const task = tasks.find(t => t.id === ids[index])
          return (
            <li key={index}>
              <span className="priority-number">0{index + 1}</span>
              {task ? (
                <>
                  <input
                    aria-label={`Complete ${task.title}`}
                    type="checkbox"
                    checked={task.status === 'done'}
                    onChange={e =>
                      void action.run(() =>
                        setTaskCompleted(task.id, workspaceId, e.target.checked)
                      )
                    }
                  />
                  <button
                    className={`text-button priority-title ${task.status === 'done' ? 'completed' : ''}`}
                    onClick={() => openAtlasItem('task', task.id)}
                  >
                    {task.title}
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Move ${task.title} up`}
                    disabled={index === 0 || action.busy}
                    onClick={() => {
                      const next = [...ids]
                      ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
                      void update(next)
                    }}
                  >
                    ↑
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Remove ${task.title} from priorities`}
                    disabled={action.busy}
                    onClick={() => void update(ids.filter(id => id !== task.id))}
                  >
                    ×
                  </button>
                </>
              ) : (
                <span className="muted">
                  {ids[index]
                    ? 'Task unavailable — remove it to choose another.'
                    : 'Room for something meaningful'}
                  {ids[index] && (
                    <button onClick={() => void update(ids.filter(id => id !== ids[index]))}>
                      Remove
                    </button>
                  )}
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {ids.length < 3 && (
        <div className="priority-picker">
          <input
            className="input"
            aria-label="Find a priority"
            placeholder="Find a task to prioritize…"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <select
            className="select"
            aria-label="Add priority"
            value=""
            disabled={action.busy}
            onChange={e => {
              if (e.target.value) {
                void update([...ids, e.target.value])
                setQuery('')
              }
            }}
          >
            <option value="">Choose a task ({available.length})</option>
            {available.map(t => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>
      )}
      {review && unfinished.length > 0 && (
        <div className="review-priorities">
          <h3>Unfinished from the previous day</h3>
          <p className="muted">Keep what matters. Nothing moves forward unless you choose it.</p>
          {unfinished.map(t => (
            <div key={t.id} className="planner-row">
              <span>{t.title}</span>
              <button
                className="btn btn-secondary btn-sm"
                disabled={ids.length >= 3 || action.busy}
                onClick={() => void update([...ids, t.id])}
              >
                Carry forward
              </button>
            </div>
          ))}
        </div>
      )}
      {action.feedback}
    </section>
  )
}
export function Categories({ workspaceId }: { workspaceId: string }) {
  const areas = useLiveQuery(
    () => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'),
    [workspaceId],
    []
  )
  const [name, setName] = useState(''),
    [color, setColor] = useState('#638578')
  const action = useAction()
  return (
    <div className="planner-page">
      <PageHeading
        eyebrow="YOUR LIFE, YOUR LANGUAGE"
        title="Categories"
        description="Organize around the people and interests that matter to you."
      />
      <form
        className="planner-toolbar"
        onSubmit={e => {
          e.preventDefault()
          void action.run(async () => {
            if (!name.trim()) return
            await db.areas.add({
              id: crypto.randomUUID(),
              workspaceId,
              name: name.trim(),
              color,
              icon: '◌',
              sort: Date.now(),
            })
            setName('')
          })
        }}
      >
        <input
          className="input"
          placeholder="New category"
          aria-label="New category"
          value={name}
          onChange={e => setName(e.target.value)}
          required
        />
        <input
          aria-label="Category color"
          type="color"
          value={color}
          onChange={e => setColor(e.target.value)}
        />
        <button className="btn btn-primary" disabled={action.busy}>
          Add category
        </button>
      </form>
      <div className="category-grid">
        {areas.map(area => (
          <CategoryCard key={area.id} area={area} />
        ))}
      </div>
      {action.feedback}
    </div>
  )
}
function CategoryCard({ area }: { area: Area }) {
  const action = useAction()
  return (
    <article className="planner-card category-card" style={{ borderTopColor: area.color }}>
      <input
        className="input"
        aria-label="Category name"
        defaultValue={area.name}
        onBlur={e => {
          const name = e.target.value.trim()
          if (name) void action.run(() => db.areas.update(area.id, { name }))
          else e.target.value = area.name
        }}
      />
      <div className="planner-toolbar">
        <input
          aria-label={`${area.name} color`}
          type="color"
          value={area.color}
          onChange={e => void action.run(() => db.areas.update(area.id, { color: e.target.value }))}
        />
        <input
          className="input category-icon"
          aria-label={`${area.name} icon`}
          defaultValue={area.icon}
          onBlur={e =>
            void action.run(() => db.areas.update(area.id, { icon: e.target.value || '◌' }))
          }
        />
        <button
          className="btn btn-ghost"
          onClick={() =>
            void action.run(() => db.areas.update(area.id, { archived: !area.archived }))
          }
        >
          {area.archived ? 'Restore' : 'Archive'}
        </button>
      </div>
      {area.archived && <p className="muted">Archived · all content is preserved</p>}
      {action.feedback}
    </article>
  )
}
