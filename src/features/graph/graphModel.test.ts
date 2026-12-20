import { describe, expect, it } from 'vitest'
import { buildTemplateGraph } from '../boards/mindmapTemplates'
import { boardsSignature, buildConnectionsGraph } from './graphModel'

const board = (id: string, title: string, nodes: unknown[], edges: unknown[] = []) => ({ id, title, data: JSON.stringify({ nodes, edges }) })
const node = (id: string, label: string, data: Record<string, unknown> = {}, x = 0, y = 0) => ({ id, type: 'editable', position: { x, y }, data: { label, ...data } })

describe('connections graph', () => {
  const graph = buildConnectionsGraph([
    board('a', 'Work', [node('r', 'Work'), node('1', 'Launch plan', { linkedTaskId: 't1' }, 200, 0), node('2', 'See [[Budget]]', {}, 200, 100), node('3', 'Ideas', { linkedBoardId: 'b' }, 200, 200)], [
      { id: 'e1', source: 'r', target: '1' },
      { id: 'e2', source: 'r', target: '2' },
      { id: 'e3', source: 'r', target: '3' },
      { id: 'x', source: '1', target: '2', data: { kind: 'link' } },
    ]),
    board('b', 'Money', [node('r', 'Money'), node('1', 'Budget', { linkedTaskId: 't1' }, 0, 150), { id: 'n', type: 'note', position: { x: 300, y: 0 }, data: { text: '<p>Loose <b>note</b></p>' } }], [{ id: 'e1', source: 'r', target: '1' }]),
    { id: 'broken', title: 'Broken', data: '{not json' },
    { id: 'empty', title: 'Empty', data: '' },
  ])
  const at = (boardId: string, nodeId: string) => graph.nodes.findIndex(item => item.boardId === boardId && item.nodeId === nodeId)
  const kindOf = (a: number, b: number) => graph.links.find(link => (link.source === a && link.target === b) || (link.source === b && link.target === a))?.kind

  it('keeps nodes from different maps apart even when their ids match', () => {
    expect(graph.nodes).toHaveLength(7)
    expect(new Set(graph.nodes.map(item => item.id)).size).toBe(7)
    expect(graph.boards.map(item => [item.title, item.count])).toEqual([['Work', 4], ['Money', 3]])
  })

  it('labels notes by their text and marks each map root', () => {
    expect(graph.nodes[at('b', 'n')].label).toBe('Loose note')
    expect(graph.nodes.filter(item => item.isRoot).map(item => item.label)).toEqual(['Work', 'Money'])
    expect(graph.boards[1].root).toBe(at('b', 'r'))
  })

  it('connects branches, drawn links, wikilinks, shared items and map links', () => {
    expect(kindOf(at('a', 'r'), at('a', '1'))).toBe('branch')
    expect(kindOf(at('a', '1'), at('a', '2'))).toBe('link')
    expect(kindOf(at('a', '2'), at('b', '1'))).toBe('wiki')
    expect(kindOf(at('a', '1'), at('b', '1'))).toBe('item')
    expect(kindOf(at('a', '3'), at('b', 'r'))).toBe('map')
    expect(graph.links).toHaveLength(8)
  })

  it('counts connections per node', () => {
    expect(graph.degree[at('a', 'r')]).toBe(3)
    expect(graph.degree[at('b', 'n')]).toBe(0)
    expect(graph.neighbors[at('b', '1')].sort()).toEqual([at('a', '1'), at('a', '2'), at('b', 'r')].sort())
  })

  it('colours a branch the same all the way down and starts every node somewhere finite', () => {
    const atlas = buildTemplateGraph('second-brain', 't')!
    const big = buildConnectionsGraph([{ id: 'm', title: 'Brain', data: JSON.stringify(atlas) }])
    const projects = big.nodes.find(item => item.label === '🚀 Projects')!
    const outcome = big.nodes.find(item => item.label === 'Outcome')!
    const inbox = big.nodes.find(item => item.label === '📥 Inbox')!
    expect(outcome.branchColor).toBe(projects.branchColor)
    expect(inbox.branchColor).not.toBe(projects.branchColor)
    expect(big.nodes.every(item => Number.isFinite(item.x) && Number.isFinite(item.y))).toBe(true)
    expect(big.links.filter(link => link.kind === 'link')).toHaveLength(5)
  })

  it('changes signature only when a map is saved', () => {
    expect(boardsSignature([{ id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 2 }])).toBe('a@1|b@2')
  })
})
