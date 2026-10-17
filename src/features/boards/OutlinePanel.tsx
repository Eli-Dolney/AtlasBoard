import { useEffect, useMemo, useRef, useState } from 'react'
import type { Edge, Node } from '@reactflow/core'
import {
  countItems,
  flattenOutline,
  graphToOutline,
  outlineToGraph,
  parseOutlineFile,
  parseOutlineText,
  serializeMarkdown,
  serializeOpml,
  type OutlineItem,
  type OutlineRow,
} from '../../lib/outline'
import { downloadText, safeFilename } from '../../lib/markdown'
import './outline.css'

type Props = {
  nodes: Node[]
  edges: Edge[]
  title: string
  onApply: (nodes: Node[], edges: Edge[]) => void
  onRename: (id: string, text: string) => void
  onArrange: () => void
  onFocusNode: (id: string) => void
  onClose: () => void
}

const newId = () => `n${Date.now()}_${Math.round(Math.random() * 1000)}`

const factories = {
  makeNode: (id: string | undefined, text: string, position: { x: number; y: number }): Node => ({
    id: id ?? newId(),
    type: 'editable',
    position,
    data: { label: text },
  }),
  makeEdge: (source: string, target: string): Edge => ({ id: `e-${source}-${target}`, source, target, type: 'smoothstep' }),
}

// Deep-clone helpers for tree edits (items are small).
const clone = (items: OutlineItem[]): OutlineItem[] => items.map(i => ({ ...i, children: clone(i.children) }))
const findParentList = (items: OutlineItem[], id: string): { list: OutlineItem[]; index: number; parent: OutlineItem | null } | null => {
  const walk = (list: OutlineItem[], parent: OutlineItem | null): ReturnType<typeof findParentList> => {
    const index = list.findIndex(i => i.id === id)
    if (index >= 0) return { list, index, parent }
    for (const item of list) {
      const hit = walk(item.children, item)
      if (hit) return hit
    }
    return null
  }
  return walk(items, null)
}

// A Workflowy-style outliner for the current map: Enter adds, Tab indents,
// Shift+Tab outdents, Backspace on an empty line removes, Alt+arrows move.
export default function OutlinePanel({ nodes, edges, title, onApply, onRename, onArrange, onFocusNode, onClose }: Props) {
  const items = useMemo(() => graphToOutline(nodes, edges), [nodes, edges])
  const rows = useMemo(() => flattenOutline(items), [items])
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const [pendingFocus, setPendingFocus] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!pendingFocus) return
    const input = inputs.current.get(pendingFocus)
    if (input) {
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
      setPendingFocus(null)
    }
  }, [pendingFocus, rows])

  const apply = (next: OutlineItem[], focusId?: string) => {
    const result = outlineToGraph(next, { nodes, edges }, factories)
    onApply(result.nodes, result.edges)
    if (focusId) setPendingFocus(focusId)
  }

  const insertAfter = (row: OutlineRow) => {
    const next = clone(items)
    const hit = findParentList(next, row.id)
    if (!hit) return
    const fresh: OutlineItem = { id: newId(), text: '', children: [] }
    const current = hit.list[hit.index]
    if (current.children.length) current.children.unshift(fresh)
    else hit.list.splice(hit.index + 1, 0, fresh)
    apply(next, fresh.id)
  }
  const indent = (row: OutlineRow) => {
    const next = clone(items)
    const hit = findParentList(next, row.id)
    if (!hit || hit.index === 0) return
    const [moved] = hit.list.splice(hit.index, 1)
    hit.list[hit.index - 1].children.push(moved)
    apply(next, row.id)
  }
  const outdent = (row: OutlineRow) => {
    const next = clone(items)
    const hit = findParentList(next, row.id)
    if (!hit || !hit.parent) return
    const grand = findParentList(next, hit.parent.id!)
    if (!grand) return
    const [moved] = hit.list.splice(hit.index, 1)
    grand.list.splice(grand.index + 1, 0, moved)
    apply(next, row.id)
  }
  const remove = (row: OutlineRow) => {
    if (row.hasChildren) return
    const next = clone(items)
    const hit = findParentList(next, row.id)
    if (!hit) return
    hit.list.splice(hit.index, 1)
    const position = rows.findIndex(r => r.id === row.id)
    const previous = rows[position - 1]?.id
    apply(next, previous)
  }
  const move = (row: OutlineRow, delta: -1 | 1) => {
    const next = clone(items)
    const hit = findParentList(next, row.id)
    if (!hit) return
    const to = hit.index + delta
    if (to < 0 || to >= hit.list.length) return
    const [moved] = hit.list.splice(hit.index, 1)
    hit.list.splice(to, 0, moved)
    apply(next, row.id)
  }
  const focusRow = (offset: number, row: OutlineRow) => {
    const position = rows.findIndex(r => r.id === row.id)
    const target = rows[position + offset]
    if (target) setPendingFocus(target.id)
  }

  const addItems = (parsed: OutlineItem[]) => {
    if (!parsed.length) {
      setMessage('Nothing to add: the text had no lines.')
      return
    }
    const next = clone(items)
    const target = activeId ? findParentList(next, activeId) : null
    if (target) target.list[target.index].children.push(...parsed)
    else next.push(...parsed)
    apply(next)
    setMessage(`Added ${countItems(parsed)} item${countItems(parsed) === 1 ? '' : 's'}${target ? ' under the selected line' : ''}.`)
    window.setTimeout(onArrange, 50)
  }

  const importFile = async (file: File) => {
    try {
      addItems(parseOutlineFile(file.name, await file.text()))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That file could not be read.')
    }
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, row: OutlineRow) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      insertAfter(row)
    } else if (event.key === 'Tab') {
      event.preventDefault()
      if (event.shiftKey) outdent(row)
      else indent(row)
    } else if (event.key === 'Backspace' && !event.currentTarget.value) {
      event.preventDefault()
      remove(row)
    } else if (event.key === 'ArrowUp' && event.altKey) {
      event.preventDefault()
      move(row, -1)
    } else if (event.key === 'ArrowDown' && event.altKey) {
      event.preventDefault()
      move(row, 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusRow(-1, row)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusRow(1, row)
    } else if (event.key === 'Escape') {
      event.currentTarget.blur()
    }
  }

  return (
    <aside className="outline-panel" aria-label="Outline">
      <header className="outline-header">
        <strong>Outline</strong>
        <span className="outline-count">{rows.length} items</span>
        <button type="button" className="icon-button" aria-label="Close outline" onClick={onClose}>
          ×
        </button>
      </header>
      <p className="outline-hint">Enter adds a line, Tab indents, Shift+Tab outdents, Alt+↑↓ moves, Backspace on an empty line removes it.</p>
      <div className="outline-rows">
        {rows.map(row => (
          <div className="outline-row" key={row.id} style={{ paddingLeft: 8 + row.depth * 18 }}>
            <button type="button" className="outline-bullet" aria-label={`Show ${row.text || 'item'} on the map`} onClick={() => onFocusNode(row.id)}>
              •
            </button>
            <input
              ref={el => {
                if (el) inputs.current.set(row.id, el)
                else inputs.current.delete(row.id)
              }}
              className="outline-input"
              aria-label={`Outline item at level ${row.depth + 1}`}
              value={row.text}
              placeholder="Untitled"
              onFocus={() => setActiveId(row.id)}
              onChange={e => onRename(row.id, e.target.value)}
              onKeyDown={e => onKeyDown(e, row)}
            />
          </div>
        ))}
        {!rows.length && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => apply([{ id: newId(), text: 'Central idea', children: [] }])}>
            Start an outline
          </button>
        )}
      </div>
      <div className="outline-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onArrange} title="Lay the map out as a tree">
          Arrange map
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPasteOpen(v => !v)}>
          Paste a list
        </button>
        <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
          Import…
          <input
            type="file"
            accept=".md,.markdown,.txt,.opml,text/markdown,text/plain,text/x-opml,application/xml,text/xml"
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0]
              if (file) void importFile(file)
              e.target.value = ''
            }}
          />
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadText(`${safeFilename(title)}.md`, `# ${title}\n\n${serializeMarkdown(items)}\n`, 'text/markdown;charset=utf-8')}>
          ⬇ .md
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadText(`${safeFilename(title)}.opml`, serializeOpml(items, title), 'text/x-opml;charset=utf-8')}>
          ⬇ .opml
        </button>
      </div>
      {pasteOpen && (
        <form
          className="outline-paste"
          onSubmit={e => {
            e.preventDefault()
            addItems(parseOutlineText(pasteText))
            setPasteText('')
            setPasteOpen(false)
          }}
        >
          <textarea
            className="input"
            aria-label="Paste an indented list"
            placeholder={'- Trip\n  - Pack\n  - Book hotel\n- Budget'}
            rows={6}
            value={pasteText}
            onChange={e => setPasteText(e.target.value)}
          />
          <div className="outline-actions">
            <button className="btn btn-primary btn-sm">{activeId ? 'Add under selected line' : 'Add to map'}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPasteOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {message && (
        <p className="outline-message" role="status">
          {message}
        </p>
      )}
    </aside>
  )
}
