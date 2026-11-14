import './quickAdd.css'
import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import {
  CAPTURE_TYPES,
  captureUsesDate,
  captureUsesProject,
  describeLink,
  parseCapture,
  saveCapture,
  type CaptureResult,
  type CaptureType,
} from '../lib/capture'
import type { QuickAddDetail } from '../lib/events'
import { localDate, shiftDate } from '../lib/planner'
import { openAtlasItem } from '../lib/navigation'
import { useAction } from '../features/planner/plannerHooks'
import { AreaSelect } from '../features/planner/PlannerShared'

const PLACEHOLDERS: Record<CaptureType, string> = {
  task: 'Something to do…  try “Call dentist tomorrow #family”',
  idea: 'An idea, or paste a chat or video link…',
  note: 'A note title, or paste a link…',
  event: 'Something happening…  try “Recital friday”',
}

// The one capture box: opened from anywhere, saves a task, idea, note or event.
export default function QuickAddDialog({
  workspaceId,
  initial,
  onClose,
  onSaved,
}: {
  workspaceId: string
  initial: QuickAddDetail
  onClose: () => void
  onSaved: (result: CaptureResult) => void
}) {
  const areas = useLiveQuery(() => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'), [workspaceId], [])
  const projects = useLiveQuery(
    async () => (await db.projects.where('workspaceId').equals(workspaceId).sortBy('title')).filter(p => !p.archived || p.id === initial.projectId),
    [workspaceId, initial.projectId],
    []
  )
  const [type, setType] = useState<CaptureType>(initial.type ?? 'task')
  const [text, setText] = useState(initial.text ?? '')
  const [areaId, setAreaId] = useState(initial.areaId ?? '')
  const [date, setDate] = useState(initial.date ?? '')
  const [projectId, setProjectId] = useState(initial.projectId ?? '')
  const [lastSaved, setLastSaved] = useState<CaptureResult | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // What the typed shortcuts last set, so a picker changed by hand is not overwritten on the next keystroke.
  const applied = useRef<{ areaId?: string; date?: string }>({})
  const action = useAction()

  const parsed = useMemo(() => parseCapture(text, areas, { dates: captureUsesDate(type) }), [text, areas, type])
  const link = parsed.url ? describeLink(parsed.url) : null
  const today = localDate()

  const applyShortcuts = (nextText: string, nextType: CaptureType) => {
    const next = parseCapture(nextText, areas, { dates: captureUsesDate(nextType) })
    if (next.areaId && next.areaId !== applied.current.areaId) setAreaId(next.areaId)
    if (next.date && next.date !== applied.current.date) setDate(next.date)
    applied.current = { areaId: next.areaId, date: next.date }
  }
  const changeType = (next: CaptureType) => {
    setType(next)
    applyShortcuts(text, next)
    inputRef.current?.focus()
  }

  const submit = (keepOpen: boolean) =>
    action.run(async () => {
      const result = await saveCapture(workspaceId, {
        type,
        title: parsed.title,
        url: parsed.url,
        areaId: areaId || undefined,
        date: captureUsesDate(type) ? date || undefined : undefined,
        projectId: captureUsesProject(type) ? projectId || undefined : undefined,
      })
      if (!keepOpen) {
        onSaved(result)
        onClose()
        return
      }
      setLastSaved(result)
      setText('')
      applied.current = {}
      inputRef.current?.focus()
    })

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void submit(true)
      return
    }
    const digit = /^Digit([1-4])$/.exec(e.code)
    if (e.altKey && digit) {
      e.preventDefault()
      changeType(CAPTURE_TYPES[Number(digit[1]) - 1].type)
    }
  }

  const typeLabel = CAPTURE_TYPES.find(t => t.type === type)?.label.toLowerCase()
  return (
    <div className="modal-overlay quick-add-overlay" onClick={onClose}>
      <form
        className="modal quick-add"
        role="dialog"
        aria-modal="true"
        aria-label="Quick add"
        data-testid="quick-add"
        onClick={e => e.stopPropagation()}
        onKeyDown={onKeyDown}
        onSubmit={e => {
          e.preventDefault()
          void submit(false)
        }}
      >
        <div className="quick-add-types" role="tablist" aria-label="What to add">
          {CAPTURE_TYPES.map((t, index) => (
            <button
              key={t.type}
              type="button"
              role="tab"
              aria-selected={type === t.type}
              className={type === t.type ? 'active' : ''}
              title={`${t.label} (Alt+${index + 1})`}
              onClick={() => changeType(t.type)}
            >
              {t.label}
            </button>
          ))}
          <button type="button" className="modal-close quick-add-close" aria-label="Close quick add" onClick={onClose}>
            ✕
          </button>
        </div>

        <input
          ref={inputRef}
          autoFocus
          className="quick-add-input"
          aria-label="Quick add text"
          placeholder={PLACEHOLDERS[type]}
          value={text}
          onChange={e => {
            setText(e.target.value)
            applyShortcuts(e.target.value, type)
          }}
        />

        {link && (
          <p className="quick-add-link" data-testid="quick-add-link">
            <span aria-hidden="true">{link.icon}</span>
            <strong>{link.label}</strong>
            <span className="quick-add-link-url">{parsed.url}</span>
            {parsed.title !== link.label && <span className="muted">saved with “{parsed.title}”</span>}
          </p>
        )}

        <div className="quick-add-fields">
          <label className="quick-add-field">
            <span>Category</span>
            <AreaSelect workspaceId={workspaceId} value={areaId} onChange={setAreaId} />
          </label>
          {captureUsesDate(type) && (
            <label className="quick-add-field">
              <span>{type === 'event' ? 'Day' : 'Due'}</span>
              <span className="quick-add-date">
                <input className="input" type="date" aria-label={type === 'event' ? 'Event day' : 'Due date'} value={date} onChange={e => setDate(e.target.value)} />
                <button type="button" className={`quick-add-chip ${date === today ? 'active' : ''}`} onClick={() => setDate(date === today ? '' : today)}>
                  Today
                </button>
                <button type="button" className={`quick-add-chip ${date === shiftDate(today, 1) ? 'active' : ''}`} onClick={() => setDate(date === shiftDate(today, 1) ? '' : shiftDate(today, 1))}>
                  Tomorrow
                </button>
              </span>
            </label>
          )}
          {captureUsesProject(type) && projects.length > 0 && (
            <label className="quick-add-field">
              <span>Project</span>
              <select className="select" aria-label="Project" value={projectId} onChange={e => setProjectId(e.target.value)}>
                <option value="">{type === 'task' ? 'No project (Inbox)' : 'No project'}</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {action.feedback}
        {lastSaved && (
          <p className="quick-add-saved" role="status">
            ✓ Saved “{lastSaved.title}” to {lastSaved.where}.{' '}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                openAtlasItem(lastSaved.type, lastSaved.id)
                onClose()
              }}
            >
              Open ↗
            </button>
          </p>
        )}

        <div className="quick-add-footer">
          <span className="muted quick-add-hints">
            <kbd>#category</kbd> <kbd>tomorrow</kbd> <kbd>⌘↵</kbd> add another
          </span>
          <button className="btn btn-primary" disabled={action.busy || !parsed.title}>
            Add {typeLabel} ↵
          </button>
        </div>
      </form>
    </div>
  )
}
