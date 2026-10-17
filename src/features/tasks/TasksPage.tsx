import { useAction } from '../planner/plannerHooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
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
import { applyView, dateForBucket, deleteView, emptyViewConfig, groupItems, isSameConfig, saveView, updateView, type FieldDef, type Group, type ViewConfig } from '../../lib/views'
import { TASK_VIEW_SCOPE, taskFields } from '../../lib/taskFields'
import { setTaskCompleted } from '../../lib/life'
import { useAtlasItemSelection } from '../../lib/itemSelection'
import { onCreateTaskList } from '../../lib/events'
import { parseHash } from '../../lib/routes'
import { inSelectedAreas, useAreaSelection } from '../../lib/areaSelection'
import { openAtlasItem } from '../../lib/navigation'
import TaskDetailModal from '../../components/TaskDetailModal'
import SavedViewsBar from '../../components/views/SavedViewsBar'
import ViewControls from '../../components/views/ViewControls'
import { PageHeading } from '../planner/PlannerShared'
import './task-board.css'
import './tasks.css'

type Column = Pick<TaskStage, 'id' | 'listId' | 'title' | 'status' | 'sort'>
// Sortable ids carry the column so a task shown in two label columns stays unique.
const SEP = '::'
const sortableId = (groupKey: string, taskId: string) => `${groupKey}${SEP}${taskId}`
const parseSortableId = (id: string) => {
  const at = id.lastIndexOf(SEP)
  return at < 0 ? { groupKey: '', taskId: id } : { groupKey: id.slice(0, at), taskId: id.slice(at + SEP.length) }
}

type CardProps = {
  task: Task
  labels: TaskLabel[]
  subtaskCount: number
  columns: Column[]
  stage?: Column
  board: boolean
  overlay?: boolean
  dragDisabled?: boolean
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

function SortableTaskCard(props: CardProps & { sortableId: string }) {
  const disabled = !!props.task.archived || !!props.dragDisabled
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: props.sortableId, disabled })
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
            <button
              ref={setActivatorNodeRef}
              className="task-grip"
              aria-label={`Drag ${props.task.title}`}
              title={props.dragDisabled ? 'Remove the sort to arrange by hand' : 'Drag to move'}
              disabled={disabled}
              {...attributes}
              {...listeners}
            >
              ⋮⋮
            </button>
          )
        }
      />
    </article>
  )
}

function BoardColumn({ id, title, count, dotClass, color, children }: { id: string; title: string; count: number; dotClass?: string; color?: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <section ref={setNodeRef} className={`stage-column ${isOver ? 'is-over' : ''}`}>
      <h3>
        <span className={`stage-dot ${dotClass ?? ''}`} style={color ? { background: color } : undefined} />
        {title}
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
  const areaRecords = useLiveQuery(() => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'), [workspaceId], [])
  const savedViews = useLiveQuery(
    () => db.views.where('scope').equals(TASK_VIEW_SCOPE).filter(v => v.workspaceId === workspaceId).sortBy('sort'),
    [workspaceId],
    []
  )
  const areas = useAreaSelection()
  // "#/tasks/list/<id>" picks a list; otherwise the last one used is remembered.
  const listFromHash = () => {
    const { route, params } = parseHash(window.location.hash)
    return route === 'tasks' && params[0] === 'list' ? params[1] ?? '' : null
  }
  const [listId, setListId] = useState(() => listFromHash() ?? localStorage.getItem('atlas-active-list') ?? '')
  useEffect(() => {
    const onHash = () => {
      const id = listFromHash()
      if (id !== null) setListId(id)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const [view, setView] = useState<'list' | 'board'>(() => (localStorage.getItem('atlas-task-view') === 'board' ? 'board' : 'list')),
    [query, setQuery] = useState(''),
    [title, setTitle] = useState(''),
    [newList, setNewList] = useState(''),
    [editStages, setEditStages] = useState(false),
    [showArchived, setShowArchived] = useState(false),
    [activeDragId, setActiveDragId] = useState<string | null>(null),
    [viewConfig, setViewConfig] = useState<ViewConfig>(emptyViewConfig),
    [activeViewId, setActiveViewId] = useState<string | null>(() => localStorage.getItem('atlas-task-saved-view'))
  const loadedViewRef = useRef<string | null>(null)
  const [selectedTaskId, selectTask] = useAtlasItemSelection('task')
  useEffect(() => localStorage.setItem('atlas-task-view', view), [view])
  useEffect(() => {
    if (activeViewId) localStorage.setItem('atlas-task-saved-view', activeViewId)
    else localStorage.removeItem('atlas-task-saved-view')
  }, [activeViewId])
  // Load the remembered view's settings once its record arrives.
  useEffect(() => {
    if (!activeViewId || loadedViewRef.current === activeViewId) return
    const saved = savedViews.find(v => v.id === activeViewId)
    if (!saved) return
    loadedViewRef.current = activeViewId
    setViewConfig(saved.config)
    if (saved.config.layout) setView(saved.config.layout)
  }, [activeViewId, savedViews])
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
  // Mouse drags start after a short move; touch drags need a press-and-hold so a
  // plain swipe on the grip still scrolls the board instead of lifting the card.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  // On a phone the board shows one column at a time, so the default autoscroll
  // (up to 2000px/s) flings a dragged card past every column. Scroll gently there.
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 760px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const update = () => setPhone(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const autoScroll = useMemo(() => (phone ? { acceleration: 3, threshold: { x: 0.12, y: 0.2 } } : undefined), [phone])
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
  const fields = useMemo(() => taskFields({ lists, areas: areaRecords, labels, tasks }), [lists, areaRecords, labels, tasks])
  const base = allTasks.filter(
    t =>
      (showArchived ? !!t.archived : !t.archived) &&
      (!activeList || t.listId === activeList.id) &&
      inSelectedAreas(t.areaId, areas) &&
      `${t.title} ${t.tags?.join(' ') ?? ''}`.toLowerCase().includes(query.toLowerCase())
  )
  const visible = applyView(base, viewConfig, fields)
  const dragDisabled = viewConfig.sort.length > 0
  const groupField: FieldDef<Task> | undefined = viewConfig.groupBy ? fields.find(f => f.id === viewConfig.groupBy) : undefined
  // The board groups by stage unless the view asks for another property.
  const boardGroupField = view === 'board' && groupField && groupField.id !== 'status' ? groupField : undefined
  const groups: Group<Task>[] | null = groupField ? groupItems(visible, groupField) : null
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

  const currentConfig = (): ViewConfig => ({ ...viewConfig, layout: view })
  const activeView = savedViews.find(v => v.id === activeViewId) ?? null
  const dirty = activeView ? !isSameConfig(currentConfig(), activeView.config) : false
  const selectView = (id: string | null) => {
    setActiveViewId(id)
    loadedViewRef.current = id
    const saved = id ? savedViews.find(v => v.id === id) : null
    setViewConfig(saved ? saved.config : emptyViewConfig())
    if (saved?.config.layout) setView(saved.config.layout)
  }

  // Dropping a card into a grouped column assigns that group's value.
  const assignGroup = async (task: Task, field: FieldDef<Task>, targetKey: string, sourceKey: string) => {
    if (targetKey === sourceKey) return
    if (field.type === 'date') {
      const value = dateForBucket(targetKey)
      if (value !== undefined && field.set) await field.set(task, value)
      return
    }
    if (field.type === 'multiSelect') {
      if (targetKey && field.set) await field.set(task, targetKey)
      if (field.unset) {
        if (sourceKey) await field.unset(task, sourceKey)
        else if (!targetKey) for (const existing of (field.get(task) as string[]) ?? []) await field.unset(task, existing)
      }
      if (!targetKey && !sourceKey) return
      return
    }
    if (field.set) await field.set(task, targetKey || null)
  }

  const onDragStart = ({ active }: DragStartEvent) => setActiveDragId(String(active.id))
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveDragId(null)
    if (!over || dragDisabled) return
    const { taskId, groupKey: fromKey } = parseSortableId(String(active.id))
    const overId = String(over.id)
    if (String(active.id) === overId) return
    const activeTask = visible.find(t => t.id === taskId)
    if (!activeTask) return

    if (view === 'board' && !boardGroupField) {
      let column: Column | undefined
      let index = 0
      if (overId.startsWith('column:')) {
        column = columns.find(c => `column:${c.id}` === overId)
        if (!column) return
        index = columnTasks(column).filter(t => t.id !== taskId).length
      } else {
        const overTaskId = parseSortableId(overId).taskId
        const overTask = visible.find(t => t.id === overTaskId)
        column = overTask && stageFor(overTask)
        if (!column || !overTask) return
        const before = columnTasks(column)
        const items = before.filter(t => t.id !== taskId)
        index = items.findIndex(t => t.id === overTaskId)
        const activeBefore = before.findIndex(t => t.id === taskId)
        const overBefore = before.findIndex(t => t.id === overTaskId)
        if (activeBefore >= 0 && activeBefore < overBefore) index += 1
      }
      const target = column
      void action.run(() => dropTask(taskId, { columnTasks: columnTasks(target).filter(t => t.id !== taskId), index, stage: target, workspaceId }))
      return
    }

    if (groups && groupField) {
      // Grouped list or grouped board: the target group comes from the drop id.
      let targetKey: string
      let index: number
      if (overId.startsWith('group:')) {
        targetKey = overId.slice('group:'.length)
        index = (groups.find(g => g.key === targetKey)?.items ?? []).filter(t => t.id !== taskId).length
      } else {
        const parsed = parseSortableId(overId)
        targetKey = parsed.groupKey
        const group = groups.find(g => g.key === targetKey)
        if (!group) return
        const items = group.items.filter(t => t.id !== taskId)
        index = items.findIndex(t => t.id === parsed.taskId)
        const activeBefore = group.items.findIndex(t => t.id === taskId)
        const overBefore = group.items.findIndex(t => t.id === parsed.taskId)
        if (activeBefore >= 0 && activeBefore < overBefore) index += 1
      }
      const group = groups.find(g => g.key === targetKey)
      if (!group) return
      void action.run(async () => {
        await assignGroup(activeTask, groupField, targetKey, fromKey)
        await dropTask(taskId, { columnTasks: group.items.filter(t => t.id !== taskId), index, stage: null, workspaceId })
      })
      return
    }

    const items = visible.filter(t => t.id !== taskId)
    const overTaskId = parseSortableId(overId).taskId
    let index = items.findIndex(t => t.id === overTaskId)
    if (index < 0) return
    const activeBefore = visible.findIndex(t => t.id === taskId)
    const overBefore = visible.findIndex(t => t.id === overTaskId)
    if (activeBefore < overBefore) index += 1
    void action.run(() => dropTask(taskId, { columnTasks: items, index, stage: null, workspaceId }))
  }

  const cardProps = (task: Task): CardProps => ({
    task,
    labels,
    subtaskCount: subtaskCounts.get(task.id) ?? 0,
    columns,
    stage: stageFor(task),
    board: view === 'board',
    dragDisabled,
    onToggleDone: done => void action.run(() => setTaskCompleted(task.id, workspaceId, done)),
    onOpen: () => selectTask(task.id),
    onStage: stage => void changeStage(task, stage),
    onRestore: () => void action.run(() => archiveTask(task.id, false)),
  })
  const activeDragTask = activeDragId ? visible.find(t => t.id === parseSortableId(activeDragId).taskId) : undefined
  const groupHeader = (group: Group<Task>) => (
    <div className="view-group-header">
      <span className="view-group-swatch" style={group.color ? { background: group.color } : undefined} />
      {group.label} <small>{group.items.length}</small>
    </div>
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
          <SavedViewsBar
            views={savedViews}
            activeId={activeViewId}
            dirty={dirty}
            onSelect={selectView}
            onSave={name =>
              void action.run(async () => {
                const id = await saveView(workspaceId, TASK_VIEW_SCOPE, name, currentConfig())
                loadedViewRef.current = id
                setActiveViewId(id)
              })
            }
            onUpdate={() => activeView && void action.run(() => updateView(activeView.id, { config: currentConfig() }))}
            onRename={name => activeView && void action.run(() => updateView(activeView.id, { name }))}
            onDelete={() =>
              activeView &&
              void action.run(async () => {
                await deleteView(activeView.id)
                setActiveViewId(null)
              })
            }
          />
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
            <ViewControls fields={fields} config={viewConfig} onChange={setViewConfig} />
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
          <DndContext sensors={sensors} autoScroll={autoScroll} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveDragId(null)}>
            {view === 'list' ? (
              <div className="planner-card task-rows">
                {groups && groupField ? (
                  groups
                    .filter(g => g.items.length)
                    .map(group => (
                      <div className="view-group" key={group.key}>
                        {groupHeader(group)}
                        <SortableContext items={group.items.map(t => sortableId(group.key, t.id))} strategy={verticalListSortingStrategy}>
                          {group.items.map(task => (
                            <SortableTaskCard key={sortableId(group.key, task.id)} sortableId={sortableId(group.key, task.id)} {...cardProps(task)} />
                          ))}
                        </SortableContext>
                      </div>
                    ))
                ) : (
                  <SortableContext items={visible.map(t => t.id)} strategy={verticalListSortingStrategy}>
                    {visible.map(task => (
                      <SortableTaskCard key={task.id} sortableId={task.id} {...cardProps(task)} />
                    ))}
                  </SortableContext>
                )}
                {!visible.length && (
                  <p className="planner-empty">
                    {showArchived ? 'Nothing archived here.' : 'A clear list. Add a next step when you’re ready.'}
                  </p>
                )}
              </div>
            ) : boardGroupField && groups ? (
              <div className="stage-board">
                {groups.map(group => (
                  <BoardColumn key={group.key} id={`group:${group.key}`} title={group.label} count={group.items.length} color={group.color}>
                    <SortableContext items={group.items.map(t => sortableId(group.key, t.id))} strategy={verticalListSortingStrategy}>
                      {group.items.map(task => (
                        <SortableTaskCard key={sortableId(group.key, task.id)} sortableId={sortableId(group.key, task.id)} {...cardProps(task)} />
                      ))}
                    </SortableContext>
                    {!group.items.length && <p className="stage-empty">Drop a card here</p>}
                  </BoardColumn>
                ))}
              </div>
            ) : (
              <div className="stage-board">
                {columns.map(column => {
                  const items = columnTasks(column)
                  return (
                    <BoardColumn key={column.id} id={`column:${column.id}`} title={column.title} count={items.length} dotClass={`stage-${column.status}`}>
                      <SortableContext items={items.map(t => t.id)} strategy={verticalListSortingStrategy}>
                        {items.map(task => (
                          <SortableTaskCard key={task.id} sortableId={task.id} {...cardProps(task)} />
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
