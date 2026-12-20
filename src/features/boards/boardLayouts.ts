import type { Edge, Node } from '@reactflow/core'

// Pure layout helpers for the mind-map canvas. Every layout is linear (or
// n log n) in the number of nodes, so maps with thousands of nodes arrange
// instantly. Layouts work on node centres and return top-left positions.

export type LayoutStyle = 'mindmap' | 'tree' | 'org' | 'radial' | 'cluster'

export const LAYOUT_STYLES: { id: LayoutStyle; label: string; hint: string }[] = [
  { id: 'mindmap', label: 'Mind map', hint: 'Branches fan out left and right of the centre' },
  { id: 'tree', label: 'Tree', hint: 'Everything grows to the right' },
  { id: 'org', label: 'Org chart', hint: 'Top-down levels' },
  { id: 'radial', label: 'Radial', hint: 'Rings around the centre' },
  { id: 'cluster', label: 'Cluster', hint: 'Hubs with their own orbits; best for big maps' },
]

export const isLayoutStyle = (value: unknown): value is LayoutStyle => LAYOUT_STYLES.some(style => style.id === value)

type Pt = { x: number; y: number }
type Size = { w: number; h: number }

// A cross-link connects two ideas without making one the child of the other.
export const isCrossLink = (edge: { data?: unknown }) => (edge.data as { kind?: string } | undefined)?.kind === 'link'

export const LABEL_MAX_WIDTH = 240
const LINK_FIELDS = ['linkedTaskId', 'linkedEventId', 'linkedNoteId', 'linkedDocId', 'linkedGoalId', 'linkedProjectId', 'linkedIdeaId', 'linkedBoardId']

// Emoji and wide glyphs take roughly two Latin characters of room.
const visualLength = (text: string) => {
  let length = 0
  for (const char of text) length += char.codePointAt(0)! > 0x2e7f ? 1.9 : 1
  return length
}

// Measured size when React Flow has one, otherwise an estimate from the content.
export function nodeSize(node: Node): Size {
  if (node.width && node.height) return { w: node.width, h: node.height }
  const data = (node.data ?? {}) as Record<string, unknown>
  switch (node.type) {
    case 'note':
      return { w: 320, h: 170 }
    case 'checklist':
      return { w: 290, h: 150 + 34 * (Array.isArray(data.items) ? data.items.length : 1) }
    case 'kanban':
      return { w: 560, h: 340 }
    case 'timeline':
      return { w: 460, h: 320 }
    case 'matrix':
      return { w: 560, h: 320 }
  }
  if (data.shape === 'circle') return { w: 124, h: 124 }
  const font = typeof data.fontSize === 'number' ? data.fontSize : 14
  const frame = nodeFrame(font)
  const textWidth = Math.max(1, visualLength(String(data.label ?? ''))) * font * 0.58
  const lines = Math.max(1, Math.ceil(textWidth / frame.maxLabel))
  const hasLinks = LINK_FIELDS.some(field => typeof data[field] === 'string' && data[field])
  const diamond = data.shape === 'diamond'
  return {
    w: Math.round(Math.max(140, Math.min(textWidth, frame.maxLabel) + (diamond ? 96 : 2 * (frame.padX + frame.border) + 2))),
    h: Math.round(lines * font * 1.4 + (diamond ? 80 : 2 * (frame.padY + frame.border) + 2) + (hasLinks ? 26 : 0)),
  }
}

// Padding, border and wrap width of a topic node. Ordinary sizes use fixed
// values; very large labels (hubs of big maps) scale them with the text.
export function nodeFrame(fontSize: number) {
  const big = fontSize > 24
  return {
    padX: big ? Math.round(fontSize * 0.7) : 16,
    padY: big ? Math.round(fontSize * 0.45) : 12,
    border: big ? Math.max(2, Math.round(fontSize / 14)) : 2,
    radius: big ? Math.round(fontSize * 0.6) : 12,
    maxLabel: Math.max(LABEL_MAX_WIDTH, fontSize * 17),
  }
}

export type Forest = { roots: string[]; children: Map<string, string[]>; parent: Map<string, string>; depth: Map<string, number> }

// Reads the hierarchy out of a free-form graph: a node's parent is the source
// of its first incoming branch edge. Cross-links are ignored, and a cycle is
// broken at whichever node is reached last, so every node lands in one tree.
export function buildForest(nodes: Node[], edges: Edge[]): Forest {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const parent = new Map<string, string>()
  const children = new Map<string, string[]>()
  for (const edge of edges) {
    if (isCrossLink(edge)) continue
    const source = String(edge.source)
    const target = String(edge.target)
    if (source === target || !byId.has(source) || !byId.has(target) || parent.has(target)) continue
    parent.set(target, source)
    if (!children.has(source)) children.set(source, [])
    children.get(source)!.push(target)
  }
  const orderOf = (id: string) => {
    const order = (byId.get(id)?.data as { order?: unknown } | undefined)?.order
    return typeof order === 'number' ? order : null
  }
  for (const list of children.values()) {
    if (list.every(id => orderOf(id) !== null)) list.sort((a, b) => orderOf(a)! - orderOf(b)!)
  }
  const depth = new Map<string, number>()
  const roots: string[] = []
  const walk = (root: string) => {
    depth.set(root, 0)
    const stack = [root]
    while (stack.length) {
      const id = stack.pop()!
      for (const kid of children.get(id) ?? []) {
        if (depth.has(kid)) continue
        depth.set(kid, depth.get(id)! + 1)
        stack.push(kid)
      }
    }
  }
  for (const node of nodes) {
    if (parent.has(node.id)) continue
    roots.push(node.id)
    walk(node.id)
  }
  // Whatever is left sits on a cycle: cut it loose from its parent and treat it as a root.
  for (const node of nodes) {
    if (depth.has(node.id)) continue
    const owner = parent.get(node.id)
    if (owner) children.set(owner, (children.get(owner) ?? []).filter(id => id !== node.id))
    parent.delete(node.id)
    roots.push(node.id)
    walk(node.id)
  }
  return { roots, children, parent, depth }
}

type Ctx = { size: (id: string) => Size; kids: (id: string) => string[] }

// --- Tidy tree, growing sideways. Two-sided for the classic mind-map look.
function layoutSideways(root: string, ctx: Ctx, twoSided: boolean): Map<string, Pt> {
  const GAP_X = 64
  const GAP_ROOT = 96
  const GAP_Y = 14
  const GROUP_PAD = 12
  const out = new Map<string, Pt>()
  const extent = new Map<string, number>()
  const measure = (id: string): number => {
    const kids = ctx.kids(id)
    let value = ctx.size(id).h
    if (kids.length) {
      let sum = GAP_Y * (kids.length - 1)
      for (const kid of kids) sum += measure(kid)
      value = Math.max(value, sum) + GROUP_PAD
    }
    extent.set(id, value)
    return value
  }
  const blockHeight = (ids: string[]) => ids.reduce((sum, id) => sum + extent.get(id)!, 0) + GAP_Y * Math.max(0, ids.length - 1)
  // `edge` is the side of the node that faces its parent; returns the node's centre y.
  const place = (id: string, edge: number, top: number, dir: 1 | -1): number => {
    const size = ctx.size(id)
    const kids = ctx.kids(id)
    let cy = top + extent.get(id)! / 2
    if (kids.length) {
      let cursor = top + (extent.get(id)! - blockHeight(kids)) / 2
      const far = edge + dir * (size.w + GAP_X)
      let first = 0
      let last = 0
      kids.forEach((kid, index) => {
        const y = place(kid, far, cursor, dir)
        if (index === 0) first = y
        last = y
        cursor += extent.get(kid)! + GAP_Y
      })
      cy = (first + last) / 2
    }
    out.set(id, { x: edge + (dir * size.w) / 2, y: cy })
    return cy
  }
  const kids = ctx.kids(root)
  kids.forEach(measure)
  const rootSize = ctx.size(root)
  out.set(root, { x: 0, y: 0 })
  const total = kids.reduce((sum, id) => sum + extent.get(id)!, 0)
  const right: string[] = []
  const left: string[] = []
  let filled = 0
  for (const kid of kids) {
    if (!twoSided || filled < total / 2) {
      right.push(kid)
      filled += extent.get(kid)!
    } else left.push(kid)
  }
  left.reverse() // reads clockwise: down the right side, back up the left
  const side = (ids: string[], dir: 1 | -1) => {
    let cursor = -blockHeight(ids) / 2
    for (const id of ids) {
      place(id, dir * (rootSize.w / 2 + GAP_ROOT), cursor, dir)
      cursor += extent.get(id)! + GAP_Y
    }
  }
  side(right, 1)
  side(left, -1)
  return out
}

// --- Tidy tree, growing downwards (org chart).
function layoutDownwards(root: string, ctx: Ctx): Map<string, Pt> {
  const GAP_X = 22
  const GAP_Y = 72
  const out = new Map<string, Pt>()
  const extent = new Map<string, number>()
  const measure = (id: string): number => {
    const kids = ctx.kids(id)
    let value = ctx.size(id).w
    if (kids.length) {
      let sum = GAP_X * (kids.length - 1)
      for (const kid of kids) sum += measure(kid)
      value = Math.max(value, sum)
    }
    extent.set(id, value)
    return value
  }
  const place = (id: string, top: number, left: number): number => {
    const size = ctx.size(id)
    const kids = ctx.kids(id)
    let cx = left + extent.get(id)! / 2
    if (kids.length) {
      const block = kids.reduce((sum, kid) => sum + extent.get(kid)!, 0) + GAP_X * (kids.length - 1)
      let cursor = left + (extent.get(id)! - block) / 2
      let first = 0
      let last = 0
      kids.forEach((kid, index) => {
        const x = place(kid, top + size.h + GAP_Y, cursor)
        if (index === 0) first = x
        last = x
        cursor += extent.get(kid)! + GAP_X
      })
      cx = (first + last) / 2
    }
    out.set(id, { x: cx, y: top + size.h / 2 })
    return cx
  }
  measure(root)
  place(root, 0, 0)
  return out
}

// --- Concentric rings: every subtree gets a wedge sized by its leaf count.
function layoutRadial(root: string, ctx: Ctx): Map<string, Pt> {
  const GAP = 18
  const weight = new Map<string, number>()
  const measure = (id: string): number => {
    const kids = ctx.kids(id)
    const value = kids.length ? kids.reduce((sum, kid) => sum + measure(kid), 0) : 1
    weight.set(id, value)
    return value
  }
  measure(root)
  const angle = new Map<string, number>()
  const span = new Map<string, number>()
  const levels: string[][] = []
  const assign = (id: string, from: number, to: number, depth: number) => {
    angle.set(id, (from + to) / 2)
    span.set(id, to - from)
    if (!levels[depth]) levels[depth] = []
    levels[depth].push(id)
    const kids = ctx.kids(id)
    const total = kids.reduce((sum, kid) => sum + weight.get(kid)!, 0)
    let cursor = from
    for (const kid of kids) {
      const share = ((to - from) * weight.get(kid)!) / total
      assign(kid, cursor, cursor + share, depth + 1)
      cursor += share
    }
  }
  assign(root, -Math.PI / 2, Math.PI * 1.5, 0)
  const radius: number[] = [0]
  for (let depth = 1; depth < levels.length; depth++) {
    const widest = (ids: string[]) => Math.max(...ids.map(id => ctx.size(id).w))
    let value = radius[depth - 1] + (widest(levels[depth - 1]) + widest(levels[depth])) / 2 + 56
    for (const id of levels[depth]) {
      const size = ctx.size(id)
      const theta = angle.get(id)!
      // Neighbours on a ring sit side by side at the top and bottom, stacked at the sides.
      const arc = Math.abs(Math.sin(theta)) * (size.w + GAP) + Math.abs(Math.cos(theta)) * (size.h + GAP)
      value = Math.max(value, arc / Math.min(span.get(id)!, Math.PI))
    }
    radius[depth] = value
  }
  const out = new Map<string, Pt>()
  levels.forEach((ids, depth) => {
    for (const id of ids) out.set(id, { x: Math.cos(angle.get(id)!) * radius[depth], y: Math.sin(angle.get(id)!) * radius[depth] })
  })
  return out
}

// --- Balloon clusters: each hub keeps its leaves in tight orbits and pushes
// its sub-hubs further out, fanning away from its own parent. Stays roughly
// round however large the map gets.
const CLUSTER_PAD = 12
const CLUSTER_FAN = Math.PI * 2 * 0.86
type ClusterInfo = { own: number; sub: number; rings: { r: number; ids: string[] }[]; branches: string[]; branchR: number; hole: number }

const reachOf = (ctx: Ctx, id: string) => {
  const size = ctx.size(id)
  return Math.hypot(size.w, size.h) / 2
}
const angleFor = (k: number, r: number) => 2 * Math.asin(Math.min(1, k / r))

// Smallest radius >= `from` at which circles of radii `ks` fit side by side inside `wedge`.
function fitRadius(ks: number[], wedge: number, from: number) {
  const fits = (r: number) => ks.reduce((sum, k) => sum + angleFor(k, r), 0) <= wedge
  if (fits(from)) return from
  let low = from
  let high = from * 2
  while (!fits(high)) high *= 2
  for (let step = 0; step < 30; step++) {
    const mid = (low + high) / 2
    if (fits(mid)) high = mid
    else low = mid
  }
  return high
}

function measureCluster(root: string, ctx: Ctx): Map<string, ClusterInfo> {
  const info = new Map<string, ClusterInfo>()
  const measure = (id: string, isRoot: boolean) => {
    const kids = ctx.kids(id)
    const leaves = kids.filter(kid => ctx.kids(kid).length === 0)
    const branches = kids.filter(kid => ctx.kids(kid).length > 0)
    for (const kid of branches) measure(kid, false)
    const own = reachOf(ctx, id)
    const wedge = isRoot ? Math.PI * 2 : CLUSTER_FAN
    let rings: ClusterInfo['rings'] = []
    let outer = own
    let hole = 0
    if (leaves.length) {
      const ks = leaves.map(leaf => reachOf(ctx, leaf) + CLUSTER_PAD / 2)
      const kmax = Math.max(...ks)
      const first = own + 26 + kmax
      // Option one: a single orbit wide enough for every leaf.
      const single = fitRadius(ks, wedge, first)
      // Option two: tight orbits filled one after another.
      const stacked: ClusterInfo['rings'] = []
      let index = 0
      let r = first
      while (index < leaves.length) {
        const ids: string[] = []
        let used = 0
        while (index < leaves.length) {
          const a = angleFor(ks[index], r)
          if (ids.length && used + a > wedge) break
          used += a
          ids.push(leaves[index++])
        }
        stacked.push({ r, ids })
        r += kmax * 2 + CLUSTER_PAD
      }
      rings = stacked.length > 1 && stacked[stacked.length - 1].r < single ? stacked : [{ r: single, ids: leaves }]
      outer = rings[rings.length - 1].r + kmax
      hole = rings[0].r - kmax
    }
    let branchR = 0
    let sub = outer
    if (branches.length) {
      const ks = branches.map(kid => info.get(kid)!.sub + CLUSTER_PAD)
      const kmax = Math.max(...ks)
      branchR = fitRadius(ks, wedge, outer + kmax + 34)
      sub = branchR + kmax
      if (!leaves.length) hole = branchR - kmax
    }
    info.set(id, { own, sub, rings, branches, branchR, hole })
  }
  measure(root, true)
  return info
}

function layoutCluster(root: string, ctx: Ctx): Map<string, Pt> {
  const info = measureCluster(root, ctx)
  const out = new Map<string, Pt>()
  const place = (id: string, cx: number, cy: number, facing: number, isRoot: boolean) => {
    out.set(id, { x: cx, y: cy })
    const data = info.get(id)
    if (!data) return
    // Lays `ids` along an arc of radius r, each taking its own angular width.
    const arc = (ids: string[], widths: number[], stagger: number, each: (id: string, theta: number) => void) => {
      const total = widths.reduce((sum, width) => sum + width, 0)
      const used = isRoot ? Math.PI * 2 : Math.min(CLUSTER_FAN, total * 1.2 + 0.1)
      const scale = total > 0 ? used / total : 1
      let cursor = isRoot ? -Math.PI / 2 - (widths[0] * scale) / 2 + stagger : facing - used / 2
      ids.forEach((kid, index) => {
        const width = widths[index] * scale
        each(kid, cursor + width / 2)
        cursor += width
      })
    }
    data.rings.forEach((ring, index) => {
      const widths = ring.ids.map(kid => angleFor(reachOf(ctx, kid) + CLUSTER_PAD / 2, ring.r))
      arc(ring.ids, widths, index % 2 ? Math.PI / Math.max(1, ring.ids.length) : 0, (kid, theta) =>
        out.set(kid, { x: cx + Math.cos(theta) * ring.r, y: cy + Math.sin(theta) * ring.r })
      )
    })
    if (data.branches.length) {
      const widths = data.branches.map(kid => angleFor(info.get(kid)!.sub + CLUSTER_PAD, data.branchR))
      arc(data.branches, widths, 0, (kid, theta) => place(kid, cx + Math.cos(theta) * data.branchR, cy + Math.sin(theta) * data.branchR, theta, false))
    }
  }
  place(root, 0, 0, -Math.PI / 2, true)
  return out
}

// In a cluster layout every hub sits in an empty circle ringed by its
// children. Returns how far each hub's own box could reach (centre to corner)
// and still fit that circle, so big maps can size hub labels to be readable
// from far out. Leaves are not included.
export function clusterRoom(nodes: Node[], edges: Edge[]): Map<string, { room: number; reach: number }> {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const forest = buildForest(nodes, edges)
  const none: string[] = []
  const sizes = new Map<string, Size>()
  const ctx: Ctx = {
    size: id => {
      if (!sizes.has(id)) sizes.set(id, nodeSize(byId.get(id)!))
      return sizes.get(id)!
    },
    kids: id => forest.children.get(id) ?? none,
  }
  const out = new Map<string, { room: number; reach: number }>()
  for (const root of forest.roots) {
    for (const [id, data] of measureCluster(root, ctx)) if (data.hole > 0) out.set(id, { room: data.hole - 26, reach: data.own })
  }
  return out
}

function layoutOne(root: string, style: LayoutStyle, ctx: Ctx): Map<string, Pt> {
  switch (style) {
    case 'tree':
      return layoutSideways(root, ctx, false)
    case 'org':
      return layoutDownwards(root, ctx)
    case 'radial':
      return layoutRadial(root, ctx)
    case 'cluster':
      return layoutCluster(root, ctx)
    default:
      return layoutSideways(root, ctx, true)
  }
}

export type LayoutOptions = {
  // Arrange only this node's branch and leave the rest of the map alone.
  rootId?: string
}

// Returns a top-left position for every node the layout moved. The main root
// (or `rootId`) stays where it is so the map does not jump on screen.
// Collapsed nodes are treated as leaves; their hidden branches travel with them.
export function layoutGraph(nodes: Node[], edges: Edge[], style: LayoutStyle, options: LayoutOptions = {}): Map<string, Pt> {
  const result = new Map<string, Pt>()
  if (!nodes.length) return result
  const byId = new Map(nodes.map(node => [node.id, node]))
  const forest = buildForest(nodes, edges)
  const sizes = new Map<string, Size>()
  const size = (id: string) => {
    let value = sizes.get(id)
    if (!value) {
      value = nodeSize(byId.get(id)!)
      sizes.set(id, value)
    }
    return value
  }
  const isCollapsed = (id: string) => Boolean((byId.get(id)?.data as { collapsed?: boolean } | undefined)?.collapsed)
  const none: string[] = []
  const ctx: Ctx = { size, kids: id => (isCollapsed(id) ? none : (forest.children.get(id) ?? none)) }

  const toTopLeft = (centres: Map<string, Pt>, dx: number, dy: number) => {
    for (const [id, centre] of centres) {
      const s = size(id)
      result.set(id, { x: Math.round(centre.x - s.w / 2 + dx), y: Math.round(centre.y - s.h / 2 + dy) })
    }
  }
  const bounds = (centres: Map<string, Pt>) => {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const [id, centre] of centres) {
      const s = size(id)
      minX = Math.min(minX, centre.x - s.w / 2)
      minY = Math.min(minY, centre.y - s.h / 2)
      maxX = Math.max(maxX, centre.x + s.w / 2)
      maxY = Math.max(maxY, centre.y + s.h / 2)
    }
    return { minX, minY, maxX, maxY }
  }

  if (options.rootId && byId.has(options.rootId)) {
    const centres = layoutOne(options.rootId, style, ctx)
    const anchor = byId.get(options.rootId)!
    const centre = centres.get(options.rootId)!
    const s = size(options.rootId)
    toTopLeft(centres, anchor.position.x + s.w / 2 - centre.x, anchor.position.y + s.h / 2 - centre.y)
  } else {
    const subtreeCount = (root: string) => {
      let count = 0
      const stack = [root]
      while (stack.length) {
        count++
        stack.push(...(forest.children.get(stack.pop()!) ?? none))
      }
      return count
    }
    // The biggest tree is the map; anything else is packed in rows underneath it.
    const roots = [...forest.roots]
    const counts = new Map(roots.map(root => [root, subtreeCount(root)]))
    const main = roots.reduce((best, root) => (counts.get(root)! > counts.get(best)! ? root : best), roots[0])
    const mainCentres = layoutOne(main, style, ctx)
    const anchor = byId.get(main)!
    const centre = mainCentres.get(main)!
    const s = size(main)
    const dx = anchor.position.x + s.w / 2 - centre.x
    const dy = anchor.position.y + s.h / 2 - centre.y
    toTopLeft(mainCentres, dx, dy)
    const box = bounds(mainCentres)
    const rowLimit = Math.max(box.maxX - box.minX, 1600)
    let cursorX = box.minX + dx
    let cursorY = box.maxY + dy + 140
    let rowHeight = 0
    for (const root of roots) {
      if (root === main) continue
      const centres = layoutOne(root, style, ctx)
      const b = bounds(centres)
      const width = b.maxX - b.minX
      const height = b.maxY - b.minY
      if (cursorX + width > box.minX + dx + rowLimit && rowHeight > 0) {
        cursorX = box.minX + dx
        cursorY += rowHeight + 60
        rowHeight = 0
      }
      toTopLeft(centres, cursorX - b.minX, cursorY - b.minY)
      cursorX += width + 60
      rowHeight = Math.max(rowHeight, height)
    }
  }

  // Hidden branches follow the collapsed node they belong to.
  for (const node of nodes) {
    if (!isCollapsed(node.id)) continue
    const moved = result.get(node.id)
    if (!moved) continue
    const dx = moved.x - node.position.x
    const dy = moved.y - node.position.y
    const stack = [...(forest.children.get(node.id) ?? none)]
    while (stack.length) {
      const id = stack.pop()!
      if (result.has(id)) continue
      const hidden = byId.get(id)!
      result.set(id, { x: hidden.position.x + dx, y: hidden.position.y + dy })
      stack.push(...(forest.children.get(id) ?? none))
    }
  }
  return result
}

// Convenience: the same nodes with the layout applied.
export function applyLayout<N extends Node>(nodes: N[], edges: Edge[], style: LayoutStyle, options: LayoutOptions = {}): N[] {
  const positions = layoutGraph(nodes, edges, style, options)
  return nodes.map(node => (positions.has(node.id) ? { ...node, position: positions.get(node.id)! } : node))
}

// The layout a map was last arranged with, remembered on its root node.
export function rememberedLayout(nodes: Node[], edges: Edge[]): LayoutStyle {
  const forest = buildForest(nodes, edges)
  for (const root of forest.roots) {
    const value = (nodes.find(node => node.id === root)?.data as { layout?: unknown } | undefined)?.layout
    if (isLayoutStyle(value)) return value
  }
  return 'mindmap'
}
