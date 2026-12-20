import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { Node, ReactFlowInstance } from '@reactflow/core'
import { db, type Area, type BoardRecord, type CalendarEvent, type Doc, type Goal, type Note, type Task } from '../../lib/db'
import { hashFor } from '../../lib/routes'
import { openAtlasItem } from '../../lib/navigation'
import { extractOutboundTitles } from '../../lib/links'
import type { CanvasNode, NodeData } from './boardTypes'

type Props = {
  showUI: boolean
  boardId: string
  workspaceId: string
  areaId: string
  title: string
  nodes: Node<NodeData>[]
  setNodes: Dispatch<SetStateAction<Node<NodeData>[]>>
  selectedNode: Node<NodeData> | undefined
  rfInstance: MutableRefObject<ReactFlowInstance | null>
  focusRootId: string | null
  setFocusRootId: Dispatch<SetStateAction<string | null>>
  linkableTasks: Task[]
  linkableEvents: CalendarEvent[]
  linkableNotes: Note[]
  linkableDocs: Doc[]
  linkableGoals: Goal[]
  linkableAreas: Area[]
  linkableBoards: BoardRecord[]
  connectSelectionTo: (targetId: string, label?: string) => void
  updateSelectedData: (updates: Partial<NodeData>) => void
  findNodeByTitle: (title: string) => Node<NodeData> | undefined
  createAndLinkFromSelection: (title: string) => void
  createNode: (partial: Partial<Node<NodeData>> & { position: { x: number; y: number } }) => CanvasNode
  onAddNode: () => void
  onDeleteSelected: () => void
}

// Right-hand panel: edit the selected node, link it to tasks, notes, docs,
// events, and goals, follow [[wikilinks]], and focus a subtree.
export default function BoardInspector({
  showUI,
  boardId,
  workspaceId,
  areaId,
  title,
  nodes,
  setNodes,
  selectedNode,
  rfInstance,
  focusRootId,
  setFocusRootId,
  linkableTasks,
  linkableEvents,
  linkableNotes,
  linkableDocs,
  linkableGoals,
  linkableAreas,
  linkableBoards,
  connectSelectionTo,
  updateSelectedData,
  findNodeByTitle,
  createAndLinkFromSelection,
  createNode,
  onAddNode,
  onDeleteSelected,
}: Props) {
  return (
      <div
        className={`board-inspector absolute right-3 top-1/2 z-50 w-72 -translate-y-1/2 rounded-md border border-slate-200 bg-white p-3 shadow ${showUI ? '' : 'hidden'}`}
      >
        <div className="mb-2 text-sm font-medium">Inspector</div>
        {selectedNode ? (
          <>
            {'label' in (selectedNode.data as NodeData) && (
            <div className="mb-2">
              <label className="block text-xs text-slate-600">Label</label>
              <input
                className="w-full rounded border bg-white px-2 py-1 text-sm text-neutral-900 placeholder-neutral-400"
                  value={(selectedNode.data as NodeData).label ?? ''}
                  onChange={e =>
                    setNodes(nodes =>
                      nodes.map(n =>
                        n.id === selectedNode.id
                          ? { ...n, data: { ...n.data, label: e.target.value } }
                          : n
                      )
                    )
                }
              />
            </div>
          )}
          <div className="mb-2 grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-600">Shape</label>
              <select
                className="w-full rounded border bg-white px-2 py-1 text-sm text-neutral-900"
                  value={(selectedNode.data as NodeData).shape ?? 'rect'}
                  onChange={e =>
                    setNodes(nodes =>
                      nodes.map(n =>
                        n.id === selectedNode.id
                          ? { ...n, data: { ...n.data, shape: e.target.value } }
                          : n
                      )
                    )
                }
              >
                <option value="rect">Rectangle</option>
                <option value="rounded">Rounded</option>
                <option value="ellipse">Ellipse</option>
                <option value="circle">Circle</option>
                <option value="diamond">Diamond</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600">Font size</label>
              <input
                type="number"
                className="w-full rounded border bg-white px-2 py-1 text-sm text-neutral-900"
                  value={(selectedNode.data as NodeData).fontSize ?? 16}
                min={10}
                max={48}
                  onChange={e =>
                    setNodes(nodes =>
                      nodes.map(n =>
                        n.id === selectedNode.id
                          ? { ...n, data: { ...n.data, fontSize: Number(e.target.value) } }
                          : n
                      )
                    )
                }
              />
            </div>
          </div>
          <div className="mb-2">
            <label className="block text-xs text-slate-600">Color</label>
            <input
              type="color"
              className="h-8 w-full cursor-pointer rounded border bg-white"
                value={(selectedNode.data as NodeData).color ?? '#ffffff'}
                onChange={e =>
                  setNodes(nodes =>
                    nodes.map(n =>
                      n.id === selectedNode.id
                        ? { ...n, data: { ...n.data, color: e.target.value } }
                        : n
                    )
                  )
              }
            />
          </div>
          <div className="flex gap-2">
            <button
              className="rounded bg-slate-200 px-3 py-1"
              onClick={() =>
                  setNodes(nodes =>
                    nodes.concat({
                      ...selectedNode,
                      id: `${selectedNode.id}-copy-${Math.floor(Math.random() * 1e6)}`,
                      position: {
                        x: selectedNode.position.x + 40,
                        y: selectedNode.position.y + 40,
                      },
                      selected: false,
                    })
                )
              }
            >
              Duplicate
            </button>
              <button
                className="rounded bg-rose-600 px-3 py-1 text-white"
                onClick={onDeleteSelected}
              >
              Delete
            </button>
          </div>
          <div className="mt-3 border-t pt-2 text-sm">
            <div className="mb-2 font-medium">Knowledge links</div>
            <label className="mind-link-field"><span>Life area</span><select value={(selectedNode.data as NodeData).areaId||areaId} onChange={event=>{const nextArea=linkableAreas.find(area=>area.id===event.target.value);updateSelectedData({areaId:event.target.value,color:nextArea?.color})}}>{linkableAreas.filter(area=>!area.archived).map(area=><option key={area.id} value={area.id}>{area.icon} {area.name}</option>)}</select></label>
            <div className="mind-link-actions">
              <button
                className="toolbar-btn w-full justify-start"
                onClick={async () => {
              // create or open a task linked to this node
              const explicitId=(selectedNode.data as NodeData).linkedTaskId
              const existing = explicitId ? await db.tasks.get(explicitId) : await db.tasks.where('[nodeBoardId+nodeId]').equals([boardId,selectedNode.id]).first()
              if (existing) {
                updateSelectedData({linkedTaskId:existing.id})
                openAtlasItem('task',existing.id)
                return
              }
              const board = await db.boards.get(boardId)
              const listId = (await db.lists.where('workspaceId').equals(workspaceId).toArray()).find(l => l.projectId === board?.projectId)?.id ?? `l_${Date.now()}`
                  if (!(await db.lists.get(listId)))
                    await db.lists.put({ id: listId, workspaceId, title: 'General', sort: 1, projectId:board?.projectId })
                  const task: Task = {
                    id: `t_${Date.now()}`,
                    listId,
                    title: String((selectedNode.data as NodeData)?.label ?? 'New Task'),
                    sort: Date.now(),
                    status: 'not-started',
                    nodeId: selectedNode.id,
                    nodeBoardId:boardId,
                    areaId:(selectedNode.data as NodeData).areaId||areaId,
                  }
              await db.tasks.put(task)
              updateSelectedData({linkedTaskId:task.id})
              openAtlasItem('task',task.id)
                }}
              >
              ✓ Task
            </button>
              <button
                className="toolbar-btn w-full justify-start"
                onClick={async () => {
                  const q = prompt('Link to existing task (type part of the title):')
                    ?.toLowerCase()
                    .trim()
              if (!q) return
              const match = linkableTasks.find(t => t.title.toLowerCase().includes(q))
                  if (!match) {
                    alert('No task found')
                    return
                  }
              await db.tasks.put({ ...match, nodeId: selectedNode.id, nodeBoardId:boardId })
              updateSelectedData({linkedTaskId:match.id})
              alert(`Linked to: ${match.title}`)
                }}
              >
              Link task
            </button>
            <button className="toolbar-btn w-full justify-start" onClick={async()=>{const linkedId=(selectedNode.data as NodeData).linkedNoteId;if(linkedId&&await db.notes.get(linkedId)){openAtlasItem('note',linkedId);return}const now=Date.now();const note={id:`note-${crypto.randomUUID()}`,workspaceId,areaId:(selectedNode.data as NodeData).areaId||areaId,title:String((selectedNode.data as NodeData).label||'Map note'),content:`<p>Created from mind map: <strong>${title}</strong></p>`,linkedBoardIds:[boardId],createdAt:now,updatedAt:now};await db.notes.add(note);updateSelectedData({linkedNoteId:note.id});openAtlasItem('note',note.id)}}>📝 Note</button>
            </div>
            <label className="mind-link-field"><span>Event</span><select value={(selectedNode.data as NodeData).linkedEventId||''} onChange={event=>updateSelectedData({linkedEventId:event.target.value||undefined})}><option value="">None</option>{linkableEvents.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select>{(selectedNode.data as NodeData).linkedEventId&&<button onClick={()=>openAtlasItem('event',(selectedNode.data as NodeData).linkedEventId!)}>Open</button>}</label>
            <label className="mind-link-field"><span>Note</span><select value={(selectedNode.data as NodeData).linkedNoteId||''} onChange={event=>updateSelectedData({linkedNoteId:event.target.value||undefined})}><option value="">None</option>{linkableNotes.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select>{(selectedNode.data as NodeData).linkedNoteId&&<button onClick={()=>openAtlasItem('note',(selectedNode.data as NodeData).linkedNoteId!)}>Open</button>}</label>
            <label className="mind-link-field"><span>Document</span><select value={(selectedNode.data as NodeData).linkedDocId||''} onChange={event=>updateSelectedData({linkedDocId:event.target.value||undefined})}><option value="">None</option>{linkableDocs.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select>{(selectedNode.data as NodeData).linkedDocId&&<button onClick={()=>openAtlasItem('doc',(selectedNode.data as NodeData).linkedDocId!)}>Open</button>}</label>
            <label className="mind-link-field"><span>Goal</span><select value={(selectedNode.data as NodeData).linkedGoalId||''} onChange={event=>updateSelectedData({linkedGoalId:event.target.value||undefined})}><option value="">None</option>{linkableGoals.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select>{(selectedNode.data as NodeData).linkedGoalId&&<button onClick={()=>openAtlasItem('goal',(selectedNode.data as NodeData).linkedGoalId!)}>Open</button>}</label>
            <label className="mind-link-field"><span>Mind map</span><select value={(selectedNode.data as NodeData).linkedBoardId||''} onChange={event=>updateSelectedData({linkedBoardId:event.target.value||undefined})}><option value="">None</option>{linkableBoards.filter(item=>item.id!==boardId).map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select>{(selectedNode.data as NodeData).linkedBoardId&&<button onClick={()=>{window.location.hash=hashFor('mind',(selectedNode.data as NodeData).linkedBoardId!)}}>Open</button>}</label>
            <button
              className="toolbar-btn mt-1 w-full justify-start"
              title="Draws a dashed link to another node on this map"
              onClick={() => {
                const query = prompt('Connect to which node? Type part of its name:')?.toLowerCase().trim()
                if (!query) return
                const target = nodes.find(n => n.id !== selectedNode.id && String((n.data as NodeData)?.label ?? '').toLowerCase().includes(query))
                if (!target) {
                  alert('No node with that name on this map')
                  return
                }
                connectSelectionTo(target.id)
              }}
            >
              ⤳ Connect to…
            </button>
              <div className="mt-3">
                <div className="mb-1 font-medium">References</div>
                <div className="mb-2">
                  <div className="mb-1 text-xs uppercase text-slate-500">Outbound</div>
                  {(() => {
                    const label = (selectedNode.data as NodeData)?.label as string | undefined
                    const titles = label ? extractOutboundTitles(label) : []
                    if (titles.length === 0)
                      return <div className="text-xs text-slate-500">No links</div>
                    return (
                      <div className="space-y-1">
                        {titles.map((t, i) => {
                          const target = findNodeByTitle(t)
                          return (
                            <div key={`${t}-${i}`} className="flex items-center gap-2">
                              <span className="flex-1 truncate">[[{t}]]</span>
                              {target ? (
                                <button
                                  className="rounded bg-slate-200 px-2 py-0.5"
                                  onClick={() => {
                                    setNodes(cur =>
                                      cur.map(n => ({ ...n, selected: n.id === target.id }))
                                    )
                                    rfInstance.current?.setCenter?.(
                                      target.position.x,
                                      target.position.y,
                                      { zoom: 1.2, duration: 500 }
                                    )
                                  }}
                                >
                                  Open
                                </button>
                              ) : (
                                <button
                                  className="rounded bg-emerald-600 px-2 py-0.5 text-white"
                                  onClick={() => createAndLinkFromSelection(t)}
                                >
                                  Create
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()}
                </div>
                <div>
                  <div className="mb-1 text-xs uppercase text-slate-500">Backlinks</div>
                  {(() => {
                    const myTitle = (selectedNode.data as NodeData)?.label as string | undefined
                    if (!myTitle) return <div className="text-xs text-slate-500">N/A</div>
                    const refs = nodes.filter(n => {
                      if (n.id === selectedNode.id) return false
                      const lbl = (n.data as NodeData)?.label as string | undefined
                      if (!lbl) return false
                      const outs = extractOutboundTitles(lbl)
                      return outs.includes(myTitle)
                    })
                    if (refs.length === 0)
                      return <div className="text-xs text-slate-500">No backlinks</div>
                    return (
                      <div className="space-y-1">
                        {refs.map(n => (
                          <div key={n.id} className="flex items-center gap-2">
                            <span className="flex-1 truncate">
                              {(n.data as NodeData)?.label ?? n.id}
                            </span>
                            <button
                              className="rounded bg-slate-200 px-2 py-0.5"
                              onClick={() => {
                                setNodes(cur => cur.map(x => ({ ...x, selected: x.id === n.id })))
                                rfInstance.current?.setCenter?.(n.position.x, n.position.y, {
                                  zoom: 1.2,
                                  duration: 500,
                                })
                              }}
                            >
                              Open
                            </button>
                          </div>
                        ))}
                      </div>
                    )
                  })()}
                </div>
                <div className="mt-3 border-t pt-2 text-sm">
                  <div className="mb-1 font-medium">Focus</div>
                  <div className="flex gap-2">
                    {focusRootId === selectedNode?.id ? (
                      <button className="rounded bg-slate-200 px-3 py-1" onClick={() => setFocusRootId(null)}>
                        Clear Focus
                      </button>
                    ) : (
                      <button className="rounded bg-slate-200 px-3 py-1" onClick={() => setFocusRootId(selectedNode?.id || null)}>
                        Focus Subtree
                      </button>
                    )}
                  </div>
                </div>
              </div>
          </div>
          </>
        ) : (
          <div className="text-xs text-slate-500">
            No node selected.
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="toolbar-btn" onClick={onAddNode}>
                + Node
              </button>
              <button
                className="toolbar-btn"
                onClick={() =>
                      setNodes(cur =>
                        cur
                          .map(n => ({ ...n, selected: false }))
                          .concat(
                            createNode({
                              type: 'note',
                              data: { text: 'Note', color: '#FEF08A', editing: true },
                              position: { x: Math.random() * 400 - 200, y: Math.random() * 200 - 100 },
                            })
                          )
                      )
                }
              >
                + Note
              </button>
              <button
                className="toolbar-btn"
                onClick={() =>
                      setNodes(cur =>
                        cur
                          .map(n => ({ ...n, selected: false }))
                          .concat(
                            createNode({
                              type: 'kanban',
                              data: { columns: [] },
                              position: { x: Math.random() * 400 - 200, y: Math.random() * 200 - 100 },
                            })
                          )
                      )
                }
              >
                + Kanban
              </button>
              <button
                className="toolbar-btn"
                onClick={() =>
                      setNodes(cur =>
                        cur
                          .map(n => ({ ...n, selected: false }))
                          .concat(
                            createNode({
                              type: 'timeline',
                              data: { events: [] },
                              position: { x: Math.random() * 400 - 200, y: Math.random() * 200 - 100 },
                            })
                          )
                      )
                }
              >
                + Timeline
              </button>
              <button
                className="toolbar-btn"
                onClick={() =>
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
                              position: { x: Math.random() * 400 - 200, y: Math.random() * 200 - 100 },
                            })
                          )
                      )
                }
              >
                + Matrix
              </button>
            </div>
          </div>
        )}
      </div>
  )
}
