import React from 'react'

export type Command = {
  id: string
  label: string
  hint?: string
  run: () => void
}

export default function CommandMenu({
  open,
  onClose,
  commands,
}: {
  open: boolean
  onClose: () => void
  commands: Command[]
}) {
  const [query, setQuery] = React.useState('')
  const [index, setIndex] = React.useState(0)
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter(c => c.label.toLowerCase().includes(q))
  }, [commands, query])

  React.useEffect(() => {
    if (!open) return
    setQuery('')
    setIndex(0)
    const t = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(t)
  }, [open])

  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setIndex(i => Math.min(i + 1, Math.max(0, filtered.length - 1)))
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setIndex(i => Math.max(i - 1, 0))
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const cmd = filtered[index]
        if (cmd) {
          onClose()
          cmd.run()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, filtered, index, onClose])

  if (!open) return null
  return (
    <div className="modal-overlay modal-palette" onClick={onClose}>
      <div className="modal palette" role="dialog" aria-modal="true" aria-label="Commands" onClick={e => e.stopPropagation()}>
        <div className="palette-head">
          <div className="palette-search">
            <span aria-hidden="true">⌘</span>
            <input
              ref={inputRef}
              aria-label="Find a command"
              placeholder="Type a command..."
              value={query}
              onChange={e => {
                setQuery(e.target.value)
                setIndex(0)
              }}
            />
          </div>
        </div>
        <div className="palette-results">
          {filtered.length === 0 && <div className="palette-empty">No results</div>}
          {filtered.map((c, i) => (
            <button
              key={c.id}
              className={`palette-row ${i === index ? 'active' : ''}`}
              onMouseEnter={() => setIndex(i)}
              onClick={() => {
                onClose()
                c.run()
              }}
            >
              <span className="palette-row-text">
                <strong>{c.label}</strong>
              </span>
              {c.hint && <kbd>{c.hint}</kbd>}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
