import { describe, expect, it } from 'vitest'
import { countItems, flattenOutline, graphToOutline, outlineToGraph, parseOpml, parseOutlineFile, parseOutlineText, serializeMarkdown, serializeOpml, type OutlineItem } from './outline'

type N = { id: string; type?: string; position: { x: number; y: number }; data?: Record<string, unknown> }
type E = { id: string; source: string; target: string; type?: string }
const factories = {
  makeNode: (id: string | undefined, text: string, position: { x: number; y: number }): N => ({ id: id ?? `new-${text}`, type: 'editable', position, data: { label: text } }),
  makeEdge: (source: string, target: string): E => ({ id: `e-${source}-${target}`, source, target, type: 'smoothstep' }),
}

describe('outline text formats', () => {
  it('parses bullets, numbers, plain indents, checkboxes, and headings', () => {
    const items = parseOutlineText(['# Trip', '- Pack', '  - [ ] Socks', '  * Charger', '- Book', '    1. Hotel', '## Food', 'Snacks', '\tDrinks'].join('\n'))
    expect(items).toEqual([
      {
        text: 'Trip',
        children: [
          { text: 'Pack', children: [{ text: 'Socks', children: [] }, { text: 'Charger', children: [] }] },
          { text: 'Book', children: [{ text: 'Hotel', children: [] }] },
          { text: 'Food', children: [{ text: 'Snacks', children: [{ text: 'Drinks', children: [] }] }] },
        ],
      },
    ])
  })

  it('tolerates four-space indents and skipped levels', () => {
    const items = parseOutlineText('- A\n        - deep\n    - B')
    expect(items).toEqual([{ text: 'A', children: [{ text: 'deep', children: [] }, { text: 'B', children: [] }] }])
  })

  it('round-trips through Markdown and OPML', () => {
    const items: OutlineItem[] = [{ text: 'Root & "quotes"', children: [{ text: 'Child <1>', children: [] }, { text: 'Child 2', children: [] }] }]
    const md = serializeMarkdown(items)
    expect(md).toBe('- Root & "quotes"\n  - Child <1>\n  - Child 2')
    expect(parseOutlineText(md)).toEqual(items)
    const opml = serializeOpml(items, 'My map')
    expect(opml).toContain('<title>My map</title>')
    expect(opml).toContain('text="Root &amp; &quot;quotes&quot;"')
    expect(parseOpml(opml)).toEqual(items)
    expect(parseOutlineFile('x.opml', opml)).toEqual(items)
    expect(parseOutlineFile('x.md', md)).toEqual(items)
    expect(() => parseOpml('<opml><body><outline text="a"></opml>')).toThrow()
  })
})

describe('graph <-> outline', () => {
  const nodes: N[] = [
    { id: 'root', position: { x: 0, y: 0 }, data: { label: 'Life' } },
    { id: 'b', position: { x: 300, y: 100 }, data: { label: 'B' } },
    { id: 'a', position: { x: 300, y: -100 }, data: { label: 'A' } },
    { id: 'note', type: 'note', position: { x: 600, y: 100 }, data: { text: '<p>Buy <b>milk</b></p>' } },
    { id: 'loose', position: { x: 0, y: 400 }, data: { label: 'Loose' } },
  ]
  const edges: E[] = [
    { id: 'e1', source: 'root', target: 'b' },
    { id: 'e2', source: 'root', target: 'a' },
    { id: 'e3', source: 'b', target: 'note' },
    { id: 'x', source: 'a', target: 'note' }, // cross-link: note already has a parent
  ]

  it('reads a tree with children ordered by position and notes as text', () => {
    const items = graphToOutline(nodes, edges)
    expect(items.map(i => i.text)).toEqual(['Life', 'Loose'])
    expect(items[0].children.map(c => c.text)).toEqual(['A', 'B'])
    expect(items[0].children[1].children[0]).toEqual({ id: 'note', text: 'Buy milk', children: [] })
    expect(flattenOutline(items).map(r => `${r.depth}:${r.text}`)).toEqual(['0:Life', '1:A', '1:B', '2:Buy milk', '0:Loose'])
    expect(countItems(items)).toBe(5)
  })

  it('applies outline edits in place: rename, reorder, add, remove, keep cross-links', () => {
    const items = graphToOutline(nodes, edges)
    // Rename A, move B above A, add a new child under B, drop Loose.
    const [life] = items
    life.children[0].text = 'A renamed'
    life.children.reverse()
    life.children[0].children.push({ id: 'fresh', text: 'New idea', children: [] })
    const result = outlineToGraph([life], { nodes, edges }, factories)
    expect(result.removed).toEqual(['loose'])
    expect(result.created).toEqual(['fresh'])
    const byId = new Map(result.nodes.map(n => [n.id, n]))
    expect(byId.get('a')?.data?.label).toBe('A renamed')
    expect(byId.get('b')?.data?.order).toBe(0)
    expect(byId.get('a')?.data?.order).toBe(1)
    expect(byId.get('a')?.position).toEqual({ x: 300, y: -100 }) // untouched
    expect(byId.get('fresh')?.position.x).toBe(560) // next to parent B
    expect(byId.get('note')?.data?.text).toBe('<p>Buy <b>milk</b></p>') // note html kept
    const edgeKeys = result.edges.map(e => `${e.source}>${e.target}`).sort()
    expect(edgeKeys).toEqual(['a>note', 'b>fresh', 'b>note', 'root>a', 'root>b'])
    expect(result.edges.find(e => e.id === 'e1')).toBeTruthy() // reused tree edge
    expect(result.edges.find(e => e.id === 'x')).toBeTruthy() // cross-link kept

    // Order is remembered: reading the graph again gives the new order.
    expect(graphToOutline(result.nodes, result.edges)[0].children.map(c => c.text)).toEqual(['B', 'A renamed'])
  })

  it('keeps blank lines blank in the map but prints Untitled when exporting', () => {
    const result = outlineToGraph([{ id: 'blank', text: '', children: [] }], { nodes: [], edges: [] }, factories)
    expect(result.nodes[0].data?.label).toBe('')
    expect(graphToOutline(result.nodes, result.edges)[0].text).toBe('')
    expect(serializeMarkdown(graphToOutline(result.nodes, result.edges))).toBe('- Untitled')
    expect(serializeOpml(graphToOutline(result.nodes, result.edges))).toContain('text="Untitled"')
  })

  it('builds a map from scratch when the board is empty', () => {
    const result = outlineToGraph(parseOutlineText('- Plan\n  - Step 1\n  - Step 2\n- Other'), { nodes: [], edges: [] }, factories)
    expect(result.nodes.map(n => n.data?.label)).toEqual(['Plan', 'Step 1', 'Step 2', 'Other'])
    expect(result.edges).toHaveLength(2)
    expect(result.nodes[0].position).toEqual({ x: 0, y: 0 })
    expect(result.nodes[3].position).toEqual({ x: 320, y: 0 })
  })
})
