import React, { useEffect, useRef, useState } from 'react'
import { Handle, Position, type NodeProps, useReactFlow, type Edge, type Node } from '@reactflow/core'
import { NodeResizer } from '@reactflow/node-resizer'
import { NodeToolbar } from '@reactflow/node-toolbar'
import '@reactflow/node-resizer/dist/style.css'
import { parseWikilinks } from '../../lib/links'
import { openAtlasItem, type AtlasItemType } from '../../lib/navigation'
import { hashFor } from '../../lib/routes'
import { nodeFrame } from './boardLayouts'

// Links from a node to real items elsewhere in Atlas, shown as small chips.
const LINK_CHIPS: { field: string; icon: string; title: string; type?: AtlasItemType }[] = [
  { field: 'linkedTaskId', icon: '✓', title: 'Open task', type: 'task' },
  { field: 'linkedNoteId', icon: '📝', title: 'Open note', type: 'note' },
  { field: 'linkedDocId', icon: '📄', title: 'Open document', type: 'doc' },
  { field: 'linkedGoalId', icon: '🎯', title: 'Open goal', type: 'goal' },
  { field: 'linkedEventId', icon: '📅', title: 'Open event', type: 'event' },
  { field: 'linkedProjectId', icon: '📁', title: 'Open project', type: 'project' },
  { field: 'linkedIdeaId', icon: '💡', title: 'Open idea', type: 'idea' },
  { field: 'linkedBoardId', icon: '🗺', title: 'Open mind map' },
]

// Dark text on light fills, light text on dark ones.
function readableOn(hex: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!match) return '#1e293b'
  const value = parseInt(match[1], 16)
  const luminance = (0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255
  return luminance > 0.58 ? '#1e293b' : '#ffffff'
}

// Color presets for quick selection
const colorPresets = [
  { name: 'White', value: '#ffffff' },
  { name: 'Blue', value: '#dbeafe' },
  { name: 'Green', value: '#dcfce7' },
  { name: 'Yellow', value: '#fef9c3' },
  { name: 'Orange', value: '#ffedd5' },
  { name: 'Red', value: '#fee2e2' },
  { name: 'Purple', value: '#f3e8ff' },
  { name: 'Pink', value: '#fce7f3' },
  { name: 'Cyan', value: '#cffafe' },
  { name: 'Gray', value: '#f3f4f6' },
]

export function EditableNode({ id, data, selected }: NodeProps) {
  const { setNodes, setEdges, getNodes, setCenter } = useReactFlow()
  const [isEditing, setIsEditing] = useState(false)
  const [value, setValue] = useState<string>(data?.label ?? '')
  const inputRef = useRef<HTMLInputElement>(null)
  const isCollapsed = Boolean(data?.collapsed)

  useEffect(() => {
    setValue(data?.label ?? '')
  }, [data?.label])

  // auto-enter edit mode when a new node sets data.editing transiently
  useEffect(() => {
    if (data?.editing) {
      setIsEditing(true)
      // clear the transient flag so it doesn't persist
      setNodes(nodes =>
        nodes.map(n => (n.id === id ? { ...n, data: { ...n.data, editing: false } } : n))
      )
    }
  }, [data?.editing, id, setNodes])

  // A node that was just created is hidden until React Flow has measured it,
  // and a hidden input cannot take focus, so keep trying for a moment. The
  // placeholder name is selected so typing replaces it.
  useEffect(() => {
    if (!isEditing) return
    let tries = 0
    let timer = 0
    const focus = () => {
      const input = inputRef.current
      if (!input) return
      input.focus()
      if (document.activeElement !== input) {
        if (tries++ < 80) timer = window.setTimeout(focus, 25)
        return
      }
      if (input.value === 'New Node') input.select()
    }
    focus()
    return () => window.clearTimeout(timer)
  }, [isEditing])

  const commit = (next: string) => {
    setNodes(nodes =>
      nodes.map(n => (n.id === id ? { ...n, data: { ...n.data, label: next } } : n))
    )
    setIsEditing(false)
  }

  const cancel = () => {
    setValue(data?.label ?? '')
    setIsEditing(false)
  }

  const shape = data?.shape ?? 'rounded' // rect | rounded | ellipse | circle | diamond
  const color = data?.color ?? '#ffffff'
  const fontSize: number = data?.fontSize ?? 14

  // Three looks: the themed root, the themed default surface (white means
  // "no colour picked"), or a colour the user or a template chose.
  const isRoot = data?.tone === 'root' && !data?.color
  const isPlain = !isRoot && color.toLowerCase() === '#ffffff'
  const textColor = isRoot ? 'var(--bg-primary)' : isPlain ? 'var(--text-primary)' : readableOn(color)
  const baseStyles: React.CSSProperties = {
    background: isRoot ? 'var(--text-primary)' : isPlain ? 'var(--bg-primary)' : color,
    borderColor: data?.borderColor ?? (isRoot ? 'var(--text-primary)' : isPlain || color === '#f3f4f6' ? 'var(--border-default)' : 'transparent'),
  }
  const chips = LINK_CHIPS.filter(chip => typeof data?.[chip.field] === 'string' && data[chip.field])

  // Hubs of big maps carry very large labels; their box scales with the text.
  const frame = nodeFrame(fontSize)
  const scaled: React.CSSProperties = fontSize > 24 ? { padding: `${frame.padY}px ${frame.padX}px`, borderWidth: frame.border } : {}
  let shapeStyles: React.CSSProperties = {}
  switch (shape) {
    case 'rounded':
      shapeStyles = { borderRadius: frame.radius }
      break
    case 'ellipse':
      shapeStyles = { borderRadius: 9999 }
      break
    case 'circle':
      shapeStyles = {
        borderRadius: '9999px',
        aspectRatio: '1 / 1',
        width: 120,
        padding: 0,
        display: 'grid',
        placeItems: 'center',
      }
      break
    case 'diamond':
      shapeStyles = {
        clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
        padding: '2.5rem 3rem',
      }
      break
    default:
      shapeStyles = { borderRadius: 4 }
  }

  const handleLinkClick = (title: string) => {
    const nodes = getNodes()
    const target = nodes.find(
      n => typeof n.data?.label === 'string' && n.data.label === title
    )
    if (target) {
      setNodes(cur => cur.map(n => ({ ...n, selected: n.id === target.id })))
      try {
        setCenter?.(target.position.x, target.position.y, { zoom: 1.2, duration: 500 })
      } catch { /* viewport animation is optional */ }
      return
    }
    if (!confirm(`Create node "${title}" and link it as a child?`)) return
    setNodes(cur => {
      const me = cur.find(n => n.id === id)
      const newId = `n${Date.now()}_${Math.round(Math.random() * 1000)}`
      const newNode = {
        id: newId,
        type: 'editable',
        data: { label: title },
        position: { x: (me?.position.x ?? 0) + 200, y: (me?.position.y ?? 0) + 120 },
        selected: false,
      }
      setEdges?.(eds =>
        eds.concat({ id: `e_${Date.now()}`, source: id, target: newId, type: 'mind' } as Edge)
      )
      return cur.concat(newNode as Node)
    })
  }

  const renderLabel = (text: string | undefined) => {
    const content = String(text ?? '')
    const tokens = parseWikilinks(content)
    return (
      <span>
        {tokens.map((t, i) =>
          t.type === 'text' ? (
            <span key={i}>{t.value}</span>
          ) : (
            <button
              key={i}
              className="underline"
              onMouseDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation()
                handleLinkClick(t.title)
              }}
            >
              [[{t.title}]]
            </button>
          )
        )}
      </span>
    )
  }

  const setColor = (newColor: string) => {
    setNodes(nodes =>
      nodes.map(n => (n.id === id ? { ...n, data: { ...n.data, color: newColor, borderColor: undefined } } : n))
    )
  }

  const setShape = (newShape: string) => {
    setNodes(nodes =>
      nodes.map(n => (n.id === id ? { ...n, data: { ...n.data, shape: newShape } } : n))
    )
  }

  return (
    <div
      className="mind-node relative min-w-[140px] text-sm"
      style={{ filter: selected ? 'drop-shadow(0 4px 12px rgba(0,0,0,0.15))' : 'drop-shadow(0 2px 4px rgba(0,0,0,0.1))' }}
      onDoubleClick={e => {
        e.stopPropagation()
        setIsEditing(true)
      }}
      onPointerDown={e => {
        if (isEditing) e.stopPropagation()
      }}
    >
      <div
        className="border-2 px-4 py-3"
        style={{ ...baseStyles, ...scaled, ...shapeStyles }}
      >
        <NodeToolbar isVisible={selected} position={Position.Top} className="flex gap-1 p-1 rounded-lg bg-white shadow-lg border border-slate-200">
          {/* Color presets */}
          <div className="flex gap-0.5 pr-2 border-r border-slate-200">
            {colorPresets.slice(0, 6).map(preset => (
              <button
                key={preset.value}
                className={`w-5 h-5 rounded-full border-2 transition-transform hover:scale-110 ${color === preset.value ? 'border-blue-500' : 'border-transparent'}`}
                style={{ background: preset.value }}
                onPointerDown={e => e.stopPropagation()}
                onClick={() => setColor(preset.value)}
                title={preset.name}
              />
            ))}
          </div>
          
          {/* Shape selector */}
          <select
            className="text-xs bg-transparent border-none cursor-pointer text-slate-600"
            onPointerDown={e => e.stopPropagation()}
            value={shape}
            onChange={e => setShape(e.target.value)}
          >
            <option value="rect">▭ Rect</option>
            <option value="rounded">▢ Rounded</option>
            <option value="ellipse">⬭ Ellipse</option>
            <option value="circle">⬤ Circle</option>
            <option value="diamond">◇ Diamond</option>
          </select>
          
          {/* Actions */}
          <button
            className="px-2 py-0.5 text-xs rounded hover:bg-slate-100 text-slate-600"
            onPointerDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation()
              setIsEditing(true)
            }}
          >
            ✏️
          </button>
          <button
            className="px-2 py-0.5 text-xs rounded hover:bg-slate-100 text-slate-600"
            onPointerDown={e => e.stopPropagation()}
            onClick={() =>
              setNodes(nodes =>
                nodes.map(n =>
                  n.id === id
                    ? { ...n, data: { ...n.data, collapsed: !n.data?.collapsed } }
                    : n
                )
              )
            }
            title={isCollapsed ? 'Expand' : 'Collapse'}
          >
            {isCollapsed ? '➕' : '➖'}
          </button>
          <button
            className="px-2 py-0.5 text-xs rounded hover:bg-slate-100 text-slate-600"
            onPointerDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation()
              setNodes(nodes => {
                const original = nodes.find(n => n.id === id)
                if (!original) return nodes
                const clone = {
                  ...original,
                  id: `${original.id}-copy-${Math.floor(Math.random() * 1e6)}`,
                  position: { x: original.position.x + 40, y: original.position.y + 40 },
                  selected: false,
                }
                return nodes.concat(clone)
              })
            }}
            title="Duplicate"
          >
            📋
          </button>
        </NodeToolbar>

        {!isCollapsed && <NodeResizer isVisible={selected} minWidth={120} minHeight={36} />}

        {isEditing ? (
          <input
            ref={inputRef}
            className="nodrag nowheel w-full bg-transparent outline-none font-medium"
            style={{ fontSize, color: textColor }}
            value={value}
            onChange={e => setValue(e.target.value)}
            onBlur={() => commit(value)}
            onKeyDown={e => {
              // These keys finish the edit and go no further: the canvas shortcuts
              // (Enter adds a sibling, Tab adds a child) are for the next press.
              if (e.key !== 'Enter' && e.key !== 'Escape' && e.key !== 'Tab') return
              e.stopPropagation()
              e.nativeEvent.stopImmediatePropagation()
              if (e.key === 'Tab') e.preventDefault()
              if (e.key === 'Escape') cancel()
              else commit(value)
            }}
            onPointerDown={e => e.stopPropagation()}
            onDoubleClick={e => e.stopPropagation()}
            draggable={false}
          />
        ) : (
          <div
            className="font-medium text-center"
            style={{ fontSize, color: textColor, maxWidth: shape === 'circle' ? undefined : frame.maxLabel, overflowWrap: 'anywhere', lineHeight: 1.4 }}
          >
            {renderLabel(data?.label)}
          </div>
        )}
        {chips.length > 0 && !isEditing && (
          <div className="mind-node-links">
            {chips.map(chip => (
              <button
                key={chip.field}
                className="nodrag"
                title={chip.title}
                aria-label={chip.title}
                onPointerDown={e => e.stopPropagation()}
                onDoubleClick={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation()
                  const target = String(data[chip.field])
                  if (chip.type) openAtlasItem(chip.type, target)
                  else window.location.hash = hashFor('mind', target)
                }}
              >
                {chip.icon}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Connection handles. Always present: a collapsed node still needs its incoming edge. */}
      <Handle type="target" position={Position.Top} id="t" className="mind-handle" />
      <Handle type="source" position={Position.Bottom} id="b" className="mind-handle" />
      <Handle type="source" position={Position.Left} id="l" className="mind-handle" />
      <Handle type="target" position={Position.Right} id="r" className="mind-handle" />

      {/* Collapsed indicator */}
      {isCollapsed && (
        <button
          className="mind-node-expand nodrag"
          title="Expand branch"
          aria-label="Expand branch"
          onPointerDown={e => e.stopPropagation()}
          onClick={e => {
            e.stopPropagation()
            setNodes(nodes => nodes.map(n => (n.id === id ? { ...n, data: { ...n.data, collapsed: false } } : n)))
          }}
        >
          +
        </button>
      )}
    </div>
  )
}

export default EditableNode
