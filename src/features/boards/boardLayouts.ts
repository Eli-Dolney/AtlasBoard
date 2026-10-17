import type { Edge, Node } from '@reactflow/core'
import type { useNodesState } from '@reactflow/core'
import type { NodeData } from './boardTypes'

// Pure layout helpers for the mind-map canvas.
export function radialLayout(rootId: string, nodes: Node[], edges: Edge[]): Node[] {
	const childrenMap = new Map<string, string[]>()
	for (const e of edges) {
		if (!childrenMap.has(e.source as string)) childrenMap.set(e.source as string, [])
		childrenMap.get(e.source as string)!.push(e.target as string)
	}
	const center = { x: 0, y: 0 }
	const placed = new Map<string, { x: number; y: number }>()
	placed.set(rootId, center)
	const walk = (id: string, radius: number) => {
		const kids = childrenMap.get(id) ?? []
		const angleStep = (Math.PI * 2) / Math.max(kids.length, 1)
		kids.forEach((kid, i) => {
			const angle = i * angleStep
			const pos = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius }
			placed.set(kid, pos)
			walk(kid, radius * 1.2)
		})
	}
  walk(rootId, 450) // Increased radius for better spacing
  return nodes.map(n => (placed.has(n.id) ? { ...n, position: placed.get(n.id)! } : n))
}

export // move tidyLayout definition here (before insertTemplate)
const tidyLayout = (function () {
  return function (
    this: void,
    nodes: Node[],
    edges: Edge[],
    setNodes: ReturnType<typeof useNodesState<NodeData>>[1]
  ) {
    const incoming = new Set(edges.map(e => e.target as string))
    const root = nodes.find(n => !incoming.has(n.id)) ?? nodes[0]
		if (!root) return
		const laidOut = radialLayout(root.id, nodes, edges)
    setNodes(cur =>
      cur.map(n => {
        const next = laidOut.find(x => x.id === n.id)
				return next ? { ...n, position: next.position } : n
      })
		)
	}
})()

export // --- layout functions (moved before insertTemplate to avoid dependency issues)
const hierarchicalLayout = (function () {
  return function (rootId: string, allNodes: Node[], allEdges: Edge[]) {
    const children = new Map<string, string[]>()
    const parents = new Map<string, string>()
    for (const e of allEdges) {
      const s = String(e.source)
      const t = String(e.target)
      if (!children.has(s)) children.set(s, [])
      children.get(s)!.push(t)
      parents.set(t, s)
    }
    const depth = new Map<string, number>()
    const layers: Map<number, string[]> = new Map()
    const q: string[] = [rootId]
    depth.set(rootId, 0)
    while (q.length) {
      const cur = q.shift() as string
      const d = depth.get(cur) as number
      if (!layers.has(d)) layers.set(d, [])
      layers.get(d)!.push(cur)
      for (const k of children.get(cur) ?? []) {
        if (!depth.has(k)) {
          depth.set(k, d + 1)
          q.push(k)
        }
      }
    }
    const xStep = 450 // Increased horizontal spacing
    const yStep = 200 // Increased vertical spacing
    const positioned = new Map<string, { x: number; y: number }>()
    const maxLayer = Math.max(...Array.from(layers.keys()))
    for (let d = 0; d <= maxLayer; d++) {
      const ids = layers.get(d) ?? []
      const totalHeight = (ids.length - 1) * yStep
      ids.forEach((id, i) => {
        const x = d * xStep
        const y = -totalHeight / 2 + i * yStep
        positioned.set(id, { x, y })
      })
    }
    return allNodes.map(n => (positioned.has(n.id) ? { ...n, position: positioned.get(n.id)! } : n))
  }
})()
