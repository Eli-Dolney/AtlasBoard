import { useAction } from '../planner/plannerHooks'
import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { db, type Task, type TaskLabel, type TaskStage } from '../../lib/db'
import { createTask, moveTask, setTaskStatus, taskStatuses, workspaceTasks } from '../../lib/planner'
import { archiveDoneTasks, archiveTask, checklistProgress, dropTask, dueBadge } from '../../lib/tasks'
import { setTaskCompleted } from '../../lib/life'
import { useAtlasItemSelection } from '../../lib/itemSelection'
import { onOpenTask, onCreateTaskList } from '../../lib/events'
import { inSelectedAreas, useAreaSelection } from '../../lib/areaSelection'
import { openAtlasItem } from '../../lib/navigation'
import TaskDetailModal from '../../components/TaskDetailModal'
import { PageHeading } from '../planner/PlannerShared'
import './tasks.css'

type Column = Pick<TaskStage, 'id' | 'listId' | 'title' | 'status' | 'sort'>

type CardProps = {
  task: Task
  labels: TaskLabel[]
  subtaskCount: number
  columns: Column[]
  stage?: Column
  board: boolean
  overlay?: boolean
  onToggleDone: (done: boolean) => void
  onOpen: () => void
  onStage: (stage: Column) => void
  onRestore: () => void
}

function TaskCardBody({ task, labels, subtaskCount, columns, stage, board, overlay, onToggleDone, onOpen, onStage, onRestore, grip }: CardProps & { grip?: React.ReactNode }) {
  const chips = (task.labelIds ?? []).map(id => labels.find(l => l.id === id)).filter((l): l is TaskLabel => !!l)
  const progress = checklistProgress(task)
  const due = dueBadge(task)
  return (
    <>
      {grip}
      <input
        type="checkbox"
        aria-label={`Complete ${task.title}`}
        checked={task.status === 'done'}
        disabled={overlay}
        onChange={e => onToggleDone(e.target.checked)}
      />
      <button className={`text-button task-row-title ${task.status === 'done' ? 'completed' : ''}`} onClick={onOpen} disabled={overlay}>
        {chips.length > 0 && (
          <span className="task-labels">
            {chips.map(l => (
              <span key={l.id} className={`label-chip ${l.name ? '' : 'is-bare'}`} style={{ background: l.color }} title={l.name || 'Label'}>
                {l.name}
              </span>
            ))}
          </span>
        )}
        {task.parentId && <small>↳ </small>}
        {task.title}
        <span className="task-meta-row">
          {due && <span className={`due-badge is-${due.tone}`}>{due.text}</span>}
          {progress.total > 0 && (
            <span className={`checklist-badge ${progress.done === progress.total ? 'is-complete' : ''}`}>☑ {progress.done}/{progress.total}</span>
          )}
          {subtaskCount > 0 && <span className="meta-badge">↳ {subtaskCount}</span>}
          {task.recurrence && task.recurrence !== 'none' && <span className="meta-badge" title={`Repeats ${task.recurrence}`}>↻</span>}
          {task.description && <span className="meta-badge" title="Has a description">≡</span>}
          {task.tags?.length ? <span className="meta-badge">{task.tags.map(t => `#${t}`).join(' ')}</span> : null}
          {task.archived && <span className="meta-badge">Archived</span>}
        </span>
      </button>
      {task.archived ? (
        <button className="btn btn-secondary btn-sm" onClick={onRestore} disabled={overlay}>
          Restore
        </button>
      ) : (
        <select
          className={`select task-stage-select ${board ? 'is-board' : ''}`}
          aria-label={`Stage for ${task.title}`}
          value={stage?.id ?? 'not-started'}
          disabled={overlay}
          onChange={e => {
            const next = columns.find(s => s.id === e.target.value)
            if (next) onStage(next)
          }}
        >
          {columns.map(s => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      )}
    </>
  )
}

function SortableTaskCard(props: CardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: props.task.id, disabled: !!props.task.archived })
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`task-row ${props.board ? 'task-board-card' : ''} ${props.task.parentId ? 'is-subtask' : ''} ${isDragging ? 'is-dragging' : ''} ${props.task.archived ? 'is-archived' : ''}`}
    >
      <TaskCardBody
        {...props}
        grip={
          !props.task.archived && (
            <button ref={setActivatorNodeRef} className="task-grip" aria-label={`Drag ${props.task.title}`} {...attributes} {...listeners}>
              ⋮⋮
            </button>
          )
        }
      />
    </article>
  )
}

function BoardColumn({ column, children, count }: { column: Column; children: React.ReactNode; count: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${column.id}` })
  return (
    <section ref={setNodeRef} className={`stage-column ${isOver ? 'is-over' : ''}`}>
      <h3>
        <span className={`stage-dot stage-${column.status}`} />
        {column.title}
        <small>{count}</small>
      </h3>
      {children}
    </section>
  )
}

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
  const allTasks = useLiveQuery(() => workspaceTasks(workspaceId), [workspaceId], [])
  const labels = useLiveQuery(() => db.taskLabels.where('workspaceId').equals(workspaceId).sortBy('sort'), [workspaceId], [])
  const areas = useAreaSelection()
  const [listId, setListId] = useState(() => localStorage.getItem('atlas-active-list') ?? '')
  const [view, setView] = useState<'list' | 'board'>(() => (localStorage.getItem('atlas-task-view') === 'board' ? 'board' : 'list')),
    [query, setQuery] = useState(''),
    [status, setStatus] = useState(''),
    [title, setTitle] = useState(''),
    [newList, setNewList] = useState(''),
    [editStages, setEditStages] = useState(false),
    [showArchived, setShowArchived] = useState(false),
    [activeDragId, setActiveDragId] = useState<string | null>(null)
  const [selectedTaskId, selectTask] = useAtlasItemSelection('task')
  useEffect(() => onOpenTask(({ taskId }) => selectTask(taskId)), [selectTask])
  useEffect(() => localStorage.setItem('atlas-task-view', view), [view])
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
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const chooseList = (id: string) => {
    setListId(id)
    localStorage.setItem('atlas-active-list', id)
  }
  const tasks = useMemo(() => allTasks.filter(t => !t.archived), [allTasks])
  const archivedCount = allTasks.filter(t => t.archived && (!activeList || t.listId === activeList.id)).length
  const subtaskCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const t of tasks) if (t.parentId) counts.set(t.parentId, (counts.get(t.parentId) ?? 0) + 1)
    return counts
  }, [tasks])
  const visible = allTasks.filter(
    t =>
      (showArchived ? !!t.archived : !t.archived) &&
      (!activeList || t.listId === activeList.id) &&
      inSelectedAreas(t.areaId, areas) &&
      (!status || t.status === status) &&
      `${t.title} ${t.tags?.join(' ') ?? ''}`.toLowerCase().includes(query.toLowerCase())
  )
  const columns: Column[] = [
    ...stages,
    ...taskStatuses
      .filter(s => !stages.some(stage => stage.status === s.status))
      .map((s, i) => ({ id: s.status, listId, title: s.title, status: s.status, sort: i })),
  ]
  const stageFor = (task: Task) =>
    columns.find(s => s.id === task.stageId && s.status === (task.status ?? 'not-started')) ??
    columns.find(s => s.status === (task.status ?? 'not-started'))
  const columnTasks = (column: Column) => visible.filter(t => stageFor(t)?.id === column.id)
  const changeStage = (task: Task, stage: Column) =>
    action.run(async () => {
      await setTaskStatus(task.id, stage.status, stage.id)
      if (stage.status === 'done') await setTaskCompleted(task.id, workspaceId, true)
    })

  const onDragStart = ({ active }: DragStartEvent) => setActiveDragId(String(active.id))
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveDragId(null)
    if (!over) return
    const taskId = String(active.id)
    const overId = String(over.id)
    if (taskId === overId) return
    const activeTask = visible.find(t => t.id === taskId)
    if (!activeTask) return
    if (view === 'board') {
      let column: Column | undefined
      let index = 0
      if (overId.startsWith('column:')) {
        column = columns.find(c => `column:${c.id}` === overId)
        if (!column) return
        index = columnTasks(column).filter(t => t.id !== taskId).length
      } else {
        const overTask = visible.find(t => t.id === overId)
        column = overTask && stageFor(overTask)
        if (!column || !overTask) return
        const before = columnTasks(column)
        const items = before.filter(t => t.id !== taskId)
        index = items.findIndex(t => t.id === overId)
        const activeBefore = before.findIndex(t => t.id === taskId)
        const overBefore = before.findIndex(t => t.id === overId)
        if (activeBefore >= 0 && activeBefore < overBefore) index += 1
      }
      const target = column
      void action.run(() => dropTask(taskId, { columnTasks: columnTasks(target).filter(t => t.id !== taskId), index, stage: target, workspaceId }))
    } else {
      const items = visible.filter(t => t.id !== taskId)
      let index = items.findIndex(t => t.id === overId)
      if (index < 0) return
      const activeBefore = visible.findIndex(t => t.id === taskId)
      const overBefore = visible.findIndex(t => t.id === overId)
      if (activeBefore < overBefore) index += 1
      void action.run(() => dropTask(taskId, { columnTasks: items, index, stage: null, workspaceId }))
    }
  }

  const cardProps = (task: Task): CardProps => ({
    task,
    labels,
    subtaskCount: subtaskCounts.get(task.id) ?? 0,
    columns,
    stage: stageFor(task),
    board: view === 'board',
    onToggleDone: done => void action.run(() => setTaskCompleted(task.id, workspaceId, done)),
    onOpen: () => selectTask(task.id),
    onStage: stage => void changeStage(task, stage),
    onRestore: () => void action.run(() => archiveTask(task.id, false)),
  })
  const activeDragTask = activeDragId ? visible.find(t => t.id === activeDragId) : undefined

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
                        for (const t of allTasks.filter(t => t.listId === activeList.id))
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
            {activeList && !showArchived && (
              <button
                className="btn btn-ghost"
                disabled={!tasks.some(t => t.listId === activeList.id && t.status === 'done')}
                onClick={() => void action.run(() => archiveDoneTasks(activeList.id))}
                title="Move every finished task in this list to the archive"
              >
                Archive done
              </button>
            )}
            <button
              className={`btn btn-ghost ${showArchived ? 'is-active' : ''}`}
              aria-pressed={showArchived}
              onClick={() => setShowArchived(v => !v)}
            >
              {showArchived ? 'Back to active' : `Archived (${archivedCount})`}
            </button>
          </div>
          {!showArchived && (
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
          )}
          <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveDragId(null)}>
            {view === 'list' ? (
              <div className="planner-card task-rows">
                <SortableContext items={visible.map(t => t.id)} strategy={verticalListSortingStrategy}>
                  {visible.map(task => (
                    <SortableTaskCard key={task.id} {...cardProps(task)} />
                  ))}
                </SortableContext>
                {!visible.length && (
                  <p className="planner-empty">
                    {showArchived ? 'Nothing archived here.' : 'A clear list. Add a next step when you’re ready.'}
                  </p>
                )}
              </div>
            ) : (
              <div className="stage-board">
                {columns.map(column => {
                  const items = columnTasks(column)
                  return (
                    <BoardColumn key={column.id} column={column} count={items.length}>
                      <SortableContext items={items.map(t => t.id)} strategy={verticalListSortingStrategy}>
                        {items.map(task => (
                          <SortableTaskCard key={task.id} {...cardProps(task)} />
                        ))}
                      </SortableContext>
                      {!items.length && <p className="stage-empty">Drop a card here</p>}
                    </BoardColumn>
                  )
                })}
              </div>
            )}
            <DragOverlay dropAnimation={null}>
              {activeDragTask && (
                <article className={`task-row drag-overlay-card ${view === 'board' ? 'task-board-card' : ''}`}>
                  <TaskCardBody {...cardProps(activeDragTask)} overlay grip={<span className="task-grip">⋮⋮</span>} />
                </article>
              )}
            </DragOverlay>
          </DndContext>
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
