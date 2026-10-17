import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { Edge, Node } from '@reactflow/core'
import { db } from '../../lib/db'
import { debounce } from '../../lib/autosave'
import { searchService } from '../../lib/search'
import type { NodeData } from './boardTypes'

type Args = {
  boardId: string
  workspaceId: string
  areaId: string
  nodes: Node<NodeData>[]
  edges: Edge[]
  setNodes: Dispatch<SetStateAction<Node<NodeData>[]>>
  setEdges: Dispatch<SetStateAction<Edge[]>>
}

const defaultNode: Node = { id: 'n1', position: { x: 0, y: 0 }, data: { label: 'Central Idea' }, type: 'editable' }

// Loads a board from Dexie, autosaves it (debounced) while it changes, and
// saves once more on unmount. Keeps refs to the latest graph for callers that
// need it outside React's render cycle.
export function useBoardDocument({ boardId, workspaceId, areaId, nodes, edges, setNodes, setEdges }: Args) {
  const [loaded, setLoaded] = useState(false)
  const [title, setTitle] = useState('Untitled Board')
  const nodesRef = useRef<Node[]>([])
  const edgesRef = useRef<Edge[]>([])
  const titleRef = useRef('Untitled Board')
  const loadedRef = useRef(false)

  useEffect(() => {
    void (async () => {
      const rec = await db.boards.get(boardId)
      if (rec?.data) {
        try {
          const parsed = JSON.parse(rec.data) as { nodes: Node[]; edges: Edge[] }
          const upgradedNodes: Node[] = parsed.nodes.map(n => ({
            ...n,
            type: n.type || 'editable',
            data: { label: (n?.data as NodeData)?.label ?? 'New Node', ...(n.data as NodeData) },
          }))
          setNodes(upgradedNodes)
          setEdges(parsed.edges)
          nodesRef.current = upgradedNodes
          edgesRef.current = parsed.edges
        } catch {
          setNodes([defaultNode])
          nodesRef.current = [defaultNode]
        }
      } else {
        setNodes([defaultNode])
        nodesRef.current = [defaultNode]
        await db.boards.put({
          ...rec,
          id: boardId,
          workspaceId,
          title: rec?.title ?? 'Untitled Board',
          data: JSON.stringify({ nodes: [defaultNode], edges: [] }),
          updatedAt: Date.now(),
          areaId,
        })
      }
      setTitle(rec?.title ?? 'Untitled Board')
      titleRef.current = rec?.title ?? 'Untitled Board'
      setLoaded(true)
      loadedRef.current = true
      try {
        await searchService.initialize()
      } catch (error) {
        console.warn('Failed to initialize search service:', error)
      }
    })()
  }, [areaId, boardId, setEdges, setNodes, workspaceId])

  const persist = useMemo(
    () =>
      debounce(async (n: Node[], e: Edge[]) => {
        await db.boards.update(boardId, { title, data: JSON.stringify({ nodes: n, edges: e }), updatedAt: Date.now(), areaId })
      }, 500),
    [areaId, boardId, title]
  )

  useEffect(() => {
    if (!loaded) return
    nodesRef.current = nodes
    edgesRef.current = edges
    persist(nodes, edges)
  }, [nodes, edges, loaded, persist])

  useEffect(() => {
    titleRef.current = title
  }, [title])

  // Save immediately when leaving the board (bypasses the debounce).
  useEffect(() => {
    return () => {
      if (!loadedRef.current) return
      db.boards
        .update(boardId, { title: titleRef.current, data: JSON.stringify({ nodes: nodesRef.current, edges: edgesRef.current }), updatedAt: Date.now(), areaId })
        .catch(err => console.error('Failed to save board on unmount:', err))
    }
  }, [areaId, boardId, workspaceId])

  return { loaded, title, setTitle, nodesRef, edgesRef }
}
