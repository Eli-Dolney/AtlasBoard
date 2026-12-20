// Outline <-> mind map conversion, plus Markdown and OPML text formats.
// The outline is a tree of items; the map is nodes + edges. Items keep node
// ids so editing the outline changes the map in place.

export type OutlineItem = { id?: string; text: string; children: OutlineItem[] }

// Structural view of a React Flow node; `data` is whatever the node type stores.
type GraphNode = { id: string; position: { x: number; y: number }; type?: string; data?: unknown }
const dataOf = (node: GraphNode) => (node.data ?? {}) as Record<string, unknown>
type GraphEdge = { id: string; source: string; target: string; data?: unknown }
const isCrossLink = (edge: GraphEdge) => (edge.data as { kind?: string } | undefined)?.kind === 'link'

// ---------- Text formats ----------
const stripHtml = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()

// Accepts "- item", "* item", "1. item", plain indented lines, and Markdown
// headings (# = top level, ## = one deeper). Indent unit is detected.
export function parseOutlineText(text: string): OutlineItem[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  type Row = { depth: number; text: string }
  const rows: Row[] = []
  const indents: number[] = []
  const raw: { indent: number; heading: number | null; text: string }[] = []
  for (const line of lines) {
    if (!line.trim()) continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line.trim())
    if (heading) {
      raw.push({ indent: 0, heading: heading[1].length, text: heading[2].trim() })
      continue
    }
    const match = /^(\s*)(?:[-*+•]\s+|\d+[.)]\s+)?(.*)$/.exec(line)
    if (!match) continue
    const indent = match[1].replace(/\t/g, '  ').length
    const body = match[2].replace(/^\[[ xX]\]\s*/, '').trim()
    if (!body) continue
    if (indent > 0) indents.push(indent)
    raw.push({ indent, heading: null, text: body })
  }
  const unit = indents.length ? Math.max(1, Math.min(...indents)) : 2
  let headingDepth = -1 // depth of the most recent heading, -1 when none
  for (const row of raw) {
    if (row.heading !== null) {
      headingDepth = row.heading - 1
      rows.push({ depth: headingDepth, text: row.text })
    } else {
      rows.push({ depth: headingDepth + 1 + Math.round(row.indent / unit), text: row.text })
    }
  }
  const roots: OutlineItem[] = []
  const stack: { depth: number; item: OutlineItem }[] = []
  for (const row of rows) {
    const item: OutlineItem = { text: row.text, children: [] }
    while (stack.length && stack[stack.length - 1].depth >= row.depth) stack.pop()
    if (!stack.length) roots.push(item)
    else stack[stack.length - 1].item.children.push(item)
    stack.push({ depth: stack.length ? Math.min(row.depth, stack[stack.length - 1].depth + 1) : 0, item })
  }
  return roots
}

const displayText = (item: OutlineItem) => item.text.replace(/\s+/g, ' ').trim() || 'Untitled'

export function serializeMarkdown(items: OutlineItem[], depth = 0): string {
  return items
    .map(item => `${'  '.repeat(depth)}- ${displayText(item)}` + (item.children.length ? `\n${serializeMarkdown(item.children, depth + 1)}` : ''))
    .join('\n')
}

const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function serializeOpml(items: OutlineItem[], title = 'Outline'): string {
  const body = (list: OutlineItem[], depth: number): string =>
    list
      .map(item => {
        const pad = '  '.repeat(depth)
        const attrs = `text="${escapeXml(displayText(item))}"`
        return item.children.length ? `${pad}<outline ${attrs}>\n${body(item.children, depth + 1)}\n${pad}</outline>` : `${pad}<outline ${attrs}/>`
      })
      .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head>\n    <title>${escapeXml(title)}</title>\n  </head>\n  <body>\n${body(items, 2)}\n  </body>\n</opml>\n`
}

export function parseOpml(xml: string): OutlineItem[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  if (doc.querySelector('parsererror')) throw new Error('That file is not valid OPML.')
  const walk = (element: Element): OutlineItem[] =>
    Array.from(element.children)
      .filter(child => child.tagName.toLowerCase() === 'outline')
      .map(child => ({
        text: (child.getAttribute('text') ?? child.getAttribute('title') ?? '').trim() || 'Untitled',
        children: walk(child),
      }))
  const body = doc.querySelector('body') ?? doc.documentElement
  return walk(body)
}

export const looksLikeOpml = (text: string) => /<opml[\s>]/i.test(text)

export function parseOutlineFile(name: string, text: string): OutlineItem[] {
  return name.toLowerCase().endsWith('.opml') || looksLikeOpml(text) ? parseOpml(text) : parseOutlineText(text)
}

// ---------- Graph <-> outline ----------
// Raw text of a node; empty when the node has no label yet (exports print
// "Untitled"). Labels are returned untrimmed: the outliner shows them in a
// controlled input, and trimming there would eat the space you just typed.
export function nodeText(node: GraphNode): string {
  const data = dataOf(node)
  if (typeof data.label === 'string') return data.label
  if (typeof data.text === 'string' && data.text.trim()) return stripHtml(data.text)
  return node.type && node.type !== 'editable' ? node.type[0].toUpperCase() + node.type.slice(1) : ''
}

const byOrder = (nodes: Map<string, GraphNode>) => (a: string, b: string) => {
  const na = nodes.get(a)!
  const nb = nodes.get(b)!
  const oa = typeof dataOf(na).order === 'number' ? (dataOf(na).order as number) : null
  const ob = typeof dataOf(nb).order === 'number' ? (dataOf(nb).order as number) : null
  if (oa !== null && ob !== null && oa !== ob) return oa - ob
  if (oa !== null && ob === null) return -1
  if (oa === null && ob !== null) return 1
  return na.position.y - nb.position.y || na.position.x - nb.position.x
}

// Each node's tree parent is the source of its first incoming edge; any other
// incoming edges, and edges marked as links, are cross-links that outline
// edits leave alone.
export function treeEdges(nodes: GraphNode[], edges: GraphEdge[]) {
  const ids = new Set(nodes.map(n => n.id))
  const parentEdge = new Map<string, GraphEdge>()
  for (const edge of edges) {
    if (isCrossLink(edge) || !ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target) continue
    if (!parentEdge.has(edge.target)) parentEdge.set(edge.target, edge)
  }
  return parentEdge
}

export function graphToOutline(nodes: GraphNode[], edges: GraphEdge[]): OutlineItem[] {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const parentEdge = treeEdges(nodes, edges)
  const children = new Map<string, string[]>()
  for (const [child, edge] of parentEdge) {
    if (!children.has(edge.source)) children.set(edge.source, [])
    children.get(edge.source)!.push(child)
  }
  const sort = byOrder(byId)
  const seen = new Set<string>()
  const build = (id: string): OutlineItem | null => {
    if (seen.has(id)) return null
    seen.add(id)
    const kids = [...(children.get(id) ?? [])].sort(sort)
    return { id, text: nodeText(byId.get(id)!), children: kids.map(build).filter((k): k is OutlineItem => !!k) }
  }
  const roots = nodes
    .filter(n => !parentEdge.has(n.id))
    .map(n => n.id)
    .sort(sort)
  const items = roots.map(build).filter((r): r is OutlineItem => !!r)
  // Anything left (cycles) becomes a root so nothing disappears.
  for (const node of nodes) if (!seen.has(node.id)) {
    const item = build(node.id)
    if (item) items.push(item)
  }
  return items
}

export type GraphFactories<N extends GraphNode, E extends GraphEdge> = {
  makeNode: (id: string | undefined, text: string, position: { x: number; y: number }) => N
  makeEdge: (source: string, target: string) => E
}

export type OutlineApplyResult<N, E> = { nodes: N[]; edges: E[]; created: string[]; removed: string[] }

// Rebuilds the map from an outline: existing nodes are kept (position, type,
// colours, links) with their text and order updated; new items get nodes next
// to their parent; nodes missing from the outline are removed; tree edges are
// rebuilt and cross-links between surviving nodes are preserved.
export function outlineToGraph<N extends GraphNode, E extends GraphEdge>(
  items: OutlineItem[],
  existing: { nodes: N[]; edges: E[] },
  factories: GraphFactories<N, E>
): OutlineApplyResult<N, E> {
  const byId = new Map(existing.nodes.map(n => [n.id, n]))
  const oldTree = treeEdges(existing.nodes, existing.edges)
  const oldTreeIds = new Set([...oldTree.values()].map(e => e.id))
  const nodes: N[] = []
  const edges: E[] = []
  const created: string[] = []
  const kept = new Set<string>()
  const rootsBox = existing.nodes.reduce((max, n) => Math.max(max, n.position.y), -Infinity)

  const place = (parent: N | null, index: number, count: number): { x: number; y: number } =>
    parent
      ? { x: parent.position.x + 260, y: parent.position.y + (index - (count - 1) / 2) * 90 }
      : { x: index * 320, y: Number.isFinite(rootsBox) ? rootsBox + 220 : 0 }

  const visit = (list: OutlineItem[], parent: N | null) => {
    list.forEach((item, index) => {
      const text = item.text.trim()
      const existingNode = item.id ? byId.get(item.id) : undefined
      let node: N
      if (existingNode && !kept.has(existingNode.id)) {
        const data: Record<string, unknown> = { ...dataOf(existingNode), order: index }
        if (nodeText(existingNode) !== text || typeof data.label === 'string' || existingNode.type === 'editable' || !existingNode.type) data.label = text
        node = { ...existingNode, data } as N
      } else {
        node = factories.makeNode(item.id, text, place(parent, index, list.length))
        node = { ...node, data: { ...dataOf(node), order: index } } as N
        created.push(node.id)
      }
      kept.add(node.id)
      nodes.push(node)
      if (parent) {
        const reuse = existing.edges.find(e => e.source === parent.id && e.target === node.id)
        edges.push(reuse ?? factories.makeEdge(parent.id, node.id))
      }
      visit(item.children, node)
    })
  }
  visit(items, null)

  // Cross-links (non-tree edges) between surviving nodes stay.
  for (const edge of existing.edges) {
    if (oldTreeIds.has(edge.id)) continue
    if (!kept.has(edge.source) || !kept.has(edge.target)) continue
    if (edges.some(e => e.id === edge.id || (e.source === edge.source && e.target === edge.target))) continue
    edges.push(edge)
  }
  const removed = existing.nodes.filter(n => !kept.has(n.id)).map(n => n.id)
  return { nodes, edges, created, removed }
}

// ---------- Flattened rows for the outliner ----------
export type OutlineRow = { id: string; text: string; depth: number; parentId: string | null; index: number; hasChildren: boolean }

export function flattenOutline(items: OutlineItem[], depth = 0, parentId: string | null = null): OutlineRow[] {
  return items.flatMap((item, index) => [
    { id: item.id ?? '', text: item.text, depth, parentId, index, hasChildren: item.children.length > 0 },
    ...flattenOutline(item.children, depth + 1, item.id ?? null),
  ])
}

export const countItems = (items: OutlineItem[]): number => items.reduce((n, item) => n + 1 + countItems(item.children), 0)
