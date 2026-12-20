import { activeWorkspaceTasks } from '../../lib/tasks'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
  type OnConnect,
  type ReactFlowInstance,
} from '@reactflow/core'
import { MiniMap } from '@reactflow/minimap'
import { Controls } from '@reactflow/controls'
import { Background } from '@reactflow/background'
import '@reactflow/core/dist/style.css'
import '@reactflow/minimap/dist/style.css'
import '@reactflow/controls/dist/style.css'
// background package does not ship a separate style entry; core styles are enough
import { db, type BoardTemplate } from '../../lib/db'
import { EditableNode } from './EditableNode'
import LabeledEdge from './LabeledEdge'
import NoteNode from './NoteNode'
import ChecklistNode from './ChecklistNode'
import KanbanNode from './KanbanNode'
import TimelineNode from './TimelineNode'
import MatrixNode from './MatrixNode'
import QuickPalette from './QuickPalette'
import { onOpenQuickPalette } from '../../lib/events'
import { SearchDialog } from '../../components/SearchDialog'
import type { SearchResult } from '../../lib/search'
import { WelcomeScreen } from '../../components/WelcomeScreen'
import { MIND_MAP_TEMPLATES, WORKSPACE_MAP_TEMPLATE_ID, buildTemplateGraph, parseCustomMindMapTemplate, resolveMindMapTemplateId, type BuiltInTemplateId } from './mindmapTemplates'
import { useLiveQuery } from 'dexie-react-hooks'
import { openAtlasItem } from '../../lib/navigation'
import OutlinePanel from './OutlinePanel'
import { graphToOutline, outlineToGraph, parseOutlineFile } from '../../lib/outline'
import { hashFor } from '../../lib/routes'
import { defaultAreaId } from '../../lib/lifeBootstrap'
import { buildForest, isCrossLink, layoutGraph, nodeSize, rememberedLayout, type LayoutStyle } from './boardLayouts'
import { colorByBranch, crossLinkEdge, flowFor, toBranchEdges } from './mapBuilder'
import { buildWorkspaceMap, loadWorkspaceSnapshot } from './workspaceMap'
import MindEdge from './MindEdge'
import type { BoardCanvasProps, CanvasNode, NodeData } from './boardTypes'
import { useBoardDocument } from './useBoardDocument'
import { useBoardHistory } from './useBoardHistory'
import BoardLeftbar from './BoardLeftbar'
import BoardInspector from './BoardInspector'
import BoardMenus, { type MenuId } from './BoardMenus'

// --- Node and Edge Types (defined outside component to avoid React Flow warnings)
const nodeTypes = {
  editable: EditableNode,
  note: NoteNode,
  checklist: ChecklistNode,
  kanban: KanbanNode,
  timeline: TimelineNode,
  matrix: MatrixNode,
}

const edgeTypes = { labeled: LabeledEdge, mind: MindEdge }

// Above this many nodes the canvas only mounts what is on screen and drops
// per-node shadows and layout animation.
const BIG_MAP = 250
const minimapColor = (node: Node) => (node.data as NodeData)?.borderColor ?? ((node.data as NodeData)?.color && (node.data as NodeData).color !== '#ffffff' ? (node.data as NodeData).color! : '#a1a1aa')
const uid = (prefix: string) => `${prefix}${Date.now().toString(36)}_${Math.round(Math.random() * 1e6).toString(36)}`

export const BoardCanvas: React.FC<BoardCanvasProps> = ({ boardId, workspaceId, areaId: areaIdProp, onOpenTools, focusNodeId, templateId, onHashConsumed }) => {
  const areaId = areaIdProp ?? defaultAreaId(workspaceId)
  // Keep React Flow's configuration references stable across state updates and
  // Vite hot reloads; changing either reference makes the canvas rebuild nodes.
  const flowNodeTypes = useMemo(() => nodeTypes, [])
  const flowEdgeTypes = useMemo(() => edgeTypes, [])
  // Start with empty nodes - will be populated from DB or with default after load
  const [nodes, setNodes, onNodesChange] = useNodesState<NodeData>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge[]>([])
  const { loaded, title, setTitle, nodesRef, edgesRef } = useBoardDocument({ boardId, workspaceId, areaId, nodes, edges, setNodes, setEdges })
  const { undo, redo } = useBoardHistory({ nodes, edges, loaded, setNodes, setEdges })
  const [focusRootId, setFocusRootId] = useState<string | null>(null)
  const [showSearch, setShowSearch] = useState(false)
  const [showOutline, setShowOutline] = useState(() => localStorage.getItem('atlas-outline-open') === '1')
  useEffect(() => localStorage.setItem('atlas-outline-open', showOutline ? '1' : '0'), [showOutline])
  const [showWelcome, setShowWelcome] = useState(() => !localStorage.getItem('atlas-welcome-shown'))
  // The welcome screen is for first visits. Someone who already has several
  // maps (or restored a copy) skips it unless Settings asked to show it again.
  const boardCount = useLiveQuery(() => db.boards.where('workspaceId').equals(workspaceId).count(), [workspaceId])
  useEffect(() => {
    if (!showWelcome || boardCount === undefined) return
    if (boardCount > 1 && !localStorage.getItem('atlas-welcome-force')) {
      localStorage.setItem('atlas-welcome-shown', 'true')
      setShowWelcome(false)
    }
  }, [boardCount, showWelcome])

  const onConnect = useCallback<OnConnect>(
    connection => {
      setEdges(eds => addEdge(connection, eds))
    },
    [setEdges]
  )


  const createNode = useCallback(
    (partial: Partial<Node<NodeData>> & { position: { x: number; y: number } }): CanvasNode => {
      const id = `n${Date.now()}_${Math.round(Math.random() * 1000)}`
      return {
        id,
        type: partial.type ?? 'editable',
        data: { label: 'New Node', editing: true, ...(partial.data as NodeData) },
        position: partial.position,
        selected: true,
      } as CanvasNode
    },
    []
  )

  const onAddNode = useCallback(() => {
    const node = createNode({
      position: { x: Math.random() * 400 - 200, y: Math.random() * 200 - 100 },
    })
    setNodes(cur => [...cur.map(n => ({ ...n, selected: false })), node])
  }, [createNode, setNodes])

  const selectedNode = useMemo(() => nodes.find(n => n.selected), [nodes])
  const linkableTasks=useLiveQuery(()=>activeWorkspaceTasks(workspaceId),[workspaceId],[])
  const linkableEvents=useLiveQuery(()=>db.calendarEvents.where('workspaceId').equals(workspaceId).toArray(),[workspaceId],[])
  const linkableNotes=useLiveQuery(()=>db.notes.where('workspaceId').equals(workspaceId).toArray(),[workspaceId],[])
  const linkableDocs=useLiveQuery(()=>db.docs.where('workspaceId').equals(workspaceId).toArray(),[workspaceId],[])
  const linkableGoals=useLiveQuery(()=>db.goals.where('workspaceId').equals(workspaceId).toArray(),[workspaceId],[])
  const linkableBoards=useLiveQuery(()=>db.boards.where('workspaceId').equals(workspaceId).toArray(),[workspaceId],[])
  const linkableAreas=useLiveQuery(()=>db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'),[workspaceId],[])
  const updateSelectedData=useCallback((updates:Partial<NodeData>)=>{if(!selectedNode)return;setNodes(current=>current.map(node=>node.id===selectedNode.id?{...node,data:{...node.data,...updates}}:node))},[selectedNode,setNodes])

  const findNodeByTitle = useCallback(
    (title: string) => {
      return nodes.find(
        n =>
          typeof (n.data as NodeData)?.label === 'string' &&
          ((n.data as NodeData).label as string).trim() === title.trim()
      )
    },
    [nodes]
  )

  // A new branch edge in the parent's colour.
  const branchEdgeFrom = useCallback(
    (parent: Node<NodeData>, targetId: string): Edge => {
      const incoming = edgesRef.current.find(e => !isCrossLink(e) && e.target === parent.id)
      const stroke = parent.data?.borderColor ?? (incoming?.style?.stroke as string | undefined)
      const flow = (incoming?.data as { flow?: 'h' | 'v' } | undefined)?.flow ?? flowFor(parent.data?.layout)
      return { id: uid('e'), source: parent.id, target: targetId, type: 'mind', ...(flow ? { data: { flow } } : {}), ...(stroke ? { style: { stroke, strokeWidth: 1.6 } } : {}) }
    },
    [edgesRef]
  )

  // Where a new child should appear: under the parent's last child, or beside
  // the parent on the side that faces away from its own parent.
  const childSlot = useCallback(
    (parent: Node<NodeData>) => {
      const byId = new Map(nodesRef.current.map(n => [n.id, n]))
      const kids = edgesRef.current
        .filter(e => !isCrossLink(e) && e.source === parent.id)
        .map(e => byId.get(String(e.target)))
        .filter((n): n is Node => !!n)
      if (kids.length) {
        const last = kids.reduce((a, b) => (b.position.y > a.position.y ? b : a))
        return { x: last.position.x, y: last.position.y + nodeSize(last).h + 16 }
      }
      const incoming = edgesRef.current.find(e => !isCrossLink(e) && e.target === parent.id)
      const grand = incoming ? byId.get(String(incoming.source)) : undefined
      const leftward = !!grand && grand.position.x > parent.position.x
      return { x: leftward ? parent.position.x - 64 - 150 : parent.position.x + nodeSize(parent).w + 64, y: parent.position.y }
    },
    [edgesRef, nodesRef]
  )

  const childData = (parent: Node<NodeData>): NodeData => (parent.data?.borderColor ? { borderColor: parent.data.borderColor, color: '#ffffff' } : {})

  const createAndLinkFromSelection = useCallback(
    (title: string) => {
      if (!selectedNode) return
      const newNode = createNode({ position: childSlot(selectedNode), data: { ...childData(selectedNode), label: title, editing: false } })
      setNodes(cur => [...cur.map(n => ({ ...n, selected: n.id === newNode.id })), newNode])
      setEdges(cur => cur.concat(branchEdgeFrom(selectedNode, newNode.id)))
      rfInstance.current?.setCenter?.(newNode.position.x, newNode.position.y, { zoom: 1.1, duration: 500 })
    },
    [branchEdgeFrom, childSlot, createNode, selectedNode, setEdges, setNodes]
  )

  const onAddChild = useCallback(() => {
    if (!selectedNode) return
    const newNode = createNode({ position: childSlot(selectedNode), data: { ...childData(selectedNode), label: 'New Node', editing: true } })
    setNodes(cur => [...cur.map(n => (n.id === selectedNode.id ? { ...n, selected: false, data: { ...n.data, collapsed: false } } : { ...n, selected: false })), newNode])
    setEdges(cur => cur.concat(branchEdgeFrom(selectedNode, newNode.id)))
  }, [branchEdgeFrom, childSlot, createNode, selectedNode, setEdges, setNodes])

  const onAddSibling = useCallback(() => {
    if (!selectedNode) return
    const incoming = edgesRef.current.find(e => !isCrossLink(e) && e.target === selectedNode.id)
    const parent = incoming ? nodesRef.current.find(n => n.id === incoming.source) : undefined
    const newNode: Node = createNode({
      position: parent ? childSlot(parent) : { x: selectedNode.position.x, y: selectedNode.position.y + nodeSize(selectedNode).h + 24 },
      data: { ...(parent ? childData(parent) : {}), label: 'New Node', editing: true },
    })
    setNodes(cur => [...cur.map(n => ({ ...n, selected: false })), newNode])
    if (parent) setEdges(cur => cur.concat(branchEdgeFrom(parent, newNode.id)))
  }, [branchEdgeFrom, childSlot, createNode, edgesRef, nodesRef, selectedNode, setEdges, setNodes])

  // A dashed cross-link from the selected node to another one.
  const connectSelectionTo = useCallback(
    (targetId: string, label = '') => {
      if (!selectedNode || targetId === selectedNode.id) return
      setEdges(cur => cur.concat(crossLinkEdge(uid('x'), selectedNode.id, targetId, label)))
    },
    [selectedNode, setEdges]
  )

  const handleSearchResult = useCallback((result: SearchResult) => {
    if ((result.type === 'board' || result.type === 'node') && result.boardId) {
      window.location.hash = result.nodeId ? hashFor('mind', result.boardId, 'node', result.nodeId) : hashFor('mind', result.boardId)
      return
    }
    if (result.itemId && (result.type === 'task' || result.type === 'event' || result.type === 'note' || result.type === 'doc' || result.type === 'goal' || result.type === 'project' || result.type === 'idea' || result.type === 'journal')) {
      openAtlasItem(result.type, result.itemId)
      return
    }
    if (result.type === 'list') window.location.hash = result.listId ? hashFor('tasks', 'list', result.listId) : hashFor('tasks')
    if (result.type === 'habit') window.location.hash = '/habits'
  }, [])

  const attachNodeToSelection = useCallback(
    (type: 'note' | 'checklist', data: NodeData) => {
      if (!selectedNode) return
      const offsetX = 220
      const offsetY = 40
      const newNode = createNode({
        type,
        data,
        position: { x: selectedNode.position.x + offsetX, y: selectedNode.position.y + offsetY },
      })
      setNodes(cur => [...cur.map(n => ({ ...n, selected: false })), newNode])
      setEdges(cur => cur.concat(branchEdgeFrom(selectedNode, newNode.id)))
    },
    [branchEdgeFrom, createNode, selectedNode, setEdges, setNodes]
  )

  // Save current board as a reusable template
  const saveAsTemplate = useCallback(async () => {
    const name = prompt('Template name?')?.trim()
    if (!name) return
    const payload = JSON.stringify({ nodes, edges })
    await db.templates.put({ id: `tpl_${Date.now()}`, name, data: payload, createdAt: Date.now() })
    alert('Template saved! Find it under Templates menu.')
  }, [edges, nodes])

  const onDeleteSelected = useCallback(() => {
    const selectedNodeIds = new Set(nodes.filter(n => n.selected).map(n => n.id))
    if (selectedNodeIds.size === 0 && edges.every(e => !e.selected)) return
    setNodes(cur => cur.filter(n => !n.selected))
    setEdges(cur =>
      cur.filter(
        e =>
          !e.selected &&
          !selectedNodeIds.has(e.source as string) &&
          !selectedNodeIds.has(e.target as string)
      )
    )
  }, [edges, nodes, setEdges, setNodes])

  // Select all nodes and edges
  const onSelectAll = useCallback(() => {
    setNodes(cur => cur.map(n => ({ ...n, selected: true })))
    setEdges(cur => cur.map(e => ({ ...e, selected: true })))
  }, [setNodes, setEdges])

  // Delete all nodes and edges (with confirmation)
  const onDeleteAll = useCallback(() => {
    if (nodes.length === 0) return
    if (!window.confirm(`Delete all ${nodes.length} nodes and edges? This cannot be undone.`)) return
    setNodes([])
    setEdges([])
  }, [nodes.length, setNodes, setEdges])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null
      const isTyping =
        !!active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      if (isTyping && !showSearch) return

      if (showSearch) return // Let search dialog handle its own keys

      const isMod = e.metaKey || e.ctrlKey

      // Select all (Cmd/Ctrl + A)
      if (isMod && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        onSelectAll()
        return
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        onDeleteSelected()
        return
      }
      if (isMod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (isMod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (e.key === 'Tab') {
        e.preventDefault()
        onAddChild()
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        onAddSibling()
        return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onAddChild, onAddSibling, onDeleteSelected, onSelectAll, redo, showSearch, undo])

  const rfInstance = useRef<ReactFlowInstance | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  // Selects a node, opens any collapsed branch hiding it, and centres it.
  const focusNodeById = useCallback(
    (nodeId: string) => {
      const target = nodesRef.current.find(node => node.id === nodeId)
      if (!target) return false
      const forest = buildForest(nodesRef.current, edgesRef.current)
      const ancestors = new Set<string>()
      for (let id = forest.parent.get(nodeId); id; id = forest.parent.get(id)) ancestors.add(id)
      setNodes(current =>
        current.map(node => {
          const open = ancestors.has(node.id) && node.data?.collapsed
          const selected = node.id === nodeId
          return open || node.selected !== selected ? { ...node, selected, data: open ? { ...node.data, collapsed: false } : node.data } : node
        })
      )
      // Zoom so the node takes about a third of the canvas: hubs of big maps are far larger than leaves.
      const size = nodeSize(target)
      const room = canvasRef.current?.clientWidth ?? 1000
      rfInstance.current?.setCenter(target.position.x + size.w / 2, target.position.y + size.h / 2, { zoom: Math.min(1.2, (room * 0.34) / size.w), duration: 500 })
      return true
    },
    [edgesRef, nodesRef, setNodes]
  )
  // The topbar search: Enter jumps to the next node whose text matches.
  const findCursor = useRef({ query: '', index: -1 })
  const findInMap = useCallback(
    (raw: string) => {
      const query = raw.trim().toLowerCase()
      if (!query) return
      const matches = nodesRef.current.filter(n => `${n.data?.label ?? ''} ${n.data?.text ?? ''} ${n.data?.title ?? ''}`.toLowerCase().includes(query))
      if (!matches.length) return
      const index = findCursor.current.query === query ? (findCursor.current.index + 1) % matches.length : 0
      findCursor.current = { query, index }
      focusNodeById(matches[index].id)
    },
    [focusNodeById, nodesRef]
  )
  // "#/mind/<board>/node/<id>": centre that node once the board has loaded.
  // Waits a moment so it lands after the canvas's own fit-to-view on opening.
  useEffect(() => {
    if (!loaded || !focusNodeId) return
    const timer = window.setTimeout(() => {
      if (focusNodeById(focusNodeId)) onHashConsumed?.()
    }, 350)
    return () => window.clearTimeout(timer)
  }, [focusNodeId, focusNodeById, loaded, onHashConsumed])
  const [showMinimap, setShowMinimap] = useState(true)
  const [showUI, setShowUI] = useState(true)
  const [snapToGrid, setSnapToGrid] = useState(true)
  const [search, setSearch] = useState('')
  const [showPalette, setShowPalette] = useState(false)
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const topbarRef = useRef<HTMLDivElement | null>(null)
	const [templates, setTemplates] = useState<BoardTemplate[]>([])

	useEffect(() => onOpenQuickPalette(() => setShowPalette(true)), [])

	const refreshTemplates = useCallback(async () => {
		const all = await db.templates.toArray()
    all.sort((a, b) => b.createdAt - a.createdAt)
		setTemplates(all)
	}, [])

  const applyTemplateReplace = useCallback(
    async (tpl: BoardTemplate) => {
		try {
			const parsed = parseCustomMindMapTemplate(tpl.data)
        if(!parsed)throw new Error('Invalid template data')
        setNodes(parsed.nodes)
        setEdges(parsed.edges)
        setTitle(tpl.name)
		} catch (e) {
			console.error('Invalid template json', e)
		}
    },
    [setEdges, setNodes, setTitle]
  )

  const getChildren = useCallback(
    (rootId: string): Node[] => {
		const visited = new Set<string>([rootId])
		const queue: string[] = [rootId]
		const out: Node[] = []
		while (queue.length) {
			const cur = queue.shift()!
			for (const e of edges) {
				if (e.source === cur && !visited.has(e.target as string)) {
					visited.add(e.target as string)
					queue.push(e.target as string)
            const n = nodes.find(x => x.id === e.target)
					if (n) out.push(n)
				}
			}
		}
		return out
    },
    [edges, nodes]
  )

	const createTasksFromBranch = useCallback(async () => {
		if (!selectedNode) return
		const children = getChildren(selectedNode.id)
    const listTitle = (selectedNode.data as NodeData)?.label || 'New List'
		const sort = Date.now()
		const listId = `l_${Date.now()}`
		await db.lists.put({ id: listId, workspaceId, title: listTitle, sort, projectId:(await db.boards.get(boardId))?.projectId })
		let idx = 1
		for (const child of children) {
      const title = (child.data as NodeData)?.label || 'New Task'
      await db.tasks.put({
        id: `t_${Date.now()}_${idx++}`,
        listId,
        title,
        sort: idx,
        nodeId:child.id, nodeBoardId:boardId, areaId,
        status: 'not-started',
      })
		}
		// The Tasks page opens next and shows the new list, so no extra notice is needed.
		onOpenTools?.('kanban')
	}, [areaId, boardId, getChildren, onOpenTools, selectedNode, workspaceId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const [arranging, setArranging] = useState(false)
  const fitSoon = useCallback((animate = true) => {
    window.setTimeout(() => rfInstance.current?.fitView({ padding: 0.12, duration: animate && nodesRef.current.length <= BIG_MAP ? 450 : 0 }), 80)
  }, [nodesRef])

  // Adds a built-in template next to what is already on the map, or replaces the map with it.
  const insertTemplate = useCallback(
    (template: BuiltInTemplateId, replace = false) => {
      const built = buildTemplateGraph(template)
      if (!built) return
      if (replace) {
        setTitle(built.name)
        setNodes(built.nodes)
        setEdges(built.edges)
      } else {
        const existing = nodesRef.current
        let dx = 0
        let dy = 0
        if (existing.length) {
          const right = Math.max(...existing.map(n => n.position.x + nodeSize(n).w))
          const left = Math.min(...built.nodes.map(n => n.position.x))
          const midY = (Math.min(...existing.map(n => n.position.y)) + Math.max(...existing.map(n => n.position.y + nodeSize(n).h))) / 2
          dx = right + 320 - left
          dy = midY
        }
        const placed = built.nodes.map(n => ({ ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }))
        setNodes(cur => [...cur.map(n => (n.selected ? { ...n, selected: false } : n)), ...placed])
        setEdges(cur => cur.concat(built.edges))
      }
      fitSoon()
    },
    [fitSoon, nodesRef, setEdges, setNodes, setTitle]
  )

  // The second brain: this map rebuilt from everything in the workspace.
  const buildFromWorkspace = useCallback(async () => {
    const snapshot = await loadWorkspaceSnapshot(workspaceId, boardId)
    const built = buildWorkspaceMap(snapshot)
    setTitle(`${snapshot.name}: second brain`)
    setNodes(built.nodes)
    setEdges(built.edges)
    fitSoon(false)
  }, [boardId, fitSoon, setEdges, setNodes, setTitle, workspaceId])

  // "#/mind/<board>/template/<id>": apply the template once, after loading.
  const appliedTemplate = useRef<string | null>(null)
  useEffect(() => {
    // Once the address no longer names a template, the same one may be asked for again.
    if (!templateId) appliedTemplate.current = null
    if (!loaded || !templateId || appliedTemplate.current === templateId) return
    appliedTemplate.current = templateId
    void (async () => {
      const id = resolveMindMapTemplateId(templateId)
      if (templateId === WORKSPACE_MAP_TEMPLATE_ID) await buildFromWorkspace()
      else if (id) insertTemplate(id, true)
      else {
        const custom = await db.templates.get(templateId)
        if (custom) await applyTemplateReplace(custom)
      }
      onHashConsumed?.()
    })()
  }, [applyTemplateReplace, buildFromWorkspace, insertTemplate, loaded, onHashConsumed, templateId])

  // --- visibility helpers (focus/hoist and collapsed branches)
  const childrenMap = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const e of edges) {
      if (isCrossLink(e)) continue
      const src = String(e.source)
      if (!map.has(src)) map.set(src, [])
      map.get(src)!.push(String(e.target))
    }
    return map
  }, [edges])

  const getSubtreeIds = useCallback(
    (rootIds: string[]): Set<string> => {
      const out = new Set<string>()
      const stack = [...rootIds]
      while (stack.length) {
        const cur = stack.pop() as string
        if (out.has(cur)) continue
        out.add(cur)
        for (const k of childrenMap.get(cur) ?? []) stack.push(k)
      }
      return out
    },
    [childrenMap]
  )

  // Ids of collapsed nodes, as a string so the hidden set is only recomputed when it changes.
  const collapsedKey = useMemo(() => nodes.filter(n => (n.data as NodeData)?.collapsed).map(n => n.id).join('|'), [nodes])
  const collapsedHiddenIds = useMemo(() => {
    if (!collapsedKey) return new Set<string>()
    const collapsed = collapsedKey.split('|')
    const hidden = getSubtreeIds(collapsed.flatMap(id => childrenMap.get(id) ?? []))
    // A collapsed node stays visible unless one of its ancestors is collapsed too.
    return hidden
  }, [childrenMap, collapsedKey, getSubtreeIds])

  const focusVisibleIds = useMemo(() => {
    if (!focusRootId) return null
    return getSubtreeIds([focusRootId])
  }, [focusRootId, getSubtreeIds])

  const viewNodes = useMemo(() => {
    if (!collapsedHiddenIds.size && !focusVisibleIds) return nodes
    return nodes.filter(n => !collapsedHiddenIds.has(n.id) && (!focusVisibleIds || focusVisibleIds.has(n.id)))
  }, [collapsedHiddenIds, focusVisibleIds, nodes])

  const viewEdges = useMemo(() => {
    if (viewNodes === nodes) return edges
    const ids = new Set(viewNodes.map(n => n.id))
    return edges.filter(e => ids.has(String(e.source)) && ids.has(String(e.target)))
  }, [edges, nodes, viewNodes])

  // --- layouts
  // Arranges the map (or only the focused branch) and remembers the style on
  // the root, so Tidy repeats it. Reads the latest graph from refs: safe to
  // call right after a state update.
  const applyLayoutStyle = useCallback(
    (style: LayoutStyle) => {
      const all = nodesRef.current
      const all_edges = edgesRef.current
      if (!all.length) return
      const positions = layoutGraph(all, all_edges, style, focusRootId ? { rootId: focusRootId } : {})
      const forest = buildForest(all, all_edges)
      const roots = new Set(forest.roots.filter(id => (forest.children.get(id) ?? []).length > 0))
      if (all.length <= BIG_MAP) {
        setArranging(true)
        window.setTimeout(() => setArranging(false), 500)
      }
      setNodes(cur =>
        cur.map(n => {
          const position = positions.get(n.id)
          const isRoot = roots.has(n.id) && n.data?.layout !== style
          if (!position && !isRoot) return n
          return { ...n, position: position ?? n.position, data: isRoot ? { ...n.data, layout: style } : n.data }
        })
      )
      setEdges(cur => toBranchEdges(cur, flowFor(style), focusRootId ? positions : undefined))
      if (!focusRootId) fitSoon()
    },
    [edgesRef, fitSoon, focusRootId, nodesRef, setEdges, setNodes]
  )

  const arrangeLatest = useCallback(() => applyLayoutStyle(rememberedLayout(nodesRef.current, edgesRef.current)), [applyLayoutStyle, edgesRef, nodesRef])

  const colorBranches = useCallback(() => {
    const next = colorByBranch(nodesRef.current as Node<NodeData>[], edgesRef.current)
    setNodes(next.nodes)
    setEdges(next.edges)
  }, [edgesRef, nodesRef, setEdges, setNodes])

  // Collapses every branch at `depth` and below (null expands everything).
  const setCollapseDepth = useCallback(
    (depth: number | null) => {
      const forest = buildForest(nodesRef.current, edgesRef.current)
      setNodes(cur =>
        cur.map(n => {
          const hasKids = (forest.children.get(n.id) ?? []).length > 0
          const collapsed = depth !== null && hasKids && (forest.depth.get(n.id) ?? 0) >= depth
          return Boolean(n.data?.collapsed) === collapsed ? n : { ...n, data: { ...n.data, collapsed } }
        })
      )
    },
    [edgesRef, nodesRef, setNodes]
  )

  // Outline import: appended as new top-level branches, then laid out.
  const importOutline = useCallback(
    async (file: File) => {
      try {
        const parsed = parseOutlineFile(file.name, await file.text())
        if (!parsed.length) return
        const current = graphToOutline(nodesRef.current, edgesRef.current)
        const result = outlineToGraph([...current, ...parsed], { nodes: nodesRef.current, edges: edgesRef.current }, {
          makeNode: (id, text, position) => ({ id: id ?? `n${Date.now()}_${Math.round(Math.random() * 1000)}`, type: 'editable', position, data: { label: text } }),
          makeEdge: (source, target) => ({ id: `e-${source}-${target}`, source, target, type: 'mind' }),
        })
        setNodes(result.nodes)
        setEdges(result.edges)
        window.setTimeout(arrangeLatest, 50)
      } catch (error) {
        alert(error instanceof Error ? error.message : 'That outline could not be read.')
      }
    },
    [arrangeLatest, edgesRef, nodesRef, setEdges, setNodes]
  )

  return (
    <div ref={canvasRef} className={`relative ${arranging ? 'board-arranging' : ''} ${nodes.length > BIG_MAP ? 'board-big' : ''}`} style={{ width: '100%', height: '100%' }}>
      <BoardMenus
        {...{ topbarRef, showUI, title, setTitle, openMenu, setOpenMenu, menuPos, setMenuPos, search, setSearch, setShowSearch, showOutline, setShowOutline, nodes, edges, setNodes, setEdges, selectedNode, createNode, onAddNode, onAddChild, onAddSibling, onSelectAll, onDeleteSelected, onDeleteAll, applyLayoutStyle, tidy: arrangeLatest, colorBranches, setCollapseDepth, findInMap, insertTemplate, buildFromWorkspace, templates, refreshTemplates, applyTemplateReplace, saveAsTemplate, createTasksFromBranch, importOutline, onOpenTools }}
      />

      {/* Focus Mode Indicator */}
      {focusRootId && (
        <div className="focus-mode-indicator">
          <span>🎯 Focus Mode</span>
          <span style={{ opacity: 0.8, fontWeight: 400 }}>
            {nodes.find(n => n.id === focusRootId)?.data?.label as string || 'Selected Branch'}
          </span>
          <button onClick={() => setFocusRootId(null)} title="Exit Focus Mode">
            ✕
          </button>
        </div>
      )}
      


      <BoardLeftbar {...{ showUI, rfInstance, setShowMinimap, setShowUI, snapToGrid, setSnapToGrid, setShowPalette, nodes, setNodes }} />

      {showOutline && showUI && (
        <OutlinePanel
          nodes={nodes}
          edges={edges}
          title={title}
          onApply={(nextNodes, nextEdges) => {
            setNodes(nextNodes)
            setEdges(nextEdges)
          }}
          onRename={(id, text) => setNodes(cur => cur.map(n => (n.id === id ? { ...n, data: { ...(n.data as NodeData), label: text } } : n)))}
          onArrange={arrangeLatest}
          onFocusNode={id => {
            focusNodeById(id)
          }}
          onClose={() => setShowOutline(false)}
        />
      )}


      <BoardInspector
        {...{ showUI, boardId, workspaceId, areaId, title, nodes, setNodes, selectedNode, rfInstance, focusRootId, setFocusRootId, linkableTasks, linkableEvents, linkableNotes, linkableDocs, linkableGoals, linkableAreas, linkableBoards, updateSelectedData, findNodeByTitle, createAndLinkFromSelection, connectSelectionTo, createNode, onAddNode, onDeleteSelected }}
      />

      <ReactFlow
        nodes={viewNodes}
        edges={viewEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        defaultEdgeOptions={{ type: 'labeled', data: { label: '' } }}
        nodeTypes={flowNodeTypes}
        edgeTypes={flowEdgeTypes}
        onInit={inst => { rfInstance.current = inst }}
        snapToGrid={snapToGrid}
        snapGrid={[25, 25]}
        minZoom={0.02}
        maxZoom={2.5}
        onlyRenderVisibleElements={nodes.length > BIG_MAP}
        fitView
      >
        {showMinimap && <MiniMap pannable zoomable nodeColor={minimapColor} />}
        <Controls />
        <Background />
      </ReactFlow>

      {showUI && nodes.length >= 25 && (
        <div className="board-stats" data-testid="board-stats">
          {nodes.length.toLocaleString()} nodes · {edges.length.toLocaleString()} links
        </div>
      )}

      {/* Quick Create Palette */}
      <QuickPalette
        open={showPalette}
        onClose={() => setShowPalette(false)}
        actions={[
          // Nodes
          { key: 'topic', label: 'Topic Node', icon: '🔷', category: 'Nodes', hint: 'Basic mind map node', run: () => onAddNode() },
          { key: 'child', label: 'Add Child Node', icon: '↘️', category: 'Nodes', hint: 'Press Tab', run: () => onAddChild() },
          { key: 'sibling', label: 'Add Sibling Node', icon: '➡️', category: 'Nodes', hint: 'Press Enter', run: () => onAddSibling() },
          // Attachments
          {
            key: 'note',
            label: 'Sticky Note',
            icon: '📝',
            category: 'Attachments',
            hint: 'Add thoughts and ideas',
            run: () =>
              setNodes(cur =>
                cur
                  .map(n => ({ ...n, selected: false }))
                  .concat(
                    createNode({
                      type: 'note',
                      data: { text: 'Note', color: '#FEF08A', editing: true },
                      position: { x: 0, y: 0 },
                    })
                  )
              ),
          },
          {
            key: 'checklist',
            label: 'Checklist',
            icon: '✅',
            category: 'Attachments',
            hint: 'Track to-do items',
            run: () =>
              setNodes(cur =>
                cur
                  .map(n => ({ ...n, selected: false }))
                  .concat(
                    createNode({
                      type: 'checklist',
                      data: { items: [{ id: `${Date.now()}_1`, text: 'New item', done: false }] },
                      position: { x: 0, y: 0 },
                    })
                  )
              ),
          },
          {
            key: 'kanban',
            label: 'Kanban Board',
            icon: '📋',
            category: 'Attachments',
            hint: 'Visual task board',
            run: () =>
              setNodes(cur =>
                cur
                  .map(n => ({ ...n, selected: false }))
                  .concat(
                    createNode({ type: 'kanban', data: { columns: [] }, position: { x: 0, y: 0 } })
                  )
              ),
          },
          {
            key: 'timeline',
            label: 'Timeline',
            icon: '📅',
            category: 'Attachments',
            hint: 'Schedule and deadlines',
            run: () =>
              setNodes(cur =>
                cur
                  .map(n => ({ ...n, selected: false }))
                  .concat(
                    createNode({ type: 'timeline', data: { events: [] }, position: { x: 0, y: 0 } })
                  )
              ),
          },
          {
            key: 'matrix',
            label: 'Decision Matrix',
            icon: '🎯',
            category: 'Attachments',
            hint: 'Compare options',
            run: () =>
              setNodes(cur =>
                cur
                  .map(n => ({ ...n, selected: false }))
                  .concat(
                    createNode({
                      type: 'matrix',
                      data: {
                        matrixData: {
                          title: 'Decision Matrix',
                          rows: ['Option A', 'Option B', 'Option C'],
                          columns: ['Cost', 'Quality', 'Time', 'Risk'],
                          cells: [],
                        },
                      },
                      position: { x: 0, y: 0 },
                    })
                  )
              ),
          },
          {
            key: 'attach_note',
            label: 'Attach Note to Selected',
            icon: '📎',
            category: 'Attachments',
            hint: 'Link a note to current node',
            run: () =>
              attachNodeToSelection('note', { text: 'Note', color: '#FEF08A', editing: true }),
          },
          {
            key: 'attach_check',
            label: 'Attach Checklist to Selected',
            icon: '🔗',
            category: 'Attachments',
            hint: 'Link a checklist to current node',
            run: () =>
              attachNodeToSelection('checklist', {
                items: [{ id: `${Date.now()}_1`, text: 'New item', done: false }],
              }),
          },
          ...MIND_MAP_TEMPLATES.map(template => ({
            key: `tpl_${template.id}`,
            label: template.name,
            icon: template.icon,
            category: 'Templates',
            hint: template.description,
            run: () => insertTemplate(template.id),
          })),
          // Navigation
          {
            key: 'nav_tasks',
            label: 'Go to Tasks',
            icon: '✓',
            category: 'Navigation',
            hint: 'View all tasks',
            run: () => onOpenTools?.('kanban'),
          },
          {
            key: 'nav_tables',
            label: 'Go to Tables',
            icon: '📊',
            category: 'Navigation',
            hint: 'View all tables',
            run: () => onOpenTools?.('tables'),
          },
        ]}
      />

      {/* Global Search Dialog */}
      <SearchDialog
        workspaceId={workspaceId}
        isOpen={showSearch}
        onClose={() => setShowSearch(false)}
        onSelectResult={handleSearchResult}
      />

      {/* Welcome Screen */}
      {showWelcome && (
        <WelcomeScreen
          onSelectTemplate={(templateId) => {
            localStorage.setItem('atlas-welcome-shown', 'true')
            localStorage.removeItem('atlas-welcome-force')
            setShowWelcome(false)
            // Map welcome screen template IDs to our template system
            const templateMap: Record<string, string> = {
              'life-dashboard': 'life-dashboard',
              'weekly-planner': 'weekly-focus',
              'adhd-task-hub': 'brain-dump',
              'work-projects': 'project-management',
              'meeting-notes': 'meeting-notes',
              'school-hub': 'school-organized',
              'study-notes': 'knowledge-base',
              'youtube-content': 'youtube-content',
              'side-projects': 'side-project',
              'family-life': 'life-dashboard',
              'goals-vision': 'goal-planning',
              'blank': '',
            }
            const mappedTemplate = resolveMindMapTemplateId(templateMap[templateId] ?? templateId)
            if (mappedTemplate) setTimeout(() => insertTemplate(mappedTemplate, true), 100)
          }}
          onDismiss={() => {
            localStorage.setItem('atlas-welcome-shown', 'true')
            localStorage.removeItem('atlas-welcome-force')
            setShowWelcome(false)
          }}
        />
      )}
    </div>
  )
}

export default BoardCanvas
