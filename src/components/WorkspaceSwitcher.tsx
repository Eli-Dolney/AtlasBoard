import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { createWorkspace, listWorkspaces } from '../lib/workspace'
import './workspace-switcher.css'

type Props = {
  workspaceId: string
  onSwitch: (id: string) => void
  onManage: () => void
}

// Sidebar control: shows the active workspace and lets you jump, create, or manage.
export default function WorkspaceSwitcher({ workspaceId, onSwitch, onManage }: Props) {
  const workspaces = useLiveQuery(listWorkspaces, [], [])
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const current = workspaces.find(w => w.id === workspaceId)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', escape)
    }
  }, [open])

  const create = async () => {
    const name = window.prompt('Name the new workspace', 'Work')?.trim()
    if (!name) return
    const id = await createWorkspace(name)
    setOpen(false)
    onSwitch(id)
  }

  return (
    <div className="workspace-switcher" ref={root}>
      <button type="button" className="workspace-current" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(v => !v)} title="Switch workspace">
        <span className="workspace-dot" style={{ background: current?.color || 'var(--brand-primary)' }}>
          {current?.icon || 'A'}
        </span>
        <span className="workspace-name">{current?.name ?? 'Workspace'}</span>
        <span className="workspace-caret">▾</span>
      </button>
      {open && (
        <div className="workspace-menu" role="listbox" aria-label="Workspaces">
          {workspaces.map(w => (
            <button
              type="button"
              role="option"
              aria-selected={w.id === workspaceId}
              key={w.id}
              className={`workspace-option ${w.id === workspaceId ? 'is-active' : ''}`}
              onClick={() => {
                setOpen(false)
                if (w.id !== workspaceId) onSwitch(w.id)
              }}
            >
              <span className="workspace-dot" style={{ background: w.color || 'var(--brand-primary)' }}>
                {w.icon || 'A'}
              </span>
              <span>{w.name}</span>
              {w.id === workspaceId && <span className="workspace-check">✓</span>}
            </button>
          ))}
          <div className="workspace-menu-sep" />
          <button type="button" className="workspace-option" onClick={() => void create()}>
            ＋ New workspace
          </button>
          <button
            type="button"
            className="workspace-option"
            onClick={() => {
              setOpen(false)
              onManage()
            }}
          >
            Manage workspaces…
          </button>
        </div>
      )}
    </div>
  )
}
