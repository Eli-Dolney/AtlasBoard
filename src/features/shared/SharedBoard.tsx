import { createContext, useContext, useEffect, useRef, useState } from 'react'
import {
  ReactFlow,
  Handle,
  Position,
  applyNodeChanges,
  type Node,
  type Edge,
  type NodeProps,
  type ReactFlowInstance,
} from '@reactflow/core'
import { Background as FlowBackground } from '@reactflow/background'
import { Controls as FlowControls } from '@reactflow/controls'
import '@reactflow/core/dist/style.css'
import '@reactflow/controls/dist/style.css'
import * as Y from 'yjs'
import { HocuspocusProvider } from '@hocuspocus/provider'
import { IndexeddbPersistence } from 'y-indexeddb'
import {
  LOCAL_EDIT,
  editText,
  plain,
  readGraph,
  removeNodes,
  stateStamp,
  toShared,
  type Json,
} from './boardModel'
import type { User } from './api'

const BoardContext = createContext<Y.Doc | null>(null)
function SharedText({ text, label }: { text: Y.Text; label: string }) {
  const [value, setValue] = useState(text.toString())
  const ref = useRef<HTMLTextAreaElement>(null)
  const selection = useRef<{ start: Y.RelativePosition; end: Y.RelativePosition } | null>(null)
  useEffect(() => {
    const update = () => {
      setValue(text.toString())
      if (document.activeElement === ref.current && selection.current) {
        const a = Y.createAbsolutePositionFromRelativePosition(selection.current.start, text.doc!),
          b = Y.createAbsolutePositionFromRelativePosition(selection.current.end, text.doc!)
        if (a && b) requestAnimationFrame(() => ref.current?.setSelectionRange(a.index, b.index))
      }
    }
    text.observe(update)
    update()
    return () => text.unobserve(update)
  }, [text])
  return (
    <textarea
      ref={ref}
      className="nodrag nowheel"
      aria-label={label}
      value={value}
      rows={Math.min(8, Math.max(1, value.split('\n').length))}
      onSelect={e => {
        selection.current = {
          start: Y.createRelativePositionFromTypeIndex(text, e.currentTarget.selectionStart),
          end: Y.createRelativePositionFromTypeIndex(text, e.currentTarget.selectionEnd),
        }
      }}
      onChange={e => {
        selection.current = null
        editText(text, e.target.value)
        setValue(text.toString())
      }}
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'z') e.preventDefault()
      }}
    />
  )
}
function SharedField({
  value,
  label,
  parent,
  field,
}: {
  value: unknown
  label: string
  parent: Y.Map<unknown> | Y.Array<unknown>
  field: string | number
}) {
  const doc = useContext(BoardContext)!
  if (value instanceof Y.Text)
    return (
      <label className="shared-field">
        <span>{label}</span>
        <SharedText text={value} label={label} />
      </label>
    )
  if (value instanceof Y.Map)
    return (
      <fieldset className="shared-subfields">
        <legend>{label}</legend>
        {[...value.entries()]
          .filter(([k]) => k !== 'id')
          .map(([k, v]) => (
            <SharedField key={k} value={v} label={k} parent={value} field={k} />
          ))}
      </fieldset>
    )
  if (value instanceof Y.Array)
    return (
      <fieldset className="shared-subfields">
        <legend>{label}</legend>
        {value.toArray().map((v, i) => (
          <div key={v instanceof Y.Map && v.has('id') ? String(plain(v.get('id'))) : i}>
            <SharedField value={v} label={`${label} ${i + 1}`} parent={value} field={i} />
            <button
              className="nodrag"
              aria-label={`Remove ${label} ${i + 1}`}
              onClick={() => doc.transact(() => value.delete(i, 1), LOCAL_EDIT)}
            >
              Remove item
            </button>
          </div>
        ))}
        <button
          className="nodrag"
          onClick={() =>
            doc.transact(() => {
              const example = value.length ? plain(value.get(0)) : null
              let item: Json = { id: crypto.randomUUID(), text: 'New item', done: false }
              if (example && typeof example === 'object' && !Array.isArray(example))
                item = Object.fromEntries(
                  Object.entries(example).map(([k, v]) => [
                    k,
                    k === 'id'
                      ? crypto.randomUUID()
                      : typeof v === 'boolean'
                        ? false
                        : typeof v === 'number'
                          ? 0
                          : typeof v === 'string'
                            ? 'New item'
                            : Array.isArray(v)
                              ? []
                              : v,
                  ])
                )
              else if (typeof example === 'string') item = 'New item'
              value.push([toShared(item)])
            }, LOCAL_EDIT)
          }
        >
          Add item
        </button>
      </fieldset>
    )
  const set = (v: Json) =>
    doc.transact(() => {
      if (parent instanceof Y.Map) parent.set(String(field), v)
      else {
        parent.delete(Number(field), 1)
        parent.insert(Number(field), [v])
      }
    }, LOCAL_EDIT)
  if (typeof value === 'boolean')
    return (
      <label className="shared-check">
        <input
          className="nodrag"
          type="checkbox"
          checked={value}
          onChange={e => set(e.target.checked)}
        />
        {label}
      </label>
    )
  if (typeof value === 'number')
    return (
      <label className="shared-field">
        {label}
        <input
          className="nodrag"
          type="number"
          value={value}
          onChange={e => {
            if (e.target.value !== '') set(Number(e.target.value))
          }}
        />
      </label>
    )
  return null
}
function SharedNode({ id, selected }: NodeProps) {
  const doc = useContext(BoardContext)!,
    node = doc.getMap('nodes').get(id) as Y.Map<unknown> | undefined
  if (!node) return null
  const data = node.get('data') as Y.Map<unknown>
  const color = plain(data.get('color'))
  return (
    <div
      className={`shared-node ${selected ? 'is-selected' : ''}`}
      style={{ borderTopColor: typeof color === 'string' ? color : 'var(--shared-accent)' }}
    >
      <Handle type="target" position={Position.Top} />
      <div className="shared-node-grip">
        Drag to move · {String(plain(node.get('type')) || 'node')}
      </div>
      {[...data.entries()]
        .filter(
          ([k]) => !['id', 'editing', 'color', 'bgColor', 'borderColor', 'textColor'].includes(k)
        )
        .map(([k, v]) => (
          <SharedField
            key={k}
            value={v}
            label={k === 'label' ? 'Text' : k}
            parent={data}
            field={k}
          />
        ))}
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}
const nodeTypes = { shared: SharedNode }
export default function SharedBoard({
  boardId,
  projectId,
  user,
  onAccessLost,
}: {
  boardId: string
  projectId: string
  user: User
  onAccessLost: () => void
}) {
  const [doc] = useState(() => new Y.Doc({ gc: false }))
  const [nodes, setNodes] = useState<Node[]>([]),
    [edges, setEdges] = useState<Edge[]>([])
  const [ready, setReady] = useState(false),
    [connected, setConnected] = useState(false),
    [saved, setSaved] = useState(false),
    [error, setError] = useState(''),
    [people, setPeople] = useState<string[]>([])
  const flow = useRef<ReactFlowInstance | null>(null)
  const undo = useRef<Y.UndoManager | null>(null)
  const status = useRef({ saved: false, connected: false })
  const accessLost = useRef(onAccessLost)
  useEffect(() => {
    accessLost.current = onAccessLost
  }, [onAccessLost])
  useEffect(() => {
    let stopped = false,
      lastSaved = '',
      timer: ReturnType<typeof setTimeout> | undefined
    const persistence = new IndexeddbPersistence(
      `atlas-shared-${user.id}-${projectId}-${boardId}`,
      doc
    )
    const manager = new Y.UndoManager([doc.getMap('nodes'), doc.getMap('edges')], {
      trackedOrigins: new Set([LOCAL_EDIT]),
      captureTimeout: 350,
    })
    undo.current = manager
    let provider: HocuspocusProvider | undefined
    const render = () => {
      const graph = readGraph(doc)
      setNodes(previous =>
        graph.nodes.map(n => ({
          id: n.id,
          type: 'shared',
          position: n.position,
          data: {},
          selected: previous.find(p => p.id === n.id)?.selected,
        }))
      )
      setEdges(previous =>
        graph.edges.map(e => ({ ...e, selected: previous.find(p => p.id === e.id)?.selected }))
      )
      const isSaved = stateStamp(doc) === lastSaved
      setSaved(isSaved)
      status.current.saved = isSaved
    }
    const changed = () => {
      render()
      clearTimeout(timer)
      timer = setTimeout(() => provider?.sendStateless('save-status'), 350)
    }
    doc.on('update', changed)
    void persistence.whenSynced
      .then(() => {
        if (stopped) return
        provider = new HocuspocusProvider({
          url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collaboration`,
          name: boardId,
          document: doc,
          token: 'cookie',
          onStatus: ({ status: s }) => {
            setConnected(s === 'connected')
            status.current.connected = s === 'connected'
            if (s !== 'connected') setSaved(false)
          },
          onSynced: () => {
            setReady(true)
            render()
            provider?.sendStateless('save-status')
          },
          onAuthenticationFailed: () => {
            setError('Access ended. Sign in again or ask the project owner.')
            accessLost.current()
          },
          onAwarenessUpdate: ({ states }) =>
            setPeople([...new Set(states.map(s => String(s.user?.name || 'Collaborator')))]),
          onStateless: ({ payload }) => {
            try {
              const message = JSON.parse(payload)
              if (message.type === 'saved') {
                lastSaved = message.stamp
                render()
                setError('')
              } else if (message.type === 'save-error') {
                setSaved(false)
                status.current.saved = false
                setError(
                  'Server could not save. Your changes remain on this device; reconnect to retry.'
                )
              }
            } catch {
              /* Ignore unknown protocol messages. */
            }
          },
        })
        provider.setAwarenessField('user', { name: user.username })
      })
      .catch(() => setError('Local recovery storage is unavailable. Try a regular browser window.'))
    const leaving = (event: BeforeUnloadEvent) => {
      if (!status.current.saved) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', leaving)
    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('beforeunload', leaving)
      doc.off('update', changed)
      provider?.destroy()
      manager.destroy()
      void persistence.destroy()
    }
  }, [doc, boardId, projectId, user.id, user.username])
  const add = (type: string) => {
    undo.current?.stopCapturing()
    doc.transact(() => {
      const id = crypto.randomUUID(),
        data: Record<string, Json> =
          type === 'checklist'
            ? {
                title: 'Checklist',
                items: [{ id: crypto.randomUUID(), text: 'New item', done: false }],
              }
            : type === 'note'
              ? { text: 'New note', color: '#fef9c3' }
              : { label: 'New idea' }
      doc.getMap('nodes').set(
        id,
        toShared({
          id,
          type,
          position: {
            x: nodes.length ? Math.max(...nodes.map(n => n.position.x)) + 330 : 0,
            y: nodes[0]?.position.y || 0,
          },
          data,
        })
      )
    }, LOCAL_EDIT)
    requestAnimationFrame(() => flow.current?.fitView({ padding: 0.2, maxZoom: 1, duration: 150 }))
  }
  const removeSelected = () => {
    undo.current?.stopCapturing()
    removeNodes(
      doc,
      nodes.filter(n => n.selected).map(n => n.id)
    )
    doc.transact(
      () => edges.filter(e => e.selected).forEach(e => doc.getMap('edges').delete(e.id)),
      LOCAL_EDIT
    )
  }
  return (
    <BoardContext.Provider value={doc}>
      <section
        className="shared-board"
        onKeyDown={e => {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault()
            if (e.shiftKey) undo.current?.redo()
            else undo.current?.undo()
          }
        }}
      >
        <div className="shared-board-tools">
          <button disabled={!ready} onClick={() => add('editable')}>
            + Idea
          </button>
          <button disabled={!ready} onClick={() => add('note')}>
            + Note
          </button>
          <button disabled={!ready} onClick={() => add('checklist')}>
            + Checklist
          </button>
          <button disabled={!ready} onClick={() => undo.current?.undo()}>
            Undo
          </button>
          <button disabled={!ready} onClick={() => undo.current?.redo()}>
            Redo
          </button>
          <button disabled={!ready} onClick={removeSelected}>
            Delete selected
          </button>
          <span role="status">
            {!connected
              ? 'Offline · edits stay on this device'
              : saved
                ? 'Saved to server'
                : 'Saving…'}
          </span>
          <span>{people.join(', ')}</span>
        </div>
        {error && <p role="alert">{error}</p>}
        {!ready && <p>Connecting to board…</p>}
        <div className="shared-flow">
          <ReactFlow
            nodes={nodes}
            onInit={instance => {
              flow.current = instance
            }}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ maxZoom: 1, padding: 0.2 }}
            nodesDraggable={ready}
            nodesConnectable={ready}
            deleteKeyCode={null}
            onNodeDragStart={() => undo.current?.stopCapturing()}
            onNodeDragStop={() => undo.current?.stopCapturing()}
            onNodesChange={changes => {
              setNodes(current => applyNodeChanges(changes, current))
              doc.transact(() => {
                for (const c of changes)
                  if (c.type === 'position' && c.position) {
                    const n = doc.getMap('nodes').get(c.id) as Y.Map<unknown> | undefined
                    const p = n?.get('position') as Y.Map<unknown> | undefined
                    if (p?.get('x') !== c.position.x) p?.set('x', c.position.x)
                    if (p?.get('y') !== c.position.y) p?.set('y', c.position.y)
                  }
              }, LOCAL_EDIT)
            }}
            onEdgesChange={changes =>
              setEdges(current =>
                current.map(e => ({
                  ...e,
                  selected:
                    changes.find(c => c.type === 'select' && c.id === e.id)?.type === 'select'
                      ? (
                          changes.find(c => c.type === 'select' && c.id === e.id) as {
                            selected: boolean
                          }
                        ).selected
                      : e.selected,
                }))
              )
            }
            onConnect={c => {
              undo.current?.stopCapturing()
              if (c.source && c.target)
                doc.transact(() => {
                  const id = crypto.randomUUID()
                  doc
                    .getMap('edges')
                    .set(id, toShared({ id, source: c.source!, target: c.target! }))
                }, LOCAL_EDIT)
            }}
          >
            <FlowBackground />
            <FlowControls />
          </ReactFlow>
        </div>
      </section>
    </BoardContext.Provider>
  )
}
