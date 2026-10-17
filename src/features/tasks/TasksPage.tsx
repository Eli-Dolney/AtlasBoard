import { useAction } from '../planner/plannerHooks'
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Task, type TaskStage } from '../../lib/db'
import {
  createTask,
  moveTask,
  setTaskStatus,
  taskStatuses,
  workspaceTasks,
} from '../../lib/planner'
import { setTaskCompleted } from '../../lib/life'
import { useAtlasItemSelection } from '../../lib/itemSelection'
import { onOpenTask, onCreateTaskList } from '../../lib/events'
import { inSelectedAreas, useAreaSelection } from '../../lib/areaSelection'
import { openAtlasItem } from '../../lib/navigation'
import TaskDetailModal from '../../components/TaskDetailModal'
import { PageHeading } from '../planner/PlannerShared'

export default function TasksPage({ workspaceId }: { workspaceId: string }) {
  const lists = useLiveQuery(
    () => db.lists.where('workspaceId').equals(workspaceId).sortBy('sort'),
    [workspaceId],
    []
  )
  const projects = useLiveQuery(
    () => db.projects.where('workspaceId').equals(workspaceId).toArray(),
    [workspaceId],
    []
  )
  const tasks = useLiveQuery(() => workspaceTasks(workspaceId), [workspaceId], [])
  const areas = useAreaSelection()
  const [listId, setListId] = useState(() => localStorage.getItem('atlas-active-list') ?? '')
  const [view, setView] = useState<'list' | 'board'>('list'),
    [query, setQuery] = useState(''),
    [status, setStatus] = useState(''),
    [title, setTitle] = useState(''),
    [newList, setNewList] = useState(''),
    [editStages, setEditStages] = useState(false)
  const [selectedTaskId, selectTask] = useAtlasItemSelection('task')
  useEffect(() => onOpenTask(({ taskId }) => selectTask(taskId)), [selectTask])
  const action = useAction()
  const activeList = lists.find(l => l.id === listId)
  const stages = useLiveQuery(
    () => db.taskStages.where('listId').equals(listId).sortBy('sort'),
    [listId],
    []
  )
  useEffect(
    () =>
      onCreateTaskList(() => {
        setNewList('New list')
        document.getElementById('new-list-title')?.focus()
      }),
    []
  )
  const chooseList = (id: string) => {
    setListId(id)
    localStorage.setItem('atlas-active-list', id)
  }
  const visible = tasks.filter(
    t =>
      (!activeList || t.listId === activeList.id) &&
      inSelectedAreas(t.areaId, areas) &&
      (!status || t.status === status) &&
      `${t.title} ${t.tags?.join(' ') ?? ''}`.toLowerCase().includes(query.toLowerCase())
  )
  const columns = [
    ...stages,
    ...taskStatuses
      .filter(s => !stages.some(stage => stage.status === s.status))
      .map((s, i) => ({ id: s.status, listId, title: s.title, status: s.status, sort: i })),
  ]
  const stageFor = (task: Task) =>
    columns.find(s => s.id === task.stageId && s.status === (task.status ?? 'not-started')) ??
    columns.find(s => s.status === (task.status ?? 'not-started'))
  const changeStage = (task: Task, stage: TaskStage) =>
    action.run(async () => {
      await setTaskStatus(task.id, stage.status, stage.id)
      if (stage.status === 'done') await setTaskCompleted(task.id, workspaceId, true)
    })
  const reorder = (task: Task, offset: number) =>
    action.run(async () => {
      const siblings = visible.filter(
        t => t.listId === task.listId && (t.parentId ?? null) === (task.parentId ?? null)
      )
      const from = siblings.findIndex(t => t.id === task.id),
        to = from + offset
      if (to < 0 || to >= siblings.length) return
      ;[siblings[from], siblings[to]] = [siblings[to], siblings[from]]
      await db.transaction('rw', db.tasks, async () => {
        for (let i = 0; i < siblings.length; i++) await db.tasks.update(siblings[i].id, { sort: i })
      })
    })
  const card = (task: Task) => (
    <article
      className={`task-row ${view === 'board' ? 'task-board-card' : ''} ${task.parentId ? 'is-subtask' : ''}`}
      key={task.id}
      draggable
      onDragStart={e => e.dataTransfer.setData('text/atlas-task', task.id)}
    >
      <input
        type="checkbox"
        aria-label={`Complete ${task.title}`}
        checked={task.status === 'done'}
        onChange={e =>
          void action.run(() => setTaskCompleted(task.id, workspaceId, e.target.checked))
        }
      />
      <button
        className={`text-button task-row-title ${task.status === 'done' ? 'completed' : ''}`}
        onClick={() => selectTask(task.id)}
      >
        {task.parentId && <small>↳ </small>}
        {task.title}
        <span>
          {task.tags?.map(t => `#${t}`).join(' ')}
          {task.dueAt ? ` · Due ${new Date(task.dueAt).toLocaleDateString()}` : ''}
        </span>
      </button>
      <select
        className="select task-stage-select"
        aria-label={`Stage for ${task.title}`}
        value={stageFor(task)?.id ?? 'not-started'}
        onChange={e => {
          const stage = columns.find(s => s.id === e.target.value)
          if (stage) void changeStage(task, stage)
        }}
      >
        {columns.map(s => (
          <option key={s.id} value={s.id}>
            {s.title}
          </option>
        ))}
      </select>
      <div className="task-order">
        <button
          className="icon-button"
          aria-label={`Move ${task.title} up`}
          onClick={() => void reorder(task, -1)}
        >
          ↑
        </button>
        <button
          className="icon-button"
          aria-label={`Move ${task.title} down`}
          onClick={() => void reorder(task, 1)}
        >
          ↓
        </button>
      </div>
    </article>
  )
  return (
    <div className="planner-page tasks-workspace">
      <PageHeading
        eyebrow="ONE THING AT A TIME"
        title="Make room for progress"
        description="Small steps for big ideas, everyday life, and everything between."
      />
      <div className="task-workspace-layout">
        <aside className="planner-card task-list-sidebar">
          <button
            className={`list-link ${!activeList ? 'active' : ''}`}
            onClick={() => chooseList('')}
          >
            All tasks <span>{tasks.length}</span>
          </button>
          {lists.map(l => (
            <button
              className={`list-link ${listId === l.id ? 'active' : ''}`}
              key={l.id}
              onClick={() => chooseList(l.id)}
            >
              <span>
                {l.title}
                <small>{projects.find(p => p.id === l.projectId)?.title}</small>
              </span>
              <span>{tasks.filter(t => t.listId === l.id && t.status !== 'done').length}</span>
            </button>
          ))}
          <form
            onSubmit={e => {
              e.preventDefault()
              void action.run(async () => {
                if (!newList.trim()) return
                const id = crypto.randomUUID()
                await db.lists.add({
                  id,
                  workspaceId,
                  title: newList.trim(),
                  sort: Date.now(),
                  areaId: areas[0],
                })
                chooseList(id)
                setNewList('')
              })
            }}
          >
            <input
              id="new-list-title"
              className="input"
              aria-label="New list title"
              placeholder="New list…"
              value={newList}
              onChange={e => setNewList(e.target.value)}
              required
            />
            <button className="btn btn-secondary" disabled={action.busy}>
              ＋ Add list
            </button>
          </form>
        </aside>
        <div className="task-workspace-main">
          <div className="section-title">
            <h2>{activeList?.title ?? 'All tasks'}</h2>
            <div className="segmented-control">
              <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>
                List
              </button>
              <button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}>
                Board
              </button>
            </div>
          </div>
          {activeList && (
            <details className="list-settings">
              <summary>List settings</summary>
              <div className="planner-toolbar">
                <input
                  key={activeList.id}
                  className="input"
                  aria-label="List name"
                  defaultValue={activeList.title}
                  onBlur={e => {
                    if (e.target.value.trim())
                      void action.run(() =>
                        db.lists.update(activeList.id, { title: e.target.value.trim() })
                      )
                  }}
                />
                <select
                  className="select"
                  aria-label="List project"
                  value={activeList.projectId ?? ''}
                  onChange={e =>
                    void action.run(() =>
                      db.lists.update(activeList.id, { projectId: e.target.value || undefined })
                    )
                  }
                >
                  <option value="">Standalone list</option>
                  {projects.map(p => (
                    <option value={p.id} key={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                {activeList.projectId && (
                  <button
                    className="text-button"
                    onClick={() => openAtlasItem('project', activeList.projectId!)}
                  >
                    Open project ↗
                  </button>
                )}
                <button className="btn btn-secondary" onClick={() => setEditStages(!editStages)}>
                  Customize stages
                </button>
                <button
                  className="btn btn-ghost"
                  disabled={activeList.id === `inbox-${workspaceId}`}
                  onClick={() => {
                    if (confirm('Remove this list? Its tasks will move to Inbox.'))
                      void action.run(async () => {
                        const inboxId = `inbox-${workspaceId}`
                        if (!(await db.lists.get(inboxId)))
                          await db.lists.add({ id: inboxId, workspaceId, title: 'Inbox', sort: -1 })
                        for (const t of tasks.filter(t => t.listId === activeList.id))
                          await moveTask(t.id, inboxId)
                        await db.taskStages.where('listId').equals(activeList.id).delete()
                        await db.lists.delete(activeList.id)
                        chooseList('')
                      })
                  }}
                >
                  Remove list
                </button>
              </div>
            </details>
          )}
          {editStages && activeList && <StageEditor key={activeList.id} listId={activeList.id} />}
          <div className="planner-toolbar">
            <input
              className="input"
              aria-label="Search tasks"
              placeholder="Filter tasks or tags…"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            <select
              className="select"
              aria-label="Task status filter"
              value={status}
              onChange={e => setStatus(e.target.value)}
            >
              <option value="">Every status</option>
              {taskStatuses.map(s => (
                <option key={s.status} value={s.status}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
          <form
            className="planner-toolbar"
            onSubmit={e => {
              e.preventDefault()
              void action.run(async () => {
                await createTask(workspaceId, title, {
                  listId: activeList?.id,
                  areaId: areas[0] || activeList?.areaId,
                })
                setTitle('')
              })
            }}
          >
            <input
              className="input"
              aria-label="New task title"
              placeholder={`Add a task to ${activeList?.title ?? 'Inbox'}…`}
              value={title}
              onChange={e => setTitle(e.target.value)}
              required
            />
            <button className="btn btn-primary" disabled={action.busy}>
              ＋ Add task
            </button>
          </form>
          {view === 'list' ? (
            <div className="planner-card task-rows">
              {visible.map(card)}
              {!visible.length && (
                <p className="planner-empty">A clear list. Add a next step when you’re ready.</p>
              )}
            </div>
          ) : (
            <div className="stage-board">
              {columns.map(s => (
                <section
                  className="stage-column"
                  key={s.id}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault()
                    const task = visible.find(
                      t => t.id === e.dataTransfer.getData('text/atlas-task')
                    )
                    if (task) void changeStage(task, s)
                  }}
                >
                  <h3>
                    <span className={`stage-dot stage-${s.status}`} />
                    {s.title}
                    <small>{visible.filter(t => stageFor(t)?.id === s.id).length}</small>
                  </h3>
                  {visible.filter(t => stageFor(t)?.id === s.id).map(card)}
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
      {action.feedback}
      <TaskDetailModal
        taskId={selectedTaskId}
        isOpen={!!selectedTaskId}
        onClose={() => selectTask(null)}
      />
    </div>
  )
}
function StageEditor({ listId }: { listId: string }) {
  const stages = useLiveQuery(
    () => db.taskStages.where('listId').equals(listId).sortBy('sort'),
    [listId],
    []
  )
  const [title, setTitle] = useState(''),
    [status, setStatus] = useState<TaskStage['status']>('not-started')
  const action = useAction()
  return (
    <section className="planner-card">
      <h3>Stages for this list</h3>
      <p className="muted">
        Name your own workflow. Each stage uses a task status so completion stays consistent.
      </p>
      {stages.map((s, index) => (
        <div className="planner-toolbar" key={s.id}>
          <input
            className="input"
            aria-label="Stage name"
            defaultValue={s.title}
            onBlur={e => {
              if (e.target.value.trim())
                void action.run(() => db.taskStages.update(s.id, { title: e.target.value.trim() }))
            }}
          />
          <select
            className="select"
            aria-label={`${s.title} underlying status`}
            value={s.status}
            onChange={e => {
              const next = e.target.value as TaskStage['status']
              void action.run(async () => {
                await db.transaction('rw', [db.taskStages, db.tasks], async () => {
                  await db.taskStages.update(s.id, { status: next })
                  await db.tasks
                    .where('listId')
                    .equals(listId)
                    .filter(t => t.stageId === s.id)
                    .modify({ status: next })
                })
              })
            }}
          >
            {taskStatuses.map(t => (
              <option key={t.status} value={t.status}>
                {t.title}
              </option>
            ))}
          </select>
          <button
            className="icon-button"
            aria-label={`Move ${s.title} up`}
            disabled={!index}
            onClick={() =>
              void action.run(async () => {
                const next = [...stages]
                ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
                await db.transaction('rw', db.taskStages, async () => {
                  for (let i = 0; i < next.length; i++)
                    await db.taskStages.update(next[i].id, { sort: i })
                })
              })
            }
          >
            ↑
          </button>
          <button
            className="icon-button"
            aria-label={`Remove stage ${s.title}`}
            onClick={() =>
              void action.run(async () => {
                await db.transaction('rw', [db.tasks, db.taskStages], async () => {
                  await db.tasks
                    .where('listId')
                    .equals(listId)
                    .filter(t => t.stageId === s.id)
                    .modify({ stageId: undefined })
                  await db.taskStages.delete(s.id)
                })
              })
            }
          >
            ×
          </button>
        </div>
      ))}
      <form
        className="planner-toolbar"
        onSubmit={e => {
          e.preventDefault()
          void action.run(async () => {
            if (!title.trim()) return
            await db.taskStages.add({
              id: crypto.randomUUID(),
              listId,
              title: title.trim(),
              status,
              sort: stages.length ? Math.max(...stages.map(s => s.sort)) + 1 : 0,
            })
            setTitle('')
          })
        }}
      >
        <input
          className="input"
          aria-label="New stage name"
          placeholder="Scripting, filming, editing…"
          value={title}
          onChange={e => setTitle(e.target.value)}
          required
        />
        <select
          className="select"
          aria-label="New stage status"
          value={status}
          onChange={e => setStatus(e.target.value as TaskStage['status'])}
        >
          {taskStatuses.map(t => (
            <option key={t.status} value={t.status}>
              {t.title}
            </option>
          ))}
        </select>
        <button className="btn btn-secondary">Add stage</button>
      </form>
      {action.feedback}
    </section>
  )
}
