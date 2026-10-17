import { useState } from 'react'
import type { SavedView } from '../../lib/views'
import './views.css'

type Props = {
  views: SavedView[]
  activeId: string | null
  dirty: boolean
  defaultLabel?: string
  onSelect: (id: string | null) => void
  onSave: (name: string) => void
  onUpdate: () => void
  onRename: (name: string) => void
  onDelete: () => void
}

// Tabs for saved views plus save / update / rename / delete for the active one.
export default function SavedViewsBar({ views, activeId, dirty, defaultLabel = 'All', onSelect, onSave, onUpdate, onRename, onDelete }: Props) {
  const [naming, setNaming] = useState<'save' | 'rename' | null>(null)
  const [name, setName] = useState('')
  const active = views.find(v => v.id === activeId) ?? null
  const begin = (mode: 'save' | 'rename') => {
    setNaming(mode)
    setName(mode === 'rename' && active ? active.name : '')
  }
  return (
    <div className="saved-views" role="tablist" aria-label="Saved views">
      <button type="button" role="tab" aria-selected={!activeId} className={`view-tab ${!activeId ? 'is-active' : ''}`} onClick={() => onSelect(null)}>
        {defaultLabel}
      </button>
      {views.map(view => (
        <button
          type="button"
          role="tab"
          key={view.id}
          aria-selected={view.id === activeId}
          className={`view-tab ${view.id === activeId ? 'is-active' : ''}`}
          onClick={() => onSelect(view.id)}
          onDoubleClick={() => {
            onSelect(view.id)
            begin('rename')
          }}
        >
          {view.name}
          {view.id === activeId && dirty && <span className="view-dirty" title="Unsaved changes">•</span>}
        </button>
      ))}
      {naming ? (
        <form
          className="view-name-form"
          onSubmit={e => {
            e.preventDefault()
            if (!name.trim()) return
            if (naming === 'save') onSave(name.trim())
            else onRename(name.trim())
            setNaming(null)
          }}
        >
          <input className="input" autoFocus aria-label="View name" placeholder="View name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Escape' && setNaming(null)} />
          <button className="btn btn-primary btn-sm">{naming === 'save' ? 'Save' : 'Rename'}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNaming(null)}>
            Cancel
          </button>
        </form>
      ) : (
        <span className="view-actions">
          {active && dirty && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onUpdate}>
              Update view
            </button>
          )}
          {(dirty || !active) && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => begin('save')} title="Save the current filters, sort, and grouping as a view">
              {active ? 'Save as new' : '＋ Save view'}
            </button>
          )}
          {active && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => begin('rename')}>
                Rename
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (confirm(`Delete the view “${active.name}”?`)) onDelete()
                }}
              >
                Delete
              </button>
            </>
          )}
        </span>
      )}
    </div>
  )
}
