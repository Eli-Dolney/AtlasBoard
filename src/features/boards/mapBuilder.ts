import type { Edge, Node } from '@reactflow/core'
import { applyLayout, buildForest, clusterRoom, isCrossLink, type LayoutStyle } from './boardLayouts'
import type { NodeData } from './boardTypes'

// Turns a plain tree of items into a styled, laid-out mind map. Templates and
// the workspace map both go through here so they share one look.

export type BranchColor = { fill: string; stroke: string }

// Content colours for branches. Chrome stays neutral; these belong to the map.
export const BRANCH_PALETTE: BranchColor[] = [
  { fill: '#dbeafe', stroke: '#3b82f6' },
  { fill: '#dcfce7', stroke: '#22c55e' },
  { fill: '#fef3c7', stroke: '#f59e0b' },
  { fill: '#ffe4e6', stroke: '#f43f5e' },
  { fill: '#ede9fe', stroke: '#8b5cf6' },
  { fill: '#ccfbf1', stroke: '#14b8a6' },
  { fill: '#ffedd5', stroke: '#f97316' },
  { fill: '#e0f2fe', stroke: '#0ea5e9' },
  { fill: '#fce7f3', stroke: '#ec4899' },
  { fill: '#ecfccb', stroke: '#84cc16' },
  { fill: '#e0e7ff', stroke: '#6366f1' },
  { fill: '#f1f5f9', stroke: '#64748b' },
]

const NEUTRAL: BranchColor = { fill: '#f4f4f5', stroke: '#a1a1aa' }

// A pale tint of any colour, for filling a branch node from a user's own colour.
export function tint(hex: string, amount = 0.84): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return NEUTRAL.fill
  const value = parseInt(match[1], 16)
  const mix = (channel: number) => Math.round(channel + (255 - channel) * amount)
  const r = mix((value >> 16) & 255)
  const g = mix((value >> 8) & 255)
  const b = mix(value & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

export type MapItem = {
  label: string
  kind?: 'topic' | 'checklist' | 'note'
  // Checklist entries, or the text of a sticky note.
  items?: string[]
  // Extra node data (links to tasks, notes, areas…).
  data?: Partial<NodeData>
  // Overrides the palette colour for this branch.
  color?: BranchColor
  // Name other items can cross-link to.
  key?: string
  children?: MapItem[]
}

export type MapLink = { from: string; to: string; label?: string }

export type BuiltMap = { nodes: Node<NodeData>[]; edges: Edge[] }

const STICKY = '#fef9c3'

function styleFor(depth: number, color: BranchColor): Partial<NodeData> {
  if (depth === 0) return { tone: 'root', fontSize: 20, shape: 'rounded' }
  if (depth === 1) return { color: color.fill, borderColor: color.stroke, fontSize: 16, shape: 'rounded' }
  if (depth === 2) return { color: '#ffffff', borderColor: color.stroke, fontSize: 14, shape: 'rounded' }
  return { color: '#ffffff', borderColor: color.fill, fontSize: 13, shape: 'ellipse' }
}

const edgeWidth = (depth: number) => (depth <= 1 ? 3 : depth === 2 ? 2.2 : 1.6)

// The side of a node its branches leave from, for layouts that have one.
export const flowFor = (layout: unknown): 'h' | 'v' | undefined => (layout === 'mindmap' || layout === 'tree' ? 'h' : layout === 'org' ? 'v' : undefined)

export const branchEdge = (id: string, source: string, target: string, stroke: string, depth: number, flow?: 'h' | 'v'): Edge => ({
  id,
  source,
  target,
  type: 'mind',
  ...(flow ? { data: { flow } } : {}),
  style: { stroke, strokeWidth: edgeWidth(depth) },
})

export const crossLinkEdge = (id: string, source: string, target: string, label = ''): Edge => ({
  id,
  source,
  target,
  type: 'mind',
  data: { kind: 'link', label },
})

export function assembleMap(root: MapItem, options: { layout: LayoutStyle; idPrefix: string; links?: MapLink[] }): BuiltMap {
  const nodes: Node<NodeData>[] = []
  const edges: Edge[] = []
  const keys = new Map<string, string>()
  let counter = 0
  const visit = (item: MapItem, parentId: string | null, depth: number, order: number, color: BranchColor) => {
    const id = `${options.idPrefix}${counter++}`
    const style = styleFor(depth, color)
    let node: Node<NodeData>
    if (item.kind === 'checklist') {
      node = {
        id,
        type: 'checklist',
        position: { x: 0, y: 0 },
        data: { title: item.label, order, items: (item.items ?? []).map((text, index) => ({ id: `${id}_${index}`, text, done: false })) },
      }
    } else if (item.kind === 'note') {
      node = { id, type: 'note', position: { x: 0, y: 0 }, data: { text: (item.items ?? [item.label]).join('<br>'), color: STICKY, order } }
    } else {
      node = { id, type: 'editable', position: { x: 0, y: 0 }, data: { label: item.label, order, ...style, ...item.data } }
    }
    if (depth === 0) node.data.layout = options.layout
    nodes.push(node)
    keys.set(item.key ?? item.label, keys.get(item.key ?? item.label) ?? id)
    if (parentId) edges.push(branchEdge(`${options.idPrefix}e${counter}`, parentId, id, color.stroke, depth, flowFor(options.layout)))
    item.children?.forEach((child, index) => {
      const childColor = child.color ?? (depth === 0 ? BRANCH_PALETTE[index % BRANCH_PALETTE.length] : color)
      visit(child, id, depth + 1, index, childColor)
    })
  }
  visit(root, null, 0, 0, NEUTRAL)
  const seen = new Set<string>()
  for (const link of options.links ?? []) {
    const source = keys.get(link.from)
    const target = keys.get(link.to)
    const pair = `${source}>${target}`
    if (!source || !target || source === target || seen.has(pair)) continue
    seen.add(pair)
    edges.push(crossLinkEdge(`${options.idPrefix}x${seen.size}`, source, target, link.label))
  }
  if (options.layout === 'cluster' && nodes.length > BIG_CLUSTER) return scaleHubs(nodes, edges)
  return { nodes: applyLayout(nodes, edges, options.layout), edges }
}

// Big cluster maps work like a geographic map: the further out you zoom, the
// bigger the things you can still read. Each hub's label grows to fill the
// empty circle its children orbit, and the lines to it thicken to match, so
// the main branches are legible when the whole map is on screen.
const BIG_CLUSTER = 150
function scaleHubs(nodes: Node<NodeData>[], edges: Edge[]): BuiltMap {
  const fonts = new Map<string, number>()
  // A hub is never smaller than its share of the map warrants, even when its
  // children crowd it (two huge branches leave no circle to fill).
  const forest = buildForest(nodes, edges)
  const below = new Map<string, number>()
  const countBelow = (id: string): number => {
    let total = 0
    for (const kid of forest.children.get(id) ?? []) total += 1 + countBelow(kid)
    below.set(id, total)
    return total
  }
  forest.roots.forEach(countBelow)
  let sized = nodes
  // Bigger hubs push their orbits outwards, which leaves more room again; two rounds settle it.
  for (let round = 0; round < 2; round++) {
    const room = clusterRoom(sized, edges)
    sized = sized.map(node => {
      const space = room.get(node.id)
      const font = node.data.fontSize ?? 14
      if (!space || node.type !== 'editable') return node
      const next = Math.round(Math.min(900, Math.max(font, (font * space.room) / space.reach, 13 * Math.sqrt(below.get(node.id) ?? 0))))
      fonts.set(node.id, next)
      return next === font ? node : { ...node, data: { ...node.data, fontSize: next } }
    })
  }
  const scaledEdges = edges.map(edge => {
    if (isCrossLink(edge)) return { ...edge, style: { ...edge.style, strokeWidth: 9 } }
    const font = fonts.get(String(edge.target))
    return font && font > 24 ? { ...edge, style: { ...edge.style, strokeWidth: Math.max(edgeWidth(2), font * 0.1) } } : edge
  })
  return { nodes: applyLayout(sized, scaledEdges, 'cluster'), edges: scaledEdges }
}

// Recolours an existing map by its top-level branches and turns plain
// connector edges into branch edges. User-drawn labelled edges and cross-links
// are left as they are.
export function colorByBranch(nodes: Node<NodeData>[], edges: Edge[]): BuiltMap {
  const forest = buildForest(nodes, edges)
  const colorOf = new Map<string, BranchColor>()
  for (const root of forest.roots) {
    const kids = forest.children.get(root) ?? []
    kids.forEach((kid, index) => {
      const color = BRANCH_PALETTE[index % BRANCH_PALETTE.length]
      const stack = [kid]
      while (stack.length) {
        const id = stack.pop()!
        colorOf.set(id, color)
        stack.push(...(forest.children.get(id) ?? []))
      }
    })
  }
  const nextNodes = nodes.map(node => {
    if (node.type && node.type !== 'editable') return node
    const depth = forest.depth.get(node.id) ?? 0
    const hasKids = (forest.children.get(node.id) ?? []).length > 0
    if (depth === 0 && !hasKids) return node
    const rest = { ...node.data }
    delete rest.tone
    delete rest.color
    delete rest.borderColor
    return { ...node, data: { ...rest, ...styleFor(depth, colorOf.get(node.id) ?? NEUTRAL) } }
  })
  const nextEdges = edges.map(edge => {
    if (isCrossLink(edge)) return edge
    const target = String(edge.target)
    if (forest.parent.get(target) !== String(edge.source)) return edge
    const label = (edge.data as { label?: string } | undefined)?.label
    if (edge.type === 'labeled' && label) return edge
    const color = colorOf.get(target) ?? NEUTRAL
    return { ...edge, type: 'mind', sourceHandle: undefined, targetHandle: undefined, style: { ...edge.style, stroke: color.stroke, strokeWidth: edgeWidth(forest.depth.get(target) ?? 1) } }
  })
  return { nodes: nextNodes, edges: nextEdges }
}

// After an automatic layout the fixed connection handles no longer face the
// right way, so plain connectors become floating branch edges that follow the
// layout's direction. Edges the user labelled keep their type. `only` limits
// the change to edges arriving at those nodes (a single re-arranged branch).
export function toBranchEdges(edges: Edge[], flow?: 'h' | 'v', only?: { has: (id: string) => boolean }): Edge[] {
  let changed = false
  const next = edges.map(edge => {
    if (isCrossLink(edge) || (only && !only.has(String(edge.target)))) return edge
    const data = edge.data as { label?: string; flow?: string } | undefined
    if (edge.type === 'mind' && data?.flow === flow) return edge
    if (edge.type === 'labeled' && data?.label) return edge
    changed = true
    return { ...edge, type: 'mind', sourceHandle: undefined, targetHandle: undefined, data: { ...edge.data, flow } }
  })
  return changed ? next : edges
}
