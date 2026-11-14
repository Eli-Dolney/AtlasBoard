import { useState, useEffect } from 'react'
import { db, type Task, type TaskList } from '../lib/db'
import { defaultAreaId } from '../lib/lifeBootstrap'
import { safeUrl } from '../lib/capture'
import LinkBadge from './LinkBadge'
import { useLiveQuery } from 'dexie-react-hooks'
import { setTaskCompleted } from '../lib/life'
import { createTask, deleteLinkedItem, localDate, moveTask, setTaskStatus } from '../lib/planner'
import { toLocalDateTime } from '../lib/calendar'
import { openAtlasItem } from '../lib/navigation'
import RelatedMindMaps from './RelatedMindMaps'
import {
  LABEL_COLORS,
  addChecklistItem,
  archiveTask,
  checklistProgress,
  createLabel,
  deleteLabel,
  ensureDefaultLabels,
  removeChecklistItem,
  toggleTaskLabel,
  updateChecklistItem,
} from '../lib/tasks'

const repeatOptions: { value: NonNullable<Task['recurrence']>; label: string }[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
]

interface TaskDetailModalProps {
  taskId: string | null
  isOpen: boolean
  onClose: () => void
}

const priorityOptions = [
  { value: 'low', label: 'Low', color: 'var(--priority-low)' },
  { value: 'medium', label: 'Medium', color: 'var(--priority-medium)' },
  { value: 'high', label: 'High', color: 'var(--priority-high)' },
]

const statusOptions = [
  { value: 'not-started', label: 'To Do', color: 'var(--status-todo)' },
  { value: 'in-progress', label: 'In Progress', color: 'var(--status-in-progress)' },
  { value: 'blocked', label: 'Blocked', color: 'var(--status-blocked)' },
  { value: 'done', label: 'Done', color: 'var(--status-done)' },
]

export function TaskDetailModal({ taskId, isOpen, onClose }: TaskDetailModalProps) {
  const task = useLiveQuery(
    async () => taskId ? db.tasks.get(taskId) : undefined,
    [taskId]
  )

  const lists = useLiveQuery(
    async () => { const current = task && await db.lists.get(task.listId); return current ? db.lists.where('workspaceId').equals(current.workspaceId).toArray() : [] },
    [task?.listId],
    [] as TaskList[]
  )
  const currentWorkspaceId = lists.find(l => l.id === task?.listId)?.workspaceId
  const areas = useLiveQuery(() => db.areas.where('workspaceId').equals(currentWorkspaceId ?? '').toArray(), [currentWorkspaceId], [])
  const children = useLiveQuery(() => db.tasks.filter(t => t.parentId === taskId && t.listId === task?.listId).sortBy('sort'), [taskId, task?.listId], [])
  const stages = useLiveQuery(() => db.taskStages.where('listId').equals(task?.listId ?? '').sortBy('sort'), [task?.listId], [])
  const [subtaskTitle, setSubtaskTitle] = useState('')
  const [error, setError] = useState('')
  const labels = useLiveQuery(() => db.taskLabels.where('workspaceId').equals(currentWorkspaceId ?? '').sortBy('sort'), [currentWorkspaceId], [])
  const [checklistText, setChecklistText] = useState('')
  const [newLabel, setNewLabel] = useState({ name: '', color: LABEL_COLORS[0].value })
  const [manageLabels, setManageLabels] = useState(false)
  useEffect(() => {
    if (currentWorkspaceId) void ensureDefaultLabels(currentWorkspaceId)
  }, [currentWorkspaceId])
  useEffect(() => { if (!isOpen) return; const close = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close) }, [isOpen, onClose])

  const [editedTask, setEditedTask] = useState<Partial<Task>>({})
  const [newTag, setNewTag] = useState('')

  useEffect(() => {
    if (task) {
      setEditedTask({
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        assignee: task.assignee,
        dueAt: task.dueAt,
        estimateMinutes: task.estimateMinutes,
        tags: task.tags || [],
        listId: task.listId,
        areaId: task.areaId,
        scheduledStartAt: task.scheduledStartAt,
        scheduledEndAt: task.scheduledEndAt,
        recurrence: task.recurrence ?? 'none',
        url: task.url,
      })
    }
  }, [task])

  if (!isOpen || !task) return null

  const updateTask = async (updates: Partial<Task>) => {
    setEditedTask(prev => ({ ...prev, ...updates }))
    try {
      if (updates.listId && updates.listId !== task.listId) await moveTask(task.id, updates.listId)
      else await db.tasks.update(task.id, updates)
      setError('')
    } catch { setError('Unable to save this change. Please try again.') }
  }

  const handleAddTag = () => {
    if (!newTag.trim()) return
    const currentTags = editedTask.tags || []
    if (!currentTags.includes(newTag.trim())) {
      updateTask({ tags: [...currentTags, newTag.trim()] })
    }
    setNewTag('')
  }

  const handleRemoveTag = (tag: string) => {
    const currentTags = editedTask.tags || []
    updateTask({ tags: currentTags.filter(t => t !== tag) })
  }

  const handleDelete = async () => {
    if (window.confirm('Are you sure you want to delete this task?')) {
      await deleteLinkedItem('task', task.id)
      onClose()
    }
  }

  const currentList = lists.find(l => l.id === task.listId)
  const changeStatus=async(status:NonNullable<Task['status']>)=>{setEditedTask(prev=>({...prev,status}));if(status==='done'&&currentList)await setTaskCompleted(task.id,currentList.workspaceId,true);else await setTaskStatus(task.id,status)}

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Task details" onClick={e => e.stopPropagation()} style={{ maxWidth: '700px' }}>
        <div className="modal-header">
          <div className="flex items-center gap-3">
            <div
              className="status-dot"
              style={{ 
                background: statusOptions.find(s => s.value === editedTask.status)?.color || 'var(--status-todo)',
                width: 12,
                height: 12
              }}
            />
            <input
              type="text"
              className="text-lg font-semibold bg-transparent border-none outline-none flex-1"
              style={{ color: 'var(--text-primary)' }}
              value={editedTask.title || ''}
              onChange={e => updateTask({ title: e.target.value })}
              aria-label="Task title" placeholder="Task title..."
            />
          </div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          {/* Status & Priority Row */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div><label className="text-caption block mb-2">Life Area</label><select className="select w-full" value={editedTask.areaId || defaultAreaId(currentWorkspaceId ?? 'default-ws')} onChange={e=>updateTask({areaId:e.target.value})}>{areas.map(a=><option key={a.id} value={a.id}>{a.icon} {a.name}</option>)}</select></div>
            <div><label className="text-caption block mb-2">Scheduled Time</label><input className="input" type="datetime-local" value={editedTask.scheduledStartAt ? toLocalDateTime(editedTask.scheduledStartAt):''} onChange={e=>updateTask({scheduledStartAt:e.target.value?new Date(e.target.value).getTime():null})}/></div>
          </div>
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <label className="text-caption block mb-2">Status</label>
              <select
                className="select w-full"
                aria-label="Task status"
                value={editedTask.status || 'not-started'}
                onChange={e => changeStatus(e.target.value as NonNullable<Task['status']>)}
              >
                {statusOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-caption block mb-2">Priority</label>
              <select
                className="select w-full"
                value={editedTask.priority || 'medium'}
                onChange={e => updateTask({ priority: e.target.value as Task['priority'] })}
              >
                {priorityOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <label className="field-label">Scheduled end<input className="input" type="datetime-local" value={editedTask.scheduledEndAt ? toLocalDateTime(editedTask.scheduledEndAt) : ''} min={editedTask.scheduledStartAt ? toLocalDateTime(editedTask.scheduledStartAt) : undefined} onChange={e => updateTask({scheduledEndAt:e.target.value ? new Date(e.target.value).getTime() : null})}/></label>
            {stages.length > 0 && <label className="field-label">Custom stage<select className="select" value={task.stageId ?? ''} onChange={async e => { const stage = stages.find(s => s.id === e.target.value); if (stage) { await setTaskStatus(task.id, stage.status, stage.id); if(stage.status==='done' && currentWorkspaceId) await setTaskCompleted(task.id,currentWorkspaceId,true) } }}><option value="">Default status</option>{stages.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
          </div>
          {/* List & Assignee Row */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <label className="text-caption block mb-2">List</label>
              <select
                className="select w-full"
                aria-label="Task list"
                value={editedTask.listId || ''}
                onChange={e => updateTask({ listId: e.target.value })}
              >
                {lists.map(list => (
                  <option key={list.id} value={list.id}>{list.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-caption block mb-2">Assignee</label>
              <input
                type="text"
                className="input"
                placeholder="Enter name..."
                value={editedTask.assignee || ''}
                onChange={e => updateTask({ assignee: e.target.value })}
              />
            </div>
          </div>

          {/* Due Date & Estimate Row */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <label className="text-caption block mb-2">Due Date</label>
              <input
                type="date"
                className="input"
                value={editedTask.dueAt ? localDate(new Date(editedTask.dueAt)) : ''}
                onChange={e => updateTask({
                  dueAt: e.target.value ? new Date(e.target.value + 'T00:00:00').getTime() : undefined
                })}
              />
            </div>
            <div>
              <label className="text-caption block mb-2">Time Estimate (minutes)</label>
              <input
                type="number"
                className="input"
                placeholder="e.g., 60"
                min={0}
                value={editedTask.estimateMinutes || ''}
                onChange={e => updateTask({ estimateMinutes: parseInt(e.target.value) || undefined })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <label className="text-caption block mb-2">Repeat</label>
              <select
                className="select w-full"
                aria-label="Repeat"
                value={editedTask.recurrence || 'none'}
                onChange={e => updateTask({ recurrence: e.target.value as Task['recurrence'] })}
              >
                {repeatOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <p className="text-caption mt-1">
                {editedTask.recurrence && editedTask.recurrence !== 'none'
                  ? 'When you finish it, the next copy appears with the following due date.'
                  : task.recurrenceSourceId
                    ? 'This copy came from a repeating task.'
                    : ''}
              </p>
            </div>
            <div>
              <label className="text-caption block mb-2">Labels</label>
              <div className="label-picker">
                {labels.map(label => {
                  const on = (task.labelIds ?? []).includes(label.id)
                  return (
                    <button
                      key={label.id}
                      type="button"
                      className={`label-option ${on ? 'is-on' : ''}`}
                      style={{ background: label.color }}
                      aria-pressed={on}
                      title={label.name || 'Label'}
                      onClick={() => void toggleTaskLabel(task.id, label.id)}
                    >
                      {on ? '✓ ' : ''}{label.name || '\u00a0'}
                    </button>
                  )
                })}
                <button type="button" className="text-button" onClick={() => setManageLabels(v => !v)}>
                  {manageLabels ? 'Done' : 'Edit labels'}
                </button>
              </div>
              {manageLabels && (
                <div className="label-manager">
                  {labels.map(label => (
                    <div className="label-manager-row" key={label.id}>
                      <select
                        className="select"
                        aria-label="Label color"
                        value={label.color}
                        onChange={e => void db.taskLabels.update(label.id, { color: e.target.value })}
                        style={{ background: label.color }}
                      >
                        {LABEL_COLORS.map(c => (
                          <option key={c.id} value={c.value}>{c.id}</option>
                        ))}
                      </select>
                      <input
                        className="input input-sm"
                        aria-label="Label name"
                        placeholder="Name this label"
                        defaultValue={label.name}
                        onBlur={e => void db.taskLabels.update(label.id, { name: e.target.value.trim() })}
                      />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Delete label ${label.name || label.color}`}
                        onClick={() => {
                          if (confirm('Delete this label from every task?')) void deleteLabel(label.id)
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <form
                    className="label-manager-row"
                    onSubmit={e => {
                      e.preventDefault()
                      if (!currentWorkspaceId) return
                      void createLabel(currentWorkspaceId, newLabel.name, newLabel.color).then(id => {
                        setNewLabel({ name: '', color: LABEL_COLORS[0].value })
                        void toggleTaskLabel(task.id, id)
                      })
                    }}
                  >
                    <select className="select" aria-label="New label color" value={newLabel.color} onChange={e => setNewLabel({ ...newLabel, color: e.target.value })} style={{ background: newLabel.color }}>
                      {LABEL_COLORS.map(c => (
                        <option key={c.id} value={c.value}>{c.id}</option>
                      ))}
                    </select>
                    <input className="input input-sm" aria-label="New label name" placeholder="New label" value={newLabel.name} onChange={e => setNewLabel({ ...newLabel, name: e.target.value })} />
                    <button className="btn btn-secondary btn-sm">Add</button>
                  </form>
                </div>
              )}
            </div>
          </div>

          {/* Checklist */}
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <label className="text-caption">Checklist</label>
              {(task.checklist?.length ?? 0) > 0 && (
                <span className="text-caption">{checklistProgress(task).done}/{checklistProgress(task).total}</span>
              )}
            </div>
            {(task.checklist?.length ?? 0) > 0 && (
              <div className="checklist-progress" aria-hidden="true">
                <span style={{ width: `${(checklistProgress(task).done / Math.max(1, checklistProgress(task).total)) * 100}%` }} />
              </div>
            )}
            {(task.checklist ?? []).map(item => (
              <div className="checklist-item" key={item.id}>
                <input
                  type="checkbox"
                  aria-label={`Check ${item.text}`}
                  checked={item.done}
                  onChange={e => void updateChecklistItem(task.id, item.id, { done: e.target.checked })}
                />
                <input
                  className={`checklist-text ${item.done ? 'is-done' : ''}`}
                  aria-label="Checklist item"
                  defaultValue={item.text}
                  onBlur={e => {
                    const text = e.target.value.trim()
                    if (text && text !== item.text) void updateChecklistItem(task.id, item.id, { text })
                  }}
                />
                <button type="button" className="icon-button" aria-label={`Remove ${item.text}`} onClick={() => void removeChecklistItem(task.id, item.id)}>
                  ×
                </button>
              </div>
            ))}
            <form
              className="flex gap-2"
              onSubmit={e => {
                e.preventDefault()
                // Clear before the write so fast typing never lands in the old value.
                const text = checklistText
                setChecklistText('')
                void addChecklistItem(task.id, text)
              }}
            >
              <input
                className="input input-sm flex-1"
                aria-label="New checklist item"
                placeholder="Add an item…"
                value={checklistText}
                onChange={e => setChecklistText(e.target.value)}
              />
              <button className="btn btn-secondary btn-sm">Add</button>
            </form>
          </div>

          {/* Description */}
          <div className="mb-6">
            <label className="text-caption block mb-2">Description</label>
            <textarea
              className="input"
              style={{ minHeight: 120, resize: 'vertical' }}
              placeholder="Add a description..."
              value={editedTask.description || ''}
              onChange={e => updateTask({ description: e.target.value })}
            />
          </div>

          {/* Link */}
          <div className="mb-6">
            <label className="text-caption block mb-2" htmlFor="task-link">Link</label>
            <div className="flex items-center gap-2">
              <input
                id="task-link"
                className="input"
                type="url"
                placeholder="A chat, video or page (https://…)"
                value={editedTask.url || ''}
                onChange={e => setEditedTask(prev => ({ ...prev, url: e.target.value }))}
                onBlur={e => {
                  const value = e.target.value.trim()
                  const url = safeUrl(value)
                  if (value && !url) setEditedTask(prev => ({ ...prev, url: task.url }))
                  else void updateTask({ url })
                }}
              />
              <LinkBadge url={task.url} open />
            </div>
          </div>

          {/* Tags */}
          <div className="mb-6">
            <label className="text-caption block mb-2">Tags</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {(editedTask.tags || []).map(tag => (
                <span key={tag} className="tag">
                  #{tag}
                  <button
                    className="ml-1 opacity-50 hover:opacity-100"
                    onClick={() => handleRemoveTag(tag)}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                className="input input-sm flex-1"
                placeholder="Add tag..."
                value={newTag}
                onChange={e => setNewTag(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddTag()
                  }
                }}
              />
              <button className="btn btn-secondary btn-sm" onClick={handleAddTag}>
                Add
              </button>
            </div>
          </div>

          {error && <p role="alert">{error}</p>}
          <section className="mb-6"><h3>Subtasks</h3>{children.map(child => <div className="planner-row" key={child.id}><input type="checkbox" aria-label={`Complete ${child.title}`} checked={child.status === 'done'} onChange={e => currentWorkspaceId && void setTaskCompleted(child.id,currentWorkspaceId,e.target.checked)}/><button className="text-button" onClick={() => openAtlasItem('task',child.id)}>{child.title}</button></div>)}<form className="planner-toolbar" onSubmit={async e => {e.preventDefault();if(currentWorkspaceId && subtaskTitle.trim()){await createTask(currentWorkspaceId,subtaskTitle,{listId:task.listId,parentId:task.id,areaId:task.areaId});setSubtaskTitle('')}}}><input className="input" aria-label="New subtask" placeholder="A smaller next step…" value={subtaskTitle} onChange={e => setSubtaskTitle(e.target.value)} required/><button className="btn btn-secondary">Add subtask</button></form></section>
          {currentList?.projectId && <button className="link-chip" onClick={() => openAtlasItem('project',currentList.projectId!)}>Open project ↗</button>}
          {currentList&&<RelatedMindMaps workspaceId={currentList.workspaceId} type="task" itemId={task.id}/>}

          {/* Metadata */}
          <div className="border-t pt-4" style={{ borderColor: 'var(--border-light)' }}>
            <div className="flex items-center justify-between text-caption">
              <span>
                Created in: <strong>{currentList?.title || 'Unknown'}</strong>
              </span>
              <span>ID: {task.id}</span>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-danger btn-sm" onClick={handleDelete}>
            Delete Task
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => {
              void archiveTask(task.id, !task.archived)
              if (!task.archived) onClose()
            }}
          >
            {task.archived ? 'Restore from archive' : 'Archive'}
          </button>
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

export default TaskDetailModal
