import type { BoardRecord } from '../../lib/db'
import { extractOutboundTitles } from '../../lib/links'
import { nodeText } from '../../lib/outline'
import { BRANCH_PALETTE } from '../boards/mapBuilder'

// The Connections graph: every node of every mind map in the workspace, the
// branches inside each map, and the links that cross between ideas and maps.

export type LinkKind =
  | 'branch' // parent to child inside a map
  | 'link' // a dashed cross-link drawn on a map
  | 'wiki' // [[Title]] in one node names another
  | 'map' // a node that opens another mind map
  | 'item' // two nodes attached to the same task, note, doc…

export type GraphNode = {
  id: string
  boardId: string
  boardIndex: number
  nodeId: string
  label: string
  // Colour by map, and by main branch within the map.
  mapColor: string
  branchColor: string
  isRoot: boolean
  // Starting position: the node's place on its own map, scaled down and
  // gathered around the map's spot in the graph.
  x: number
  y: number
}

export type GraphLink = { source: number; target: number; kind: LinkKind }

export type GraphBoard = { id: string; title: string; color: string; count: number; root: number }

export type ConnectionsGraph = { nodes: GraphNode[]; links: GraphLink[]; boards: GraphBoard[]; degree: number[]; neighbors: number[][] }

type RawNode = { id: string; type?: string; position?: { x?: number; y?: number }; data?: Record<string, unknown> }
type RawEdge = { source?: string; target?: string; data?: { kind?: string } }

const ITEM_FIELDS = ['linkedTaskId', 'linkedNoteId', 'linkedDocId', 'linkedGoalId', 'linkedEventId', 'linkedProjectId', 'linkedIdeaId']
const NEUTRAL = '#8b8b94'

const short = (text: string) => {
  const clean = text.replace(/\s+/g, ' ').trim() || 'Untitled'
  return clean.length > 60 ? `${clean.slice(0, 59)}…` : clean
}

export function buildConnectionsGraph(boards: Pick<BoardRecord, 'id' | 'title' | 'data'>[]): ConnectionsGraph {
  const nodes: GraphNode[] = []
  const links: GraphLink[] = []
  const graphBoards: GraphBoard[] = []
  const index = new Map<string, number>()
  const seen = new Set<string>()
  const connect = (source: number | undefined, target: number | undefined, kind: LinkKind) => {
    if (source === undefined || target === undefined || source === target) return
    const key = source < target ? `${source}:${target}` : `${target}:${source}`
    if (seen.has(key)) return
    seen.add(key)
    links.push({ source, target, kind })
  }

  const raw: RawNode[] = []
  const mapLinks: [from: number, boardId: string][] = []
  const parsed = boards.map(board => {
    try {
      const data = JSON.parse(board.data || '{}') as { nodes?: RawNode[]; edges?: RawEdge[] }
      return { board, nodes: Array.isArray(data.nodes) ? data.nodes : [], edges: Array.isArray(data.edges) ? data.edges : [] }
    } catch {
      return { board, nodes: [] as RawNode[], edges: [] as RawEdge[] }
    }
  })
  const total = parsed.reduce((sum, entry) => sum + entry.nodes.length, 0)

  parsed.forEach(({ board, nodes: boardNodes, edges }) => {
    if (!boardNodes.length) return
    const first = nodes.length
    const color = BRANCH_PALETTE[graphBoards.length % BRANCH_PALETTE.length].stroke
    // Where this map sits among the others: a sunflower spiral keeps maps apart without a second layout pass.
    const order = graphBoards.length
    const spin = order * 2.399963
    const reach = parsed.length > 1 ? 26 * Math.sqrt(total) * Math.sqrt((order + 0.5) / parsed.length) : 0
    const centreX = Math.cos(spin) * reach
    const centreY = Math.sin(spin) * reach
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const node of boardNodes) {
      const x = node.position?.x ?? 0
      const y = node.position?.y ?? 0
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    const spread = Math.max(maxX - minX, maxY - minY, 1)
    const scale = (22 * Math.sqrt(boardNodes.length)) / spread

    const incoming = new Set<string>()
    const children = new Map<string, string[]>()
    for (const edge of edges) {
      if (!edge.source || !edge.target || edge.data?.kind === 'link' || incoming.has(edge.target)) continue
      incoming.add(edge.target)
      if (!children.has(edge.source)) children.set(edge.source, [])
      children.get(edge.source)!.push(edge.target)
    }
    // Each main branch (child of a root) carries one colour down to its leaves.
    const branchColor = new Map<string, string>()
    let branch = order * 5
    for (const node of boardNodes) {
      if (incoming.has(node.id)) continue
      for (const kid of children.get(node.id) ?? []) {
        const tone = BRANCH_PALETTE[branch++ % BRANCH_PALETTE.length].stroke
        const stack = [kid]
        while (stack.length) {
          const id = stack.pop()!
          if (branchColor.has(id)) continue
          branchColor.set(id, tone)
          stack.push(...(children.get(id) ?? []))
        }
      }
    }

    let root = first
    let rootFound = false
    boardNodes.forEach(node => {
      const id = `${board.id}__${node.id}`
      if (index.has(id)) return
      const isRoot = !incoming.has(node.id) && (children.get(node.id) ?? []).length > 0
      if (isRoot && !rootFound) {
        root = nodes.length
        rootFound = true
      }
      index.set(id, nodes.length)
      raw.push(node)
      nodes.push({
        id,
        boardId: board.id,
        boardIndex: order,
        nodeId: node.id,
        label: short(nodeText(node as Parameters<typeof nodeText>[0])),
        mapColor: color,
        branchColor: branchColor.get(node.id) ?? NEUTRAL,
        isRoot,
        x: centreX + ((node.position?.x ?? 0) - (minX + maxX) / 2) * scale,
        y: centreY + ((node.position?.y ?? 0) - (minY + maxY) / 2) * scale,
      })
      const opens = node.data?.linkedBoardId
      if (typeof opens === 'string' && opens) mapLinks.push([nodes.length - 1, opens])
    })
    for (const edge of edges) connect(index.get(`${board.id}__${edge.source}`), index.get(`${board.id}__${edge.target}`), edge.data?.kind === 'link' ? 'link' : 'branch')
    graphBoards.push({ id: board.id, title: board.title || 'Untitled map', color, count: nodes.length - first, root })
  })

  // A node that opens another map connects to that map's centre.
  const boardById = new Map(graphBoards.map(board => [board.id, board]))
  for (const [from, boardId] of mapLinks) connect(from, boardById.get(boardId)?.root, 'map')

  // [[Title]] connects to every node with that name, on any map.
  const byTitle = new Map<string, number[]>()
  nodes.forEach((node, i) => {
    const title = node.label.toLowerCase()
    if (!byTitle.has(title)) byTitle.set(title, [])
    byTitle.get(title)!.push(i)
  })
  raw.forEach((node, i) => {
    const text = `${typeof node.data?.label === 'string' ? node.data.label : ''} ${typeof node.data?.text === 'string' ? node.data.text : ''}`
    if (!text.includes('[[')) return
    for (const title of extractOutboundTitles(text)) for (const target of byTitle.get(title.toLowerCase().trim()) ?? []) connect(i, target, 'wiki')
  })

  // Nodes attached to the same task, note, doc… are about the same thing.
  const byItem = new Map<string, number>()
  raw.forEach((node, i) => {
    for (const field of ITEM_FIELDS) {
      const value = node.data?.[field]
      if (typeof value !== 'string' || !value) continue
      const key = `${field}:${value}`
      connect(byItem.get(key), i, 'item')
      byItem.set(key, i)
    }
  })

  const degree = new Array<number>(nodes.length).fill(0)
  const neighbors: number[][] = nodes.map(() => [])
  for (const link of links) {
    degree[link.source]++
    degree[link.target]++
    neighbors[link.source].push(link.target)
    neighbors[link.target].push(link.source)
  }
  return { nodes, links, boards: graphBoards, degree, neighbors }
}

// A map is identified by its id and last save, so the graph is rebuilt only when a map actually changed.
export const boardsSignature = (boards: Pick<BoardRecord, 'id' | 'updatedAt'>[]) => boards.map(board => `${board.id}@${board.updatedAt}`).join('|')
