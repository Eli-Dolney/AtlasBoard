import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react'
import type { Edge, Node, ReactFlowInstance } from '@reactflow/core'
import * as htmlToImage from 'html-to-image'
import { db, type BoardTemplate } from '../../lib/db'
import { graphToOutline, serializeMarkdown, serializeOpml } from '../../lib/outline'
import { downloadText, safeFilename } from '../../lib/markdown'
import { tidyLayout } from './boardLayouts'
import type { BuiltInTemplateId } from './mindmapTemplates'
import type { BoardCanvasProps, CanvasNode, NodeData } from './boardTypes'

export type MenuId = 'insert' | 'templates' | 'file' | 'edit' | 'layout' | 'help'

type Props = {
  topbarRef: RefObject<HTMLDivElement | null>
  showUI: boolean
  title: string
  setTitle: (title: string) => void
  openMenu: MenuId | null
  setOpenMenu: Dispatch<SetStateAction<MenuId | null>>
  menuPos: { x: number; y: number } | null
  setMenuPos: Dispatch<SetStateAction<{ x: number; y: number } | null>>
  search: string
  setSearch: Dispatch<SetStateAction<string>>
  setShowSearch: Dispatch<SetStateAction<boolean>>
  showOutline: boolean
  setShowOutline: Dispatch<SetStateAction<boolean>>
  nodes: Node<NodeData>[]
  edges: Edge[]
  setNodes: Dispatch<SetStateAction<Node<NodeData>[]>>
  setEdges: Dispatch<SetStateAction<Edge[]>>
  rfInstance: MutableRefObject<ReactFlowInstance | null>
  selectedNode: Node<NodeData> | undefined
  createNode: (partial: Partial<Node<NodeData>> & { position: { x: number; y: number } }) => CanvasNode
  onAddNode: () => void
  onAddChild: () => void
  onAddSibling: () => void
  onSelectAll: () => void
  onDeleteSelected: () => void
  onDeleteAll: () => void
  applyRadialLayout: () => void
  applyHierarchicalLayout: () => void
  insertTemplate: (template: BuiltInTemplateId, replace?: boolean) => void
  templates: BoardTemplate[]
  refreshTemplates: () => Promise<void>
  applyTemplateReplace: (template: BoardTemplate) => Promise<void>
  saveAsTemplate: () => Promise<void>
  createTasksFromBranch: () => Promise<void>
  importOutline: (file: File) => Promise<void>
  onOpenTools?: BoardCanvasProps['onOpenTools']
}

// Top bar: board title, the Insert / Templates / File / Edit / Layout / Help
// menus, search, and the Outline and Tidy buttons.
export default function BoardMenus({
  topbarRef,
  showUI,
  title,
  setTitle,
  openMenu,
  setOpenMenu,
  menuPos,
  setMenuPos,
  search,
  setSearch,
  setShowSearch,
  showOutline,
  setShowOutline,
  nodes,
  edges,
  setNodes,
  setEdges,
  rfInstance,
  selectedNode,
  createNode,
  onAddNode,
  onAddChild,
  onAddSibling,
  onSelectAll,
  onDeleteSelected,
  onDeleteAll,
  applyRadialLayout,
  applyHierarchicalLayout,
  insertTemplate,
  templates,
  refreshTemplates,
  applyTemplateReplace,
  saveAsTemplate,
  createTasksFromBranch,
  importOutline,
  onOpenTools,
}: Props) {
  return (
      <div ref={topbarRef} className={`topbar ${showUI ? '' : 'hidden'}`}>
        <div className="brand">
          <span>Atlas</span>
        </div>
        <div className="flex-1 px-4" style={{minWidth:180}}>
          <input aria-label="Board title" className="title-input" value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div className="toolbar-group">
          {/* Dropdown: Insert */}
          <div className="relative">
            <button
              className="toolbar-btn"
              onClick={e => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                setMenuPos({ x: r.left, y: r.bottom + 8 })
                setOpenMenu(openMenu === 'insert' ? null : 'insert')
              }}
            >
              Insert ▾
            </button>
          </div>

          {/* Dropdown: Templates */}
          <div className="relative">
            <button
              className="toolbar-btn"
              onClick={e => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                setMenuPos({ x: r.left, y: r.bottom + 8 })
                setOpenMenu(openMenu === 'templates' ? null : 'templates')
                void refreshTemplates()
              }}
            >
              Templates ▾
            </button>
          </div>

          {/* Dropdown: File */}
          <div className="relative">
            <button
              className="toolbar-btn"
              onClick={e => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                setMenuPos({ x: r.left, y: r.bottom + 8 })
                setOpenMenu(openMenu === 'file' ? null : 'file')
              }}
            >
              File ▾
            </button>
          </div>

          {/* Dropdown: Edit */}
          <div className="relative">
            <button
              className="toolbar-btn"
              onClick={e => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                setMenuPos({ x: r.left, y: r.bottom + 8 })
                setOpenMenu(openMenu === 'edit' ? null : 'edit')
              }}
            >
              Edit ▾
            </button>
          </div>

          {/* Dropdown: Layout */}
          <div className="relative">
            <button
              className="toolbar-btn"
              onClick={e => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                setMenuPos({ x: r.left, y: r.bottom + 8 })
                setOpenMenu(openMenu === 'layout' ? null : 'layout')
              }}
            >
              Layout ▾
            </button>
          </div>

          {/* Search */}
          <div className="hidden items-center gap-2 md:flex">
            <span className="toolbar-sep" />
            <button
              className="toolbar-btn"
              onClick={() => setShowSearch(true)}
              title="Search (Ctrl/Cmd + K)"
            >
              🔍 Search
            </button>
            <input
              className="rounded-md border px-2 py-1 text-sm"
              placeholder="Search nodes..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  const query = search.trim().toLowerCase()
                  if (!query) return
                  const index = nodes.findIndex(
                    n =>
                      typeof (n.data as NodeData)?.label === 'string' &&
                      ((n.data as NodeData).label as string).toLowerCase().includes(query)
                  )
                  if (index === -1) return
                  const node = nodes[index]
                  setNodes(cur => cur.map(n => ({ ...n, selected: n.id === node.id })))
                  rfInstance.current?.setCenter?.(node.position.x, node.position.y, {
                    zoom: 1.2,
                    duration: 500,
                  })
                }
              }}
            />
          </div>

          {/* Tasks/Tables */}
          <div className="ml-auto hidden items-center gap-2 md:flex">
            <button className="toolbar-btn" onClick={() => onOpenTools?.('kanban')}>
              Tasks
            </button>
            <button className="toolbar-btn" onClick={() => onOpenTools?.('tables')}>
              Tables
            </button>
          </div>

          {/* Dropdown: Help (mobile also contains search and links) */}
          <div className="relative ml-auto md:ml-0">
            <button
              className="toolbar-btn"
              onClick={e => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                setMenuPos({ x: r.left, y: r.bottom + 8 })
                setOpenMenu(openMenu === 'help' ? null : 'help')
              }}
            >
              Help ▾
            </button>
          </div>
          <button
            className={`toolbar-btn ${showOutline ? 'is-active' : ''}`}
            aria-pressed={showOutline}
            title="Edit this map as an indented list"
            onClick={() => setShowOutline(v => !v)}
          >
            Outline
          </button>
          <button className="toolbar-btn" onClick={() => tidyLayout(nodes, edges, setNodes)}>
            Tidy
          </button>
        </div>

        {/* Floating Menu Portal */}
        {openMenu && menuPos && (
          <div
            className="board-menu fixed z-[999] min-w-[14rem] rounded-md border border-neutral-200 bg-white p-2 shadow-2xl dark:border-neutral-700 dark:bg-neutral-800"
            style={{ left: menuPos.x, top: menuPos.y }}
          >
            {openMenu === 'insert' && (
              <div className="flex flex-col gap-2">
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    onAddNode()
                  }}
                >
                  + Node
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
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
                    )
                  }}
                >
                  + Note
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    setNodes(cur =>
                      cur
                        .map(n => ({ ...n, selected: false }))
                        .concat(
                          createNode({
                            type: 'checklist',
                            data: {
                              items: [{ id: `${Date.now()}_1`, text: 'New item', done: false }],
                            },
                            position: { x: 0, y: 0 },
                          })
                        )
                    )
                  }}
                >
                  + Checklist
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    setNodes(cur =>
                      cur
                        .map(n => ({ ...n, selected: false }))
                        .concat(
                          createNode({
                            type: 'kanban',
                            data: { columns: [] },
                            position: { x: 0, y: 0 },
                          })
                        )
                    )
                  }}
                >
                  + Kanban Board
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    setNodes(cur =>
                      cur
                        .map(n => ({ ...n, selected: false }))
                        .concat(
                          createNode({
                            type: 'timeline',
                            data: { events: [] },
                            position: { x: 0, y: 0 },
                          })
                        )
                    )
                  }}
                >
                  + Timeline
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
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
                    )
                  }}
                >
                  + Decision Matrix
                </button>
                <button
                  className="toolbar-btn w-full justify-start disabled:opacity-50"
                  disabled={!selectedNode}
                  onClick={() => {
                    setOpenMenu(null)
                    onAddChild()
                  }}
                >
                  + Child (Tab)
                </button>
                <button
                  className="toolbar-btn w-full justify-start disabled:opacity-50"
                  disabled={!selectedNode}
                  onClick={() => {
                    setOpenMenu(null)
                    onAddSibling()
                  }}
                >
                  + Sibling (Enter)
                </button>
              </div>
            )}
            {openMenu === 'templates' && (
              <div className="flex max-h-96 flex-col gap-2 overflow-y-auto">
                <div className="mb-2 text-sm font-medium">🎨 Professional Templates</div>

                <div className="space-y-1">
                  <div className="mb-1 text-xs font-medium text-slate-600">
                    📚 Academic & Learning
                  </div>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('school-organized')
                    }}
                  >
                    🎓 Academic Hub
                  </button>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('knowledge-base')
                    }}
                  >
                    🧠 Knowledge Base
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="mb-1 text-xs font-medium text-slate-600">
                    💼 Business & Strategy
                  </div>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('business-structured')
                    }}
                  >
                    🏢 Business Framework
                  </button>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('swot-analysis')
                    }}
                  >
                    🔍 SWOT Analysis
                  </button>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('decision-tree')
                    }}
                  >
                    🌳 Decision Framework
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="mb-1 text-xs font-medium text-slate-600">
                    🚀 Project & Productivity
                  </div>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('project-management')
                    }}
                  >
                    📋 Project Hub
                  </button>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('personal-productivity')
                    }}
                  >
                    ⚡ Life Organization
                  </button>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('goal-planning')
                    }}
                  >
                    🎯 Goal Achievement
                  </button>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('timeline')
                    }}
                  >
                    📅 Timeline Planning
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="mb-1 text-xs font-medium text-slate-600">🌟 General Purpose</div>
                  <button
                    className="toolbar-btn w-full justify-start text-sm"
                    onClick={() => {
                      setOpenMenu(null)
                      insertTemplate('mind-map-starter')
                    }}
                  >
                    🗺️ Mind Map Starter
                  </button>
                </div>

                <div className="toolbar-sep" />

                <div className="space-y-1">
                  <div className="mb-1 text-xs font-medium text-slate-600">💾 Your Templates</div>
                  <button
                    className="toolbar-btn w-full justify-start"
                    onClick={() => {
                      setOpenMenu(null)
                      void saveAsTemplate()
                    }}
                  >
                    💾 Save current as template
                  </button>
                  {templates.length > 0 &&
                    templates.map(t => (
                  <div key={t.id} className="flex items-center gap-2">
                        <button
                          className="toolbar-btn flex-1 justify-start text-sm"
                          onClick={() => {
                            setOpenMenu(null)
                            void applyTemplateReplace(t)
                          }}
                        >
                          📄 {t.name}
                        </button>
                        <button
                          className="toolbar-btn text-xs"
                          onClick={async () => {
                            const name = prompt('Rename template', t.name)?.trim()
                            if (!name) return
                            await db.templates.put({ ...t, name })
                            void refreshTemplates()
                          }}
                        >
                          ✏️
                        </button>
                        <button
                          className="toolbar-btn text-xs"
                          onClick={async () => {
                            await db.templates.delete(t.id)
                            void refreshTemplates()
                          }}
                        >
                          🗑️
                        </button>
                  </div>
                ))}
                </div>

                <div className="toolbar-sep" />

                <button
                  className="toolbar-btn w-full justify-start disabled:opacity-50"
                  disabled={!selectedNode}
                  onClick={() => {
                    setOpenMenu(null)
                    void createTasksFromBranch()
                  }}
                >
                  📋 Create Tasks from Branch
                </button>
              </div>
            )}
            {openMenu === 'file' && (
              <div className="flex flex-col gap-2">
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={async () => {
                    setOpenMenu(null)
                    const el = document.querySelector('.react-flow__renderer') as HTMLElement | null
                    if (!el) return
                    const dataUrl = await htmlToImage.toPng(el, { pixelRatio: 2 })
                    const link = document.createElement('a')
                    link.download = 'board.png'
                    link.href = dataUrl
                    link.click()
                  }}
                >
                  Export PNG
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={async () => {
                    setOpenMenu(null)
                    const payload = JSON.stringify({ nodes, edges }, null, 2)
                    const blob = new Blob([payload], { type: 'application/json' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = 'board.json'
                    a.click()
                    URL.revokeObjectURL(url)
                  }}
                >
                  Export JSON
                </button>
                <label className="toolbar-btn w-full cursor-pointer justify-start">
                  Import JSON
                  <input
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={async e => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const text = await file.text()
                      try {
                        const parsed = JSON.parse(text) as { nodes: Node[]; edges: Edge[] }
                        setNodes(parsed.nodes.map(n => ({ ...n, type: 'editable', selected: n.selected ?? false })))
                        setEdges(parsed.edges.map(e => ({ type: 'labeled', ...e })))
                      } catch (err) {
                        console.error('Invalid JSON', err)
                      } finally {
                        setOpenMenu(null)
                      }
                    }}
                  />
                </label>
                <div className="toolbar-sep" />
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    downloadText(`${safeFilename(title)}.md`, `# ${title}\n\n${serializeMarkdown(graphToOutline(nodes, edges))}\n`, 'text/markdown;charset=utf-8')
                  }}
                >
                  Export outline (.md)
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    downloadText(`${safeFilename(title)}.opml`, serializeOpml(graphToOutline(nodes, edges), title), 'text/x-opml;charset=utf-8')
                  }}
                >
                  Export OPML
                </button>
                <label className="toolbar-btn w-full cursor-pointer justify-start">
                  Import outline (.md / .opml)
                  <input
                    type="file"
                    accept=".md,.markdown,.txt,.opml,text/markdown,text/plain,text/x-opml,application/xml,text/xml"
                    className="hidden"
                    onChange={e => {
                      const file = e.target.files?.[0]
                      setOpenMenu(null)
                      if (file) void importOutline(file)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
            )}
            {openMenu === 'edit' && (
              <div className="flex flex-col gap-2">
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    onSelectAll()
                  }}
                >
                  Select All (⌘A)
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    onDeleteSelected()
                  }}
                >
                  Delete Selected (Del)
                </button>
                <div className="toolbar-sep" />
                <button
                  className="toolbar-btn w-full justify-start text-rose-600"
                  onClick={() => {
                    setOpenMenu(null)
                    onDeleteAll()
                  }}
                >
                  Delete All Nodes
                </button>
              </div>
            )}
            {openMenu === 'layout' && (
              <div className="flex flex-col gap-2">
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    applyRadialLayout()
                  }}
                >
                  Radial
                </button>
                <button
                  className="toolbar-btn w-full justify-start"
                  onClick={() => {
                    setOpenMenu(null)
                    applyHierarchicalLayout()
                  }}
                >
                  Hierarchical
                </button>
              </div>
            )}
            {openMenu === 'help' && (
              <div className="text-sm">
                <div className="mb-2 font-medium">Shortcuts</div>
                <ul className="mb-3 space-y-1 text-neutral-600 dark:text-neutral-300">
                  <li>Undo: Cmd/Ctrl + Z</li>
                  <li>Redo: Shift + Cmd/Ctrl + Z</li>
                  <li>Add child: Tab</li>
                  <li>Add sibling: Enter</li>
                  <li>Delete selection: Del/Backspace</li>
                </ul>
                <div className="md:hidden">
                  <div className="mb-1 font-medium">Search</div>
                  <input
                    className="mb-2 w-full rounded-md border px-2 py-1"
                    placeholder="Search nodes..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        const query = search.trim().toLowerCase()
                        if (!query) return
                        const index = nodes.findIndex(
                          n =>
                            typeof n.data?.label === 'string' &&
                            n.data.label.toLowerCase().includes(query)
                        )
                        if (index === -1) return
                        const node = nodes[index]
                        setNodes(cur => cur.map(n => ({ ...n, selected: n.id === node.id })))
                        rfInstance.current?.setCenter?.(node.position.x, node.position.y, {
                          zoom: 1.2,
                          duration: 500,
                        })
                        setOpenMenu(null)
                      }
                    }}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      className="toolbar-btn w-full"
                      onClick={() => {
                        setOpenMenu(null)
                        onOpenTools?.('kanban')
                      }}
                    >
                      Tasks
                    </button>
                    <button
                      className="toolbar-btn w-full"
                      onClick={() => {
                        setOpenMenu(null)
                        onOpenTools?.('tables')
                      }}
                    >
                      Tables
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="topbar-accent" />
      </div>
  )
}
