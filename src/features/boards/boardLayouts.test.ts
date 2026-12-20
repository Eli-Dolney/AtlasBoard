import { describe, expect, it } from 'vitest'
import type { Edge, Node } from '@reactflow/core'
import { LAYOUT_STYLES, applyLayout, buildForest, layoutGraph, nodeSize, rememberedLayout } from './boardLayouts'

const node = (id: string, label = id, extra: Record<string, unknown> = {}): Node => ({ id, position: { x: 0, y: 0 }, type: 'editable', data: { label, ...extra } })
const edge = (source: string, target: string, data?: Record<string, unknown>): Edge => ({ id: `${source}-${target}`, source, target, data })

// A tree with `fan` children per node, `depth` levels deep.
function tree(fan: number, depth: number) {
  const nodes: Node[] = [node('r', 'Root')]
  const edges: Edge[] = []
  const grow = (parent: string, level: number) => {
    if (level === depth) return
    for (let i = 0; i < fan; i++) {
      const id = `${parent}.${i}`
      nodes.push(node(id, `Topic ${id} with a label`))
      edges.push(edge(parent, id))
      grow(id, level + 1)
    }
  }
  grow('r', 0)
  return { nodes, edges }
}

function overlaps(nodes: Node[]) {
  const boxes = nodes.map(n => ({ id: n.id, x: n.position.x, y: n.position.y, ...nodeSize(n) }))
  boxes.sort((a, b) => a.x - b.x)
  const hits: string[] = []
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length && boxes[j].x < boxes[i].x + boxes[i].w - 1; j++) {
      const a = boxes[i]
      const b = boxes[j]
      if (a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) hits.push(`${a.id}/${b.id}`)
    }
  }
  return hits
}

describe('forest', () => {
  it('ignores cross-links and breaks cycles so every node belongs to one tree', () => {
    const nodes = ['a', 'b', 'c', 'x', 'y'].map(id => node(id))
    const edges = [edge('a', 'b'), edge('c', 'b', { kind: 'link' }), edge('x', 'y'), edge('y', 'x')]
    const forest = buildForest(nodes, edges)
    expect(forest.parent.get('b')).toBe('a')
    expect(forest.roots).toContain('c')
    expect([...forest.depth.keys()].sort()).toEqual(['a', 'b', 'c', 'x', 'y'])
    expect(forest.roots.filter(id => id === 'x' || id === 'y')).toHaveLength(1)
  })

  it('orders children by their outline order', () => {
    const nodes = [node('r'), node('b', 'b', { order: 1 }), node('a', 'a', { order: 0 })]
    expect(buildForest(nodes, [edge('r', 'b'), edge('r', 'a')]).children.get('r')).toEqual(['a', 'b'])
  })
})

describe('layouts', () => {
  const sample = tree(4, 3) // 85 nodes

  it.each(LAYOUT_STYLES.map(style => style.id))('%s places every node without overlap', style => {
    const laidOut = applyLayout(sample.nodes, sample.edges, style)
    expect(laidOut.every(n => Number.isFinite(n.position.x) && Number.isFinite(n.position.y))).toBe(true)
    expect(overlaps(laidOut)).toEqual([])
  })

  it('mind map puts branches on both sides of the centre', () => {
    const laidOut = applyLayout(sample.nodes, sample.edges, 'mindmap')
    const root = laidOut.find(n => n.id === 'r')!
    const sides = ['r.0', 'r.1', 'r.2', 'r.3'].map(id => Math.sign(laidOut.find(n => n.id === id)!.position.x - root.position.x))
    expect(sides.filter(side => side > 0)).toHaveLength(2)
    expect(sides.filter(side => side < 0)).toHaveLength(2)
  })

  it('keeps the root where it is', () => {
    const moved = sample.nodes.map(n => (n.id === 'r' ? { ...n, position: { x: 500, y: -300 } } : n))
    expect(applyLayout(moved, sample.edges, 'tree').find(n => n.id === 'r')!.position).toEqual({ x: 500, y: -300 })
  })

  it('treats a collapsed branch as a leaf and moves its hidden nodes with it', () => {
    const nodes = sample.nodes.map(n => (n.id === 'r.0' ? { ...n, data: { ...n.data, collapsed: true } } : n))
    const open = applyLayout(sample.nodes, sample.edges, 'tree')
    const closed = applyLayout(nodes, sample.edges, 'tree')
    const height = (list: Node[]) => Math.max(...list.filter(n => !n.id.startsWith('r.0.')).map(n => n.position.y)) - Math.min(...list.filter(n => !n.id.startsWith('r.0.')).map(n => n.position.y))
    expect(height(closed)).toBeLessThan(height(open))
    const hub = closed.find(n => n.id === 'r.0')!
    expect(closed.find(n => n.id === 'r.0.0')!.position).toEqual(hub.position)
  })

  it('arranges only one branch when asked', () => {
    const positions = layoutGraph(sample.nodes, sample.edges, 'tree', { rootId: 'r.1' })
    expect(positions.has('r')).toBe(false)
    expect(positions.has('r.0')).toBe(false)
    expect(positions.has('r.1.2.3')).toBe(true)
  })

  it('packs separate trees and loose nodes clear of the main map', () => {
    const nodes = [...sample.nodes, node('loose'), node('other'), node('other.kid')]
    const laidOut = applyLayout(nodes, [...sample.edges, edge('other', 'other.kid')], 'mindmap')
    expect(overlaps(laidOut)).toEqual([])
  })

  it('remembers the layout stored on the root', () => {
    const nodes = sample.nodes.map(n => (n.id === 'r' ? { ...n, data: { ...n.data, layout: 'cluster' } } : n))
    expect(rememberedLayout(nodes, sample.edges)).toBe('cluster')
    expect(rememberedLayout(sample.nodes, sample.edges)).toBe('mindmap')
  })

  it.each(LAYOUT_STYLES.map(style => style.id))('%s arranges a 3,000-node map quickly', style => {
    const big = tree(5, 5).nodes.length > 3000 ? tree(5, 5) : tree(6, 5)
    const started = performance.now()
    const positions = layoutGraph(big.nodes, big.edges, style)
    expect(positions.size).toBe(big.nodes.length)
    expect(performance.now() - started).toBeLessThan(1500)
  })
})
