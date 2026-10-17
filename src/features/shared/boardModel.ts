import * as Y from 'yjs'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type GraphNode = {
  id: string
  type?: string
  position: { x: number; y: number }
  data: Record<string, Json>
}
export type GraphEdge = { id: string; source: string; target: string; label?: string }
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] }
export const LOCAL_EDIT = 'atlas-local-edit'
export function toShared(value: Json): Json | Y.Map<unknown> | Y.Array<unknown> | Y.Text {
  if (typeof value === 'string') return new Y.Text(value)
  if (Array.isArray(value)) {
    const a = new Y.Array()
    a.push(value.map(toShared))
    return a
  }
  if (value && typeof value === 'object') {
    const m = new Y.Map()
    Object.entries(value).forEach(([k, v]) => m.set(k, toShared(v)))
    return m
  }
  return value
}
export function plain(value: unknown): Json {
  return value instanceof Y.AbstractType ? (value.toJSON() as Json) : (value as Json)
}
// Apply the smallest text splice. Concurrent insertions merge in Y.Text.
export function editText(text: Y.Text, next: string) {
  const previous = text.toString()
  let start = 0
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++
  let end = 0
  while (
    end < previous.length - start &&
    end < next.length - start &&
    previous[previous.length - 1 - end] === next[next.length - 1 - end]
  )
    end++
  text.doc?.transact(() => {
    if (previous.length - start - end) text.delete(start, previous.length - start - end)
    if (next.length - start - end) text.insert(start, next.slice(start, next.length - end))
  }, LOCAL_EDIT)
}
export function seedGraph(doc: Y.Doc, graph: Graph) {
  doc.transact(() => {
    for (const node of graph.nodes)
      doc.getMap('nodes').set(node.id, toShared(node as unknown as Json))
    for (const edge of graph.edges)
      doc.getMap('edges').set(edge.id, toShared(edge as unknown as Json))
  })
}
export function readGraph(doc: Y.Doc): Graph {
  const nodes = [...doc.getMap('nodes').values()].map(v => plain(v) as unknown as GraphNode)
  const ids = new Set(nodes.map(n => n.id))
  const edges = [...doc.getMap('edges').values()]
    .map(v => plain(v) as unknown as GraphEdge)
    .filter(e => ids.has(e.source) && ids.has(e.target))
  return { nodes, edges }
}
export function removeNodes(doc: Y.Doc, ids: string[]) {
  doc.transact(() => {
    ids.forEach(id => doc.getMap('nodes').delete(id))
    doc.getMap('edges').forEach((value, id) => {
      const edge = plain(value) as unknown as GraphEdge
      if (ids.includes(edge.source) || ids.includes(edge.target)) doc.getMap('edges').delete(id)
    })
  }, LOCAL_EDIT)
}
const privateKey =
  /^(linked.*|.*(?:Task|Note|Doc|Goal|Event|Board)Ids?|workspaceId|areaId|listId|nodeId|dependencyIds|backlinks)$/i
export function prepareCopy(graph: Graph): { graph: Graph; removed: number } {
  let removed = 0
  const clean = (value: Json): Json => {
    if (Array.isArray(value)) return value.map(clean)
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => {
            if (privateKey.test(key)) {
              removed++
              return false
            }
            return true
          })
          .map(([key, v]) => [key, clean(v)])
      )
    if (typeof value === 'string')
      return value
        .replace(/\[\[[^\]]+\]\]/g, match => {
          removed++
          return match.slice(2, -2)
        })
        .replace(
          /href\s*=\s*["'][^"']*#\/?(?:mind|notes|docs|tasks|goals|calendar)[^"']*["']/gi,
          () => {
            removed++
            return ''
          }
        )
    return value
  }
  return {
    graph: {
      nodes: graph.nodes.map(n => ({
        id: n.id,
        type: n.type || 'editable',
        position: n.position,
        data: clean(n.data) as Record<string, Json>,
      })),
      edges: graph.edges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
        ...(typeof e.label === 'string' ? { label: e.label } : {}),
      })),
    },
    removed,
  }
}
// A state vector alone misses deletes. Include the delete set in durable-save receipts.
export function stateStamp(doc: Y.Doc) {
  const update = Y.decodeUpdate(Y.encodeStateAsUpdate(doc))
  return JSON.stringify({
    clocks: [...Y.decodeStateVector(Y.encodeStateVector(doc))].sort((a, b) => a[0] - b[0]),
    deletes: [...update.ds.clients]
      .sort((a, b) => a[0] - b[0])
      .map(([id, ranges]) => [id, ranges.map(r => [r.clock, r.len])]),
  })
}
