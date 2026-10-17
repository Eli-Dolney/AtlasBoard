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
import { parseCustomMindMapTemplate, resolveMindMapTemplateId, type BuiltInTemplateId } from './mindmapTemplates'
import { useLiveQuery } from 'dexie-react-hooks'
import { openAtlasItem } from '../../lib/navigation'
import OutlinePanel from './OutlinePanel'
import { graphToOutline, outlineToGraph, parseOutlineFile } from '../../lib/outline'
import { hierarchicalLayout, radialLayout } from './boardLayouts'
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

const edgeTypes = { labeled: LabeledEdge }

export const BoardCanvas: React.FC<BoardCanvasProps> = ({ boardId, workspaceId, areaId = 'area-personal', onOpenTools }) => {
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

  const createAndLinkFromSelection = useCallback(
    (title: string) => {
      if (!selectedNode) return
      const newNode = createNode({
        position: { x: selectedNode.position.x + 200, y: selectedNode.position.y + 120 },
        data: { label: title, editing: false },
      })
      const newEdge: Edge = {
        id: `e_${Date.now()}`,
        source: selectedNode.id,
        target: newNode.id,
        type: 'smoothstep',
      }
      setNodes(cur => [...cur.map(n => ({ ...n, selected: n.id === newNode.id })), newNode])
      setEdges(cur => cur.concat(newEdge))
      rfInstance.current?.setCenter?.(newNode.position.x, newNode.position.y, {
        zoom: 1.1,
        duration: 500,
      })
    },
    [createNode, selectedNode, setEdges, setNodes]
  )

  const onAddChild = useCallback(() => {
    if (!selectedNode) return
    const offsetX = 200
    const offsetY = 120
    const newNode = createNode({
      position: {
        x: (selectedNode.position?.x ?? 0) + offsetX,
        y: (selectedNode.position?.y ?? 0) + offsetY,
      },
    })
    const newEdge: Edge = {
      id: `e${edges.length + 1}`,
      source: selectedNode.id,
      target: newNode.id,
      type: 'smoothstep',
    }
    setNodes(cur => [...cur.map(n => ({ ...n, selected: false })), newNode])
    setEdges(cur => cur.concat(newEdge))
  }, [createNode, edges.length, selectedNode, setEdges, setNodes])

  const findIncomingEdge = useCallback(() => {
    if (!selectedNode) return undefined
    return edges.find(e => e.target === selectedNode.id)
  }, [edges, selectedNode])

  const onAddSibling = useCallback(() => {
    if (!selectedNode) return
    const incoming = findIncomingEdge()
      const newNode: Node = createNode({
      position: { x: selectedNode.position.x + 220, y: selectedNode.position.y },
    })
    setNodes(cur => [...cur.map(n => ({ ...n, selected: false })), newNode])
    if (incoming) {
      const newEdge: Edge = {
        id: `e${edges.length + 1}`,
        source: incoming.source,
        target: newNode.id,
        type: 'smoothstep',
      }
      setEdges(cur => cur.concat(newEdge))
    }
  }, [createNode, edges.length, findIncomingEdge, selectedNode, setEdges, setNodes])

  const handleSearchResult = useCallback((result: SearchResult) => {
    if ((result.type === 'board' || result.type === 'node') && result.boardId) {
      localStorage.setItem('atlas-active-board', result.boardId)
      if (result.nodeId) localStorage.setItem('atlas-focus-mind-node', result.nodeId)
      window.dispatchEvent(new CustomEvent('atlas-focus-mind-node', {detail: {boardId:result.boardId, nodeId:result.nodeId}}))
      return
    }
    if (result.itemId && (result.type === 'task' || result.type === 'event' || result.type === 'note' || result.type === 'doc' || result.type === 'goal' || result.type === 'project' || result.type === 'idea' || result.type === 'journal')) {
      openAtlasItem(result.type, result.itemId)
      return
    }
    if (result.type === 'list') { if (result.listId) localStorage.setItem('atlas-active-list', result.listId); onOpenTools?.('kanban') }
    if (result.type === 'habit') window.location.hash = '/habits'
  }, [onOpenTools])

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
      const newEdge: Edge = {
        id: `e${edges.length + 1}`,
        source: selectedNode.id,
        target: newNode.id,
        type: 'smoothstep',
      }
      setNodes(cur => [...cur.map(n => ({ ...n, selected: false })), newNode])
      setEdges(cur => cur.concat(newEdge))
    },
    [createNode, edges.length, selectedNode, setEdges, setNodes]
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

      // Global search shortcut (Ctrl/Cmd + K)
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setShowSearch(true)
        return
      }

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
  const focusNodeById=useCallback((nodeId:string)=>{
    const target=nodesRef.current.find(node=>node.id===nodeId)
    if(!target)return false
    setNodes(current=>current.map(node=>({...node,selected:node.id===nodeId})))
    rfInstance.current?.setCenter(target.position.x+80,target.position.y+40,{zoom:1.2,duration:500})
    return true
  },[nodesRef, setNodes])
  useEffect(()=>{
    if(!loaded)return
    const pending=localStorage.getItem('atlas-focus-mind-node')
    if(pending&&focusNodeById(pending))localStorage.removeItem('atlas-focus-mind-node')
    const onFocus=(event:Event)=>{const detail=(event as CustomEvent<{boardId?:string;nodeId?:string}>).detail;if((!detail.boardId||detail.boardId===boardId)&&detail.nodeId)focusNodeById(detail.nodeId)}
    window.addEventListener('atlas-focus-mind-node',onFocus)
    return()=>window.removeEventListener('atlas-focus-mind-node',onFocus)
  },[boardId,focusNodeById,loaded])
  const [showMinimap, setShowMinimap] = useState(true)
  const [showUI, setShowUI] = useState(true)
  const [snapToGrid, setSnapToGrid] = useState(true)
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('theme') === 'dark'
    } catch {
      return false
    }
  })
  const [search, setSearch] = useState('')
  const [showPalette, setShowPalette] = useState(false)
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const topbarRef = useRef<HTMLDivElement | null>(null)
	const [templates, setTemplates] = useState<BoardTemplate[]>([])

	useEffect(() => onOpenQuickPalette(() => setShowPalette(true)), [])

  useEffect(() => {
    const root = document.documentElement
    if (dark) root.classList.add('dark')
    else root.classList.remove('dark')
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch { /* localStorage may be unavailable */ }
  }, [dark])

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
		onOpenTools?.('kanban')
		alert(`Created ${children.length} tasks in list "${listTitle}"`)
	}, [areaId, boardId, getChildren, onOpenTools, selectedNode, workspaceId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const insertTemplate = useCallback(
    (template: BuiltInTemplateId, replace = false) => {
      const templates = {
        'school-organized': {
          name: 'Academic Hub',
          structure: {
            root: 'Academic Success',
            sections: [
              {
                title: '📚 Courses',
                children: ['Current Semester', 'Prerequisites', 'Electives', 'Study Materials'],
              },
              {
                title: '📝 Assignments',
                children: ['Weekly Tasks', 'Term Papers', 'Group Projects', 'Lab Reports'],
              },
              {
                title: '📅 Schedule',
                children: ['Class Timetable', 'Study Blocks', 'Office Hours', 'Deadlines'],
              },
              {
                title: '🎯 Goals',
                children: ['Grade Targets', 'Skill Development', 'Extracurriculars', 'Career Prep'],
              },
              {
                title: '📖 Resources',
                children: ['Textbooks', 'Online Libraries', 'Study Groups', 'Tutoring'],
              },
            ],
          },
        },
        'business-structured': {
          name: 'Business Framework',
          structure: {
            root: 'Business Strategy',
            sections: [
              {
                title: '🎯 Vision & Mission',
                children: ['Core Values', 'Strategic Goals', 'Brand Identity', 'Market Position'],
              },
              {
                title: '📊 Operations',
                children: ['Process Mapping', 'Quality Control', 'Supply Chain', 'Risk Management'],
              },
              {
                title: '💰 Finance',
                children: [
                  'Budget Planning',
                  'Revenue Streams',
                  'Cost Analysis',
                  'Investment Strategy',
                ],
              },
              {
                title: '👥 Team',
                children: [
                  'Organizational Chart',
                  'Skill Gaps',
                  'Training Programs',
                  'Culture Building',
                ],
              },
              {
                title: '📈 Growth',
                children: [
                  'Market Expansion',
                  'Product Development',
                  'Partnerships',
                  'Competitive Analysis',
                ],
              },
            ],
          },
        },
        'project-management': {
          name: 'Project Hub',
          structure: {
            root: 'Project Management',
            sections: [
              {
                title: '📋 Planning',
                children: ['Scope Definition', 'Requirements', 'Timeline', 'Milestones'],
              },
              {
                title: '👥 Team',
                children: [
                  'Roles & Responsibilities',
                  'Communication Plan',
                  'Stakeholder Map',
                  'Resource Allocation',
                ],
              },
              {
                title: '⚡ Execution',
                children: [
                  'Task Breakdown',
                  'Dependencies',
                  'Progress Tracking',
                  'Quality Assurance',
                ],
              },
              {
                title: '📊 Monitoring',
                children: [
                  'Status Reports',
                  'Risk Register',
                  'Budget Tracking',
                  'Performance Metrics',
                ],
              },
              {
                title: '🔄 Review',
                children: ['Lessons Learned', 'Retrospectives', 'Success Metrics', 'Next Steps'],
              },
            ],
          },
        },
        'knowledge-base': {
          name: 'Knowledge Hub',
          structure: {
            root: 'Knowledge Management',
            sections: [
              {
                title: '📚 Learning',
                children: ['Topics of Interest', 'Books to Read', 'Courses', 'Skill Development'],
              },
              {
                title: '💡 Ideas',
                children: [
                  'Brainstorming',
                  'Innovation Pipeline',
                  'Problem Solving',
                  'Creative Projects',
                ],
              },
              {
                title: '🔗 Connections',
                children: ['Related Concepts', 'Cross-references', 'Applications', 'Implications'],
              },
              {
                title: '📝 Notes',
                children: [
                  'Meeting Notes',
                  'Research Findings',
                  'Personal Insights',
                  'Quick References',
                ],
              },
              {
                title: '🌟 Insights',
                children: ['Key Takeaways', 'Best Practices', 'Lessons Learned', 'Action Items'],
              },
            ],
          },
        },
        'personal-productivity': {
          name: 'Life Organization',
          structure: {
            root: 'Personal Productivity',
            sections: [
              {
                title: '🎯 Goals',
                children: [
                  'Short-term Goals',
                  'Long-term Vision',
                  'Quarterly Objectives',
                  'Personal Mission',
                ],
              },
              {
                title: '📅 Time Management',
                children: ['Daily Routines', 'Weekly Planning', 'Time Blocking', 'Priority Matrix'],
              },
              {
                title: '🏠 Life Areas',
                children: ['Health & Fitness', 'Relationships', 'Career', 'Personal Growth'],
              },
              {
                title: '💼 Work-Life',
                children: [
                  'Professional Development',
                  'Work Projects',
                  'Skill Building',
                  'Network Building',
                ],
              },
              {
                title: '🎨 Hobbies',
                children: [
                  'Creative Projects',
                  'Learning Activities',
                  'Travel Plans',
                  'Personal Interests',
                ],
              },
            ],
          },
        },
        'decision-tree': {
          name: 'Decision Framework',
          structure: {
            root: 'Decision Making',
            sections: [
              {
                title: '🔍 Analysis',
                children: [
                  'Problem Statement',
                  'Gather Information',
                  'Identify Options',
                  'Evaluate Criteria',
                ],
              },
              {
                title: '⚖️ Evaluation',
                children: [
                  'Pros & Cons',
                  'Risk Assessment',
                  'Impact Analysis',
                  'Stakeholder Views',
                ],
              },
              {
                title: '✅ Decision',
                children: [
                  'Recommended Choice',
                  'Rationale',
                  'Implementation Plan',
                  'Contingency Plans',
                ],
              },
              {
                title: '📊 Monitoring',
                children: [
                  'Success Metrics',
                  'Progress Tracking',
                  'Review Points',
                  'Adjustment Triggers',
                ],
              },
            ],
          },
        },
        timeline: {
          name: 'Timeline Planning',
          structure: {
            root: 'Timeline Management',
            sections: [
              {
                title: '🎯 Goals',
                children: [
                  'Vision Statement',
                  'Long-term Objectives',
                  'Success Criteria',
                  'Milestone Definition',
                ],
              },
              {
                title: '📅 Phases',
                children: [
                  'Planning Phase',
                  'Execution Phase',
                  'Monitoring Phase',
                  'Completion Phase',
                ],
              },
              {
                title: '⏰ Milestones',
                children: [
                  'Key Deliverables',
                  'Review Points',
                  'Decision Gates',
                  'Celebration Points',
                ],
              },
              {
                title: '📈 Progress',
                children: [
                  'Weekly Check-ins',
                  'Monthly Reviews',
                  'Quarterly Assessments',
                  'Annual Planning',
                ],
              },
            ],
          },
        },
        'swot-analysis': {
          name: 'SWOT Analysis',
          structure: {
            root: 'Strategic Analysis',
            sections: [
              {
                title: '💪 Strengths',
                children: [
                  'Core Competencies',
                  'Unique Advantages',
                  'Internal Resources',
                  'Market Position',
                ],
              },
              {
                title: '🔍 Weaknesses',
                children: [
                  'Areas for Improvement',
                  'Resource Gaps',
                  'Process Issues',
                  'Competitive Disadvantages',
                ],
              },
              {
                title: '🚀 Opportunities',
                children: [
                  'Market Trends',
                  'Partnership Potential',
                  'Technology Advances',
                  'Expansion Possibilities',
                ],
              },
              {
                title: '⚠️ Threats',
                children: [
                  'Competitive Risks',
                  'Market Changes',
                  'Regulatory Issues',
                  'Economic Factors',
                ],
              },
            ],
          },
        },
        'mind-map-starter': {
          name: 'Mind Map Starter',
          structure: {
            root: 'Central Topic',
            sections: [
              {
                title: '🌟 Key Concepts',
                children: ['Main Ideas', 'Core Principles', 'Important Facts', 'Key Questions'],
              },
              {
                title: '🔗 Connections',
                children: [
                  'Related Topics',
                  'Associated Ideas',
                  'Cross-references',
                  'Applications',
                ],
              },
              {
                title: '📝 Details',
                children: ['Supporting Information', 'Examples', 'Evidence', 'Explanations'],
              },
              {
                title: '🤔 Reflections',
                children: [
                  'Personal Thoughts',
                  'Questions to Explore',
                  'Areas for Research',
                  'Action Items',
                ],
              },
            ],
          },
        },
        'goal-planning': {
          name: 'Goal Achievement',
          structure: {
            root: 'Goal Setting',
            sections: [
              {
                title: '🎯 Vision',
                children: [
                  'Long-term Goals',
                  'Life Vision',
                  'Ultimate Objectives',
                  'Dream Outcomes',
                ],
              },
              {
                title: '📋 Strategy',
                children: [
                  'Action Plans',
                  'Resource Requirements',
                  'Timeline Planning',
                  'Milestone Setting',
                ],
              },
              {
                title: '💪 Motivation',
                children: [
                  'Why Important',
                  'Personal Drivers',
                  'Inspiration Sources',
                  'Accountability Partners',
                ],
              },
              {
                title: '📊 Tracking',
                children: [
                  'Progress Metrics',
                  'Check-in Schedule',
                  'Adjustment Points',
                  'Success Indicators',
                ],
              },
            ],
          },
        },
        // ADHD-Friendly Life Organization Templates
        'life-dashboard': {
          name: 'Life Dashboard',
          structure: {
            root: '🏠 My Life',
            sections: [
              {
                title: '💼 Work',
                children: ['Current Projects', 'Meetings', 'Deadlines', 'People'],
              },
              {
                title: '📚 School',
                children: ['Classes', 'Homework', 'Exams', 'Study Notes'],
              },
              {
                title: '👨‍👩‍👧 Family',
                children: ['Kids Activities', 'Family Events', 'Home Tasks', 'Quality Time'],
              },
              {
                title: '🎬 YouTube',
                children: ['Video Ideas', 'In Production', 'Upload Schedule', 'Analytics'],
              },
              {
                title: '🌟 Personal',
                children: ['Health', 'Hobbies', 'Learning', 'Relaxation'],
              },
              {
                title: '💡 Ideas',
                children: ['Brain Dump', 'Someday/Maybe', 'To Research', 'Inspiration'],
              },
            ],
          },
        },
        'brain-dump': {
          name: 'Brain Dump',
          structure: {
            root: '🧠 Brain Dump',
            sections: [
              {
                title: '🔴 Urgent',
                children: ['Do Today', 'Overdue', 'Blocking Others', 'Stressing Me'],
              },
              {
                title: '🟡 This Week',
                children: ['Must Do', 'Should Do', 'Want to Do', 'Waiting For'],
              },
              {
                title: '🟢 Later',
                children: ['Next Week', 'This Month', 'Someday', 'Maybe Never'],
              },
              {
                title: '💭 Random Thoughts',
                children: ['Ideas', 'Worries', 'Questions', 'Notes to Self'],
              },
            ],
          },
        },
        'weekly-focus': {
          name: 'Weekly Focus',
          structure: {
            root: '📆 This Week',
            sections: [
              {
                title: '🎯 Top 3 Priorities',
                children: ['Priority 1', 'Priority 2', 'Priority 3'],
              },
              {
                title: '📅 Monday-Wednesday',
                children: ['Morning Focus', 'Afternoon Tasks', 'Evening Wind-down'],
              },
              {
                title: '📅 Thursday-Friday',
                children: ['Morning Focus', 'Afternoon Tasks', 'Wrap Up Week'],
              },
              {
                title: '🏖️ Weekend',
                children: ['Family Time', 'Personal Projects', 'Rest & Recharge'],
              },
            ],
          },
        },
        'youtube-content': {
          name: 'YouTube Content',
          structure: {
            root: '🎬 YouTube',
            sections: [
              {
                title: '💡 Ideas Backlog',
                children: ['Video Ideas', 'Trending Topics', 'Audience Requests', 'Collaborations'],
              },
              {
                title: '🎥 In Production',
                children: ['Scripting', 'Filming', 'Editing', 'Thumbnails'],
              },
              {
                title: '📤 Ready to Upload',
                children: ['Final Review', 'SEO & Tags', 'Schedule', 'Promotion'],
              },
              {
                title: '📊 Published',
                children: ['This Week', 'This Month', 'Top Performers', 'Needs Improvement'],
              },
              {
                title: '📈 Growth',
                children: ['Analytics Review', 'Subscriber Goals', 'Revenue', 'Community'],
              },
            ],
          },
        },
      }

      const templateData = templates[template]
      if (!templateData) return
      if(replace)setTitle(templateData.name)

      const { root, sections } = templateData.structure
      const created: Node[] = []
      const createdEdges: Edge[] = []

      // Create root node with better styling
      const rootNode = createNode({
        position: { x: 0, y: 0 },
        data: {
          label: root,
          editing: false,
          fontSize: 20,
          color: '#f0f9ff',
          shape: 'rounded',
        },
        selected: false,
      })
      created.push(rootNode)

      // Layout sections in a grid with better spacing
      const sectionsPerRow = 3
      const sectionSpacing = 600 // Increased from 350
      const childSpacing = 150 // Increased from 100
      const childOffsetX = 400 // Increased from 300

      sections.forEach((section, sectionIndex) => {
        const row = Math.floor(sectionIndex / sectionsPerRow)
        const col = sectionIndex % sectionsPerRow

        const sectionX = (col - 1) * sectionSpacing
        const sectionY = (row - 0.5) * sectionSpacing

        const sectionNode = createNode({
          position: { x: sectionX, y: sectionY },
          data: {
            label: section.title,
            editing: false,
            fontSize: 16,
            color: '#fef3c7',
            shape: 'rounded',
          },
          selected: false,
        })
        created.push(sectionNode)
        createdEdges.push({
          id: `edge_${Date.now()}_${sectionIndex}`,
          source: rootNode.id,
          target: sectionNode.id,
          type: 'smoothstep',
        })

        // Add children in a column with better spacing
        const childrenCount = section.children.length
        const totalChildHeight = (childrenCount - 1) * childSpacing
        const startY = sectionY - totalChildHeight / 2

        section.children.forEach((child, childIndex) => {
          const childNode = createNode({
            position: {
              x: sectionX + childOffsetX,
              y: startY + childIndex * childSpacing,
            },
            data: {
              label: child,
              editing: false,
              fontSize: 14,
              color: '#e5e7eb',
              shape: 'ellipse',
            },
            selected: false,
          })
          created.push(childNode)
          createdEdges.push({
            id: `edge_${Date.now()}_${sectionIndex}_${childIndex}`,
            source: sectionNode.id,
            target: childNode.id,
            type: 'smoothstep',
          })
        })
      })

      setNodes(cur => replace ? created : [...cur.map(n => ({ ...n, selected: false } as Node)), ...created])
      setEdges(cur => replace ? createdEdges : cur.concat(createdEdges))

      // Auto-arrange after creation with better spacing
      setTimeout(() => {
        const allNodes = replace ? created : [...nodes, ...created]
        const allEdges = replace ? createdEdges : [...edges, ...createdEdges]
        const incoming = new Set(allEdges.map(e => String(e.target)))
        const rootForLayout = allNodes.find(n => !incoming.has(n.id)) ?? allNodes[0]
        if (rootForLayout) {
          const laidOut = hierarchicalLayout(rootForLayout.id, allNodes, allEdges)
          setNodes(cur =>
            cur.map(n => {
              const next = laidOut.find(x => x.id === n.id)
              return next ? { ...n, position: next.position } : n
            })
          )
        }
      }, 150) // Slightly longer delay for smoother animation
    },
    [createNode, edges, nodes, setEdges, setNodes, setTitle]
  )

  useEffect(() => {
    const handleInsertTemplate = async (event: Event) => {
      const requested=(event as CustomEvent<string>).detail
      if(!loaded){localStorage.setItem('atlas-pending-template',requested);return}
      localStorage.removeItem('atlas-pending-template')
      const id = resolveMindMapTemplateId(requested)
      if (id) insertTemplate(id, true)
      else { const custom=await db.templates.get(requested);if(custom)await applyTemplateReplace(custom) }
    }
    window.addEventListener('insert-template', handleInsertTemplate)
    const pending=localStorage.getItem('atlas-pending-template')
    if(loaded&&pending)void handleInsertTemplate(new CustomEvent('insert-template',{detail:pending}))
    return () => window.removeEventListener('insert-template', handleInsertTemplate)
  }, [applyTemplateReplace, insertTemplate,loaded])

  // --- visibility helpers (focus/hoist and collapsed branches)
  const buildChildrenMap = useCallback(() => {
    const map = new Map<string, string[]>()
    for (const e of edges) {
      const src = String(e.source)
      const tgt = String(e.target)
      if (!map.has(src)) map.set(src, [])
      map.get(src)!.push(tgt)
    }
    return map
  }, [edges])

  const getSubtreeIds = useCallback(
    (rootId: string): Set<string> => {
      const map = buildChildrenMap()
      const out = new Set<string>()
      const q = [rootId]
      while (q.length) {
        const cur = q.shift() as string
        if (out.has(cur)) continue
        out.add(cur)
        const kids = map.get(cur) ?? []
        for (const k of kids) q.push(k)
      }
      return out
    },
    [buildChildrenMap]
  )

  const collapsedHiddenIds = useMemo(() => {
    const hidden = new Set<string>()
    for (const n of nodes) {
      if ((n.data as NodeData)?.collapsed) {
        const sub = getSubtreeIds(n.id)
        sub.delete(n.id)
        sub.forEach(id => hidden.add(id))
      }
    }
    return hidden
  }, [getSubtreeIds, nodes])

  const focusVisibleIds = useMemo(() => {
    if (!focusRootId) return null
    return getSubtreeIds(focusRootId)
  }, [focusRootId, getSubtreeIds])

  const viewNodes = useMemo(() => {
    const isVisible = (id: string) => {
      if (collapsedHiddenIds.has(id)) return false
      if (focusVisibleIds) return focusVisibleIds.has(id)
      return true
    }
    return nodes.filter(n => isVisible(n.id))
  }, [collapsedHiddenIds, focusVisibleIds, nodes])

  const viewNodeIds = useMemo(() => new Set(viewNodes.map(n => n.id)), [viewNodes])

  const viewEdges = useMemo(() => {
    return edges.filter(e => viewNodeIds.has(String(e.source)) && viewNodeIds.has(String(e.target)))
  }, [edges, viewNodeIds])

  // --- layouts
  const applyRadialLayout = useCallback(() => {
    const incoming = new Set(edges.map(e => String(e.target)))
    const root = nodes.find(n => !incoming.has(n.id)) ?? nodes[0]
    if (!root) return
    const laidOut = radialLayout(root.id, nodes, edges)
    setNodes(cur =>
      cur.map(n => {
        const next = laidOut.find(x => x.id === n.id)
        return next ? { ...n, position: next.position } : n
      })
    )
  }, [edges, nodes, setNodes])

  const applyHierarchicalLayout = useCallback(() => {
    let rootId = focusRootId ?? ''
    if (!rootId) {
      const incoming = new Set(edges.map(e => String(e.target)))
      rootId = nodes.find(n => !incoming.has(n.id))?.id ?? nodes[0]?.id ?? ''
    }
    if (!rootId) return
    const laidOut = hierarchicalLayout(rootId, nodes, edges)
    setNodes(cur =>
      cur.map(n => {
        const next = laidOut.find(x => x.id === n.id)
        return next ? { ...n, position: next.position } : n
      })
    )
  }, [edges, focusRootId, nodes, setNodes])

  // Stable arrange that reads the latest graph from refs, safe right after a state update.
  const arrangeLatest = useCallback(() => {
    const n = nodesRef.current
    const e = edgesRef.current
    const incoming = new Set(e.map(x => String(x.target)))
    const rootId = n.find(x => !incoming.has(x.id))?.id ?? n[0]?.id
    if (!rootId) return
    const laidOut = hierarchicalLayout(rootId, n, e)
    setNodes(cur =>
      cur.map(x => {
        const next = laidOut.find(y => y.id === x.id)
        return next ? { ...x, position: next.position } : x
      })
    )
  }, [edgesRef, nodesRef, setNodes])

  // Outline import: appended as new top-level branches, then laid out.
  const importOutline = useCallback(
    async (file: File) => {
      try {
        const parsed = parseOutlineFile(file.name, await file.text())
        if (!parsed.length) return
        const current = graphToOutline(nodesRef.current, edgesRef.current)
        const result = outlineToGraph([...current, ...parsed], { nodes: nodesRef.current, edges: edgesRef.current }, {
          makeNode: (id, text, position) => ({ id: id ?? `n${Date.now()}_${Math.round(Math.random() * 1000)}`, type: 'editable', position, data: { label: text } }),
          makeEdge: (source, target) => ({ id: `e-${source}-${target}`, source, target, type: 'smoothstep' }),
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="relative" style={{ width: '100%', height: '100%' }}>
      <BoardMenus
        {...{ topbarRef, showUI, title, setTitle, openMenu, setOpenMenu, menuPos, setMenuPos, search, setSearch, setShowSearch, showOutline, setShowOutline, nodes, edges, setNodes, setEdges, rfInstance, selectedNode, createNode, onAddNode, onAddChild, onAddSibling, onSelectAll, onDeleteSelected, onDeleteAll, applyRadialLayout, applyHierarchicalLayout, insertTemplate, templates, refreshTemplates, applyTemplateReplace, saveAsTemplate, createTasksFromBranch, importOutline, onOpenTools }}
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
      


      <BoardLeftbar {...{ showUI, rfInstance, setShowMinimap, setDark, setShowUI, snapToGrid, setSnapToGrid, setShowPalette, nodes, setNodes }} />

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
            const node = nodesRef.current.find(n => n.id === id)
            if (!node) return
            setNodes(cur => cur.map(n => ({ ...n, selected: n.id === id })))
            rfInstance.current?.setCenter?.(node.position.x, node.position.y, { zoom: 1.1, duration: 400 })
          }}
          onClose={() => setShowOutline(false)}
        />
      )}


      <BoardInspector
        {...{ showUI, boardId, workspaceId, areaId, title, nodes, setNodes, selectedNode, rfInstance, focusRootId, setFocusRootId, linkableTasks, linkableEvents, linkableNotes, linkableDocs, linkableGoals, linkableAreas, updateSelectedData, findNodeByTitle, createAndLinkFromSelection, createNode, onAddNode, onDeleteSelected }}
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
        fitView
      >
        {showMinimap && <MiniMap />}
        <Controls />
        <Background />
      </ReactFlow>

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
          // Templates - Life & ADHD Friendly
          {
            key: 'tpl_life_dashboard',
            label: 'Life Dashboard',
            icon: '🏠',
            category: 'Templates',
            hint: 'Central hub for all life areas',
            run: () => insertTemplate('life-dashboard'),
          },
          {
            key: 'tpl_brain_dump',
            label: 'Brain Dump',
            icon: '🧠',
            category: 'Templates',
            hint: 'Get everything out of your head',
            run: () => insertTemplate('brain-dump'),
          },
          {
            key: 'tpl_weekly_focus',
            label: 'Weekly Focus',
            icon: '📆',
            category: 'Templates',
            hint: 'Plan your week simply',
            run: () => insertTemplate('weekly-focus'),
          },
          {
            key: 'tpl_productivity',
            label: 'Life Organization',
            icon: '⚡',
            category: 'Templates',
            hint: 'Personal productivity system',
            run: () => insertTemplate('personal-productivity'),
          },
          // Templates - Work & School
          {
            key: 'tpl_academic',
            label: 'School & Homework',
            icon: '📚',
            category: 'Templates',
            hint: 'Track classes and assignments',
            run: () => insertTemplate('school-organized'),
          },
          {
            key: 'tpl_project',
            label: 'Project Hub',
            icon: '💼',
            category: 'Templates',
            hint: 'Manage project tasks',
            run: () => insertTemplate('project-management'),
          },
          {
            key: 'tpl_youtube',
            label: 'YouTube Content',
            icon: '🎬',
            category: 'Templates',
            hint: 'Plan videos and content',
            run: () => insertTemplate('youtube-content'),
          },
          // Templates - Decision & Planning
          {
            key: 'tpl_goals',
            label: 'Goals & Vision',
            icon: '🎯',
            category: 'Templates',
            hint: 'Long-term goal planning',
            run: () => insertTemplate('goal-planning'),
          },
          {
            key: 'tpl_decision',
            label: 'Decision Framework',
            icon: '🌳',
            category: 'Templates',
            hint: 'Make better decisions',
            run: () => insertTemplate('decision-tree'),
          },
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
              'meeting-notes': 'knowledge-base',
              'school-hub': 'school-organized',
              'study-notes': 'knowledge-base',
              'youtube-content': 'youtube-content',
              'side-projects': 'project-management',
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
