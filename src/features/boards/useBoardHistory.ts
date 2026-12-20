import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import type { Edge, Node } from '@reactflow/core'
import type { NodeData } from './boardTypes'

type Snapshot = { nodes: Node[]; edges: Edge[] }
type Args = {
  nodes: Node<NodeData>[]
  edges: Edge[]
  loaded: boolean
  setNodes: Dispatch<SetStateAction<Node<NodeData>[]>>
  setEdges: Dispatch<SetStateAction<Edge[]>>
}

const LIMIT = 150
const BURST_MS = 350

// True when two graphs differ only in things undo should not step through:
// selection, drag state and measured sizes.
function sameContent(a: Snapshot, b: Snapshot) {
  if (a.nodes.length !== b.nodes.length || a.edges.length !== b.edges.length) return false
  for (let i = 0; i < a.nodes.length; i++) {
    const x = a.nodes[i]
    const y = b.nodes[i]
    if (x === y) continue
    if (x.id !== y.id || x.data !== y.data || x.type !== y.type || x.position.x !== y.position.x || x.position.y !== y.position.y) return false
  }
  for (let i = 0; i < a.edges.length; i++) {
    const x = a.edges[i]
    const y = b.edges[i]
    if (x === y) continue
    if (x.id !== y.id || x.source !== y.source || x.target !== y.target || x.data !== y.data || x.type !== y.type || x.style !== y.style) return false
  }
  return true
}

// Undo/redo over snapshots of the graph. Node and edge objects are never
// mutated in place, so a snapshot is just the two arrays: cheap enough to take
// on every change, even for maps with thousands of nodes. A burst of changes
// (dragging, a layout animating in) collapses into one step.
export function useBoardHistory({ nodes, edges, loaded, setNodes, setEdges }: Args) {
  const history = useRef<Snapshot[]>([])
  const index = useRef(-1)
  const navigating = useRef(false)
  const lastPush = useRef(0)

  useEffect(() => {
    if (!loaded || navigating.current) return
    const snapshot: Snapshot = { nodes, edges }
    const current = history.current[index.current]
    if (current && sameContent(current, snapshot)) return
    const now = Date.now()
    history.current = history.current.slice(0, index.current + 1)
    if (current && index.current > 0 && now - lastPush.current < BURST_MS) history.current[index.current] = snapshot
    else history.current.push(snapshot)
    if (history.current.length > LIMIT) history.current.shift()
    index.current = history.current.length - 1
    lastPush.current = now
  }, [nodes, edges, loaded])

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= history.current.length) return
      navigating.current = true
      index.current = to
      const snapshot = history.current[to]
      setNodes(snapshot.nodes.map(node => (node.selected ? { ...node, selected: false } : node)))
      setEdges(snapshot.edges)
      // The restored graph reaches this hook's effect on the next render; let it pass.
      window.setTimeout(() => {
        navigating.current = false
      }, 0)
    },
    [setEdges, setNodes]
  )

  const undo = useCallback(() => go(index.current - 1), [go])
  const redo = useCallback(() => go(index.current + 1), [go])
  return { undo, redo }
}
