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

// Snapshot-based undo/redo: every committed graph change pushes a copy;
// undo/redo restore a copy without pushing a new one.
export function useBoardHistory({ nodes, edges, loaded, setNodes, setEdges }: Args) {
  const history = useRef<Snapshot[]>([])
  const index = useRef(-1)
  const navigating = useRef(false)

  useEffect(() => {
    if (!loaded || navigating.current) return
    const snapshot: Snapshot = { nodes: JSON.parse(JSON.stringify(nodes)), edges: JSON.parse(JSON.stringify(edges)) }
    history.current = history.current.slice(0, index.current + 1)
    history.current.push(snapshot)
    index.current = history.current.length - 1
  }, [nodes, edges, loaded])

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= history.current.length) return
      navigating.current = true
      index.current = to
      const snapshot = history.current[to]
      setNodes(snapshot.nodes)
      setEdges(snapshot.edges)
      queueMicrotask(() => {
        navigating.current = false
      })
    },
    [setEdges, setNodes]
  )

  const undo = useCallback(() => go(index.current - 1), [go])
  const redo = useCallback(() => go(index.current + 1), [go])
  return { undo, redo }
}
