import { deleteLinkedItem } from '../../lib/planner'
import { openAtlasItem } from '../../lib/navigation'
import { useEffect, useState } from 'react'
import { hashFor, parseHash, replaceHash } from '../../lib/routes'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../lib/db'
import { defaultAreaId } from '../../lib/lifeBootstrap'
import { BoardCanvas } from './BoardCanvas'
import { createMindMapForTemplate } from '../../lib/mindmapCreation'
import { WORKSPACE_MAP_TEMPLATE_ID } from './mindmapTemplates'
import './mindmap-page.css'

export default function MindMapsPage({ workspaceId, selectedAreas, onOpenTools }: { workspaceId: string; selectedAreas: string[]; onOpenTools: (tab: 'kanban' | 'tables' | 'calendar' | 'notes' | 'docs' | 'goals') => void }) {
  const boards = useLiveQuery(() => db.boards.where('workspaceId').equals(workspaceId).sortBy('updatedAt'), [workspaceId], [])
  const projects = useLiveQuery(() => db.projects.where('workspaceId').equals(workspaceId).toArray(), [workspaceId], [])
  const areas = useLiveQuery(() => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'), [workspaceId], [])
  const visible = boards.filter(b => selectedAreas.length === 0 || selectedAreas.includes(b.areaId || defaultAreaId(workspaceId))).reverse()
  // The address names the board ("#/mind/<id>"), optionally a node to centre
  // ("/node/<id>") or a template to apply ("/template/<id>"). The last board
  // opened is remembered for plain "#/mind".
  const [hashParams, setHashParams] = useState(() => parseHash(window.location.hash))
  useEffect(() => {
    const onHash = () => setHashParams(parseHash(window.location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const hashBoardId = hashParams.route === 'mind' ? hashParams.params[0] : undefined
  const focusNodeId = hashParams.route === 'mind' && hashParams.params[1] === 'node' ? hashParams.params[2] : undefined
  const templateId = hashParams.route === 'mind' && hashParams.params[1] === 'template' ? hashParams.params[2] : undefined
  const [boardId, setBoardId] = useState(() => hashBoardId || localStorage.getItem('atlas-active-board') || 'default-board')
  const [pendingBoardId,setPendingBoardId]=useState<string|null>(null)
  const activeBoardId = pendingBoardId && visible.some(b => b.id === pendingBoardId) ? pendingBoardId : boardId
  useEffect(() => {
    if (hashBoardId && boards.some(b => b.id === hashBoardId)) setBoardId(hashBoardId)
  }, [hashBoardId, boards])
  useEffect(() => {
    if(pendingBoardId){if(visible.some(b=>b.id===pendingBoardId)){setBoardId(pendingBoardId);setPendingBoardId(null)};return}
    if (visible.length && !visible.some(b => b.id === boardId)) setBoardId(visible[0].id)
  }, [visible, boardId, pendingBoardId])
  useEffect(() => localStorage.setItem('atlas-active-board', boardId), [boardId])
  const chooseBoard = (id: string) => {
    setBoardId(id)
    replaceHash(hashFor('mind', id))
  }
  // The address changes without a hashchange event, so re-read it here: the
  // canvas then sees the node or template request as finished.
  const onHashConsumed = () => {
    replaceHash(hashFor('mind', activeBoardId))
    setHashParams(parseHash(window.location.hash))
  }
  // Node and template parameters belong to the board named in the address. Until
  // that board is the one on screen (its record may still be arriving), they must
  // not be handed to whatever board is currently mounted.
  const hashTargetsActive = !!hashBoardId && hashBoardId === activeBoardId
  const createBoard = async () => {
    const id = `board-${crypto.randomUUID()}`, areaId=selectedAreas[0] || defaultAreaId(workspaceId)
    setPendingBoardId(id)
    await db.boards.add({id,workspaceId,areaId,title:'Untitled Map',data:'',updatedAt:Date.now()})
  }
  // A new board whose address asks the canvas to fill it from the workspace.
  const createWorkspaceMap = async () => {
    const id = await createMindMapForTemplate(workspaceId, selectedAreas[0] || defaultAreaId(workspaceId), 'Second Brain')
    window.location.hash = hashFor('mind', id, 'template', WORKSPACE_MAP_TEMPLATE_ID)
  }
  const deleteBoard = async () => {
    if (boards.length <= 1 || !confirm('Delete this mind map? This cannot be undone.')) return
    await deleteLinkedItem('board', activeBoardId)
    const next = boards.find(b => b.id !== activeBoardId)?.id || 'default-board'
    chooseBoard(next)
  }
  return <div className="mindmaps-page"><div className="board-switcher"><select aria-label="Choose board" data-testid="mindmap-switcher" value={activeBoardId} onChange={e=>chooseBoard(e.target.value)}>{visible.map(b=><option key={b.id} value={b.id}>{areas.find(a=>a.id===(b.areaId||defaultAreaId(workspaceId)))?.icon} {b.title}</option>)}</select><select aria-label="Board project" value={boards.find(b=>b.id===activeBoardId)?.projectId ?? ''} onChange={e=>void db.boards.update(activeBoardId,{projectId:e.target.value || undefined})}><option value="">Standalone board</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select>{boards.find(b=>b.id===activeBoardId)?.projectId && <button onClick={()=>openAtlasItem('project',boards.find(b=>b.id===activeBoardId)!.projectId!)}>Open project ↗</button>}<button data-testid="new-mindmap" onClick={createBoard}>＋ New map</button><button data-testid="workspace-map" title="A new map built from your areas, projects, tasks, notes, docs, goals and ideas, all linked" onClick={createWorkspaceMap}>🧠 Map my workspace</button><button className="danger" onClick={deleteBoard} disabled={boards.length<=1}>Delete</button></div><div className="mindmaps-canvas"><BoardCanvas key={activeBoardId} boardId={activeBoardId} workspaceId={workspaceId} areaId={boards.find(b=>b.id===activeBoardId)?.areaId} onOpenTools={onOpenTools} focusNodeId={hashTargetsActive ? focusNodeId : undefined} templateId={hashTargetsActive ? templateId : undefined} onHashConsumed={onHashConsumed}/></div></div>
}
