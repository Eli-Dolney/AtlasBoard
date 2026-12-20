import { describe, expect, it } from 'vitest'
import { buildTemplateGraph } from '../boards/mindmapTemplates'
import { ForceSim, type SimLink } from './forceSim'
import { buildConnectionsGraph } from './graphModel'

const link = (source: number, target: number): SimLink => ({ source, target, distance: 30, weight: 1 })
const distance = (sim: ForceSim, a: number, b: number) => Math.hypot(sim.x[a] - sim.x[b], sim.y[a] - sim.y[b])

describe('force simulation', () => {
  it('pulls linked nodes to their rest length and pushes unlinked ones apart', () => {
    const sim = new ForceSim([0, 300, 1, 2], [0, 0, 1, 2], [link(0, 1)])
    sim.run(2000, 400)
    expect(sim.settled).toBe(true)
    expect(distance(sim, 0, 1)).toBeGreaterThan(20)
    expect(distance(sim, 0, 1)).toBeLessThan(90)
    // Nodes 2 and 3 started almost on top of node 0.
    expect(distance(sim, 0, 2)).toBeGreaterThan(15)
    expect(distance(sim, 2, 3)).toBeGreaterThan(15)
  })

  it('separates nodes that start in exactly the same place', () => {
    const sim = new ForceSim(new Array(50).fill(0), new Array(50).fill(0), [])
    sim.run(2000, 300)
    for (let i = 0; i < 50; i++) expect(Number.isFinite(sim.x[i]) && Number.isFinite(sim.y[i])).toBe(true)
    let closest = Infinity
    for (let i = 0; i < 50; i++) for (let j = i + 1; j < 50; j++) closest = Math.min(closest, distance(sim, i, j))
    expect(closest).toBeGreaterThan(3)
  })

  it('keeps a pinned node where it was put and lets it go again', () => {
    const sim = new ForceSim([0, 40, 80], [0, 0, 0], [link(0, 1), link(1, 2)])
    sim.pin(1, 500, 500)
    sim.run(2000, 100)
    expect([sim.x[1], sim.y[1]]).toEqual([500, 500])
    expect(distance(sim, 0, 1)).toBeLessThan(200)
    sim.unpin(1)
    sim.reheat(1)
    sim.run(2000, 300)
    expect(Math.hypot(sim.x[1], sim.y[1])).toBeLessThan(300)
  })

  it('stops by itself and can be warmed up again', () => {
    const sim = new ForceSim([0, 10], [0, 0], [link(0, 1)])
    expect(sim.run(2000)).toBeLessThan(400)
    expect(sim.settled).toBe(true)
    sim.reheat()
    expect(sim.settled).toBe(false)
  })

  it('lays out a map of over a thousand nodes with its hubs spread out', () => {
    const atlas = buildTemplateGraph('knowledge-atlas', 't')!
    const graph = buildConnectionsGraph([{ id: 'm', title: 'Atlas', data: JSON.stringify(atlas) }])
    const sim = new ForceSim(graph.nodes.map(item => item.x), graph.nodes.map(item => item.y), graph.links.map(item => ({ source: item.source, target: item.target, distance: item.kind === 'branch' ? 30 : 80, weight: item.kind === 'branch' ? 1 : 0.35 })))
    const started = performance.now()
    const steps = sim.run(8000)
    expect(sim.settled).toBe(true)
    // Comfortably inside one animation frame per step.
    expect((performance.now() - started) / steps).toBeLessThan(12)
    const fields = graph.nodes.flatMap((item, i) => (graph.degree[i] >= 9 && !item.isRoot ? [i] : []))
    expect(fields.length).toBeGreaterThan(100)
    let closest = Infinity
    for (let a = 0; a < fields.length; a++) for (let b = a + 1; b < fields.length; b++) closest = Math.min(closest, distance(sim, fields[a], fields[b]))
    expect(closest).toBeGreaterThan(8)
    // Leaves stay near their hub: branch links are not stretched far past their rest length.
    const branch = graph.links.filter(item => item.kind === 'branch')
    const mean = branch.reduce((sum, item) => sum + distance(sim, item.source, item.target), 0) / branch.length
    expect(mean).toBeLessThan(120)
  })

  it('steps a 10,000-node graph in a few milliseconds', () => {
    const count = 10000
    const xs = Array.from({ length: count }, (_, i) => Math.cos(i) * Math.sqrt(i) * 12)
    const ys = Array.from({ length: count }, (_, i) => Math.sin(i) * Math.sqrt(i) * 12)
    const links = Array.from({ length: count - 1 }, (_, i) => link(Math.floor(i / 6), i + 1))
    const sim = new ForceSim(xs, ys, links)
    sim.step()
    const started = performance.now()
    for (let i = 0; i < 10; i++) sim.step()
    expect((performance.now() - started) / 10).toBeLessThan(60)
  })
})
