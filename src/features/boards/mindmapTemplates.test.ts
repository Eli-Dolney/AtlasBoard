import { describe, expect, it } from 'vitest'
import { buildForest, isCrossLink, nodeSize } from './boardLayouts'
import { colorByBranch, toBranchEdges } from './mapBuilder'
import { TEMPLATE_DEFS } from './mindmapTemplateData'
import {
  BUILT_IN_TEMPLATE_IDS,
  MIND_MAP_TEMPLATES,
  buildTemplateGraph,
  parseCustomMindMapTemplate,
  parseTemplateOutline,
  resolveMindMapTemplateId,
} from './mindmapTemplates'

describe('mind-map template routing', () => {
  it('accepts every built-in template', () => BUILT_IN_TEMPLATE_IDS.forEach(id => expect(resolveMindMapTemplateId(id)).toBe(id)))
  it('maps gallery-friendly IDs onto canvas templates', () => {
    expect(resolveMindMapTemplateId('weekly-planner')).toBe('weekly-focus')
    expect(resolveMindMapTemplateId('youtube-content')).toBe('youtube-content')
    expect(resolveMindMapTemplateId('school-hub')).toBe('school-organized')
  })
  it('rejects unknown templates instead of blanking a board', () => expect(resolveMindMapTemplateId('unknown')).toBeNull())
  it('preserves custom node types while normalizing missing types and edges', () => {
    const result = parseCustomMindMapTemplate(
      JSON.stringify({
        nodes: [
          { id: 'note', type: 'note', position: { x: 0, y: 0 }, data: { text: 'Keep me' } },
          { id: 'plain', position: { x: 1, y: 1 }, data: { label: 'Text' } },
        ],
        edges: [{ id: 'e', source: 'note', target: 'plain' }],
      })
    )
    expect(result?.nodes.map(node => node.type)).toEqual(['note', 'editable'])
    expect(result?.edges[0].type).toBe('labeled')
  })
  it('rejects malformed custom template data', () => expect(parseCustomMindMapTemplate('{bad')).toBeNull())
})

describe('template outlines', () => {
  it('reads topics, checklists and sticky notes', () => {
    const root = parseTemplateOutline('Root\n  Branch\n    > Remember this\n    Leaf\n  Pack [ ]\n    Socks\n    Passport\n')
    expect(root.label).toBe('Root')
    expect(root.children!.map(child => child.label)).toEqual(['Branch', 'Pack'])
    expect(root.children![0].children!.map(child => child.kind ?? 'topic')).toEqual(['note', 'topic'])
    expect(root.children![1]).toMatchObject({ kind: 'checklist', items: ['Socks', 'Passport'] })
  })
})

describe('built-in templates', () => {
  it('offers a broad, uniquely named library', () => {
    expect(MIND_MAP_TEMPLATES.length).toBeGreaterThanOrEqual(45)
    expect(new Set(BUILT_IN_TEMPLATE_IDS).size).toBe(BUILT_IN_TEMPLATE_IDS.length)
    expect(new Set(MIND_MAP_TEMPLATES.map(template => template.name)).size).toBe(MIND_MAP_TEMPLATES.length)
  })

  it.each(BUILT_IN_TEMPLATE_IDS)('%s builds a connected, readable map', id => {
    const built = buildTemplateGraph(id, 't')!
    const ids = new Set(built.nodes.map(node => node.id))
    expect(ids.size).toBe(built.nodes.length)
    expect(built.nodes.length).toBeGreaterThanOrEqual(10)
    for (const edge of built.edges) {
      expect(ids.has(edge.source)).toBe(true)
      expect(ids.has(edge.target)).toBe(true)
    }
    // One tree: a single root and every other node has exactly one parent.
    const forest = buildForest(built.nodes, built.edges)
    expect(forest.roots).toHaveLength(1)
    expect(built.edges.filter(edge => !isCrossLink(edge))).toHaveLength(built.nodes.length - 1)
    expect(built.nodes[0].data.layout).toBe(built.layout)
    // Nothing sits on top of anything else.
    const boxes = built.nodes.map(node => ({ ...node.position, ...nodeSize(node) })).sort((a, b) => a.x - b.x)
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length && boxes[j].x < boxes[i].x + boxes[i].w - 1; j++) {
        const overlap = boxes[i].y < boxes[j].y + boxes[j].h - 1 && boxes[j].y < boxes[i].y + boxes[i].h - 1
        expect(overlap, `${id}: two nodes overlap`).toBe(false)
      }
    }
  })

  it('every cross-link in the template data points at labels that exist', () => {
    for (const def of TEMPLATE_DEFS) {
      const built = buildTemplateGraph(def.id, 't')!
      expect(built.edges.filter(isCrossLink), def.id).toHaveLength(def.links?.length ?? 0)
    }
  })

  it('ships a map with over a thousand linked nodes', () => {
    const atlas = buildTemplateGraph('knowledge-atlas', 't')!
    expect(atlas.nodes.length).toBeGreaterThan(1000)
    expect(atlas.edges.filter(isCrossLink).length).toBeGreaterThanOrEqual(30)
    expect(atlas.layout).toBe('cluster')
  })

  it('gives two copies of a template different ids', () => {
    const a = buildTemplateGraph('second-brain')!
    const b = buildTemplateGraph('second-brain')!
    expect(a.nodes.some(node => b.nodes.some(other => other.id === node.id))).toBe(false)
  })
})

describe('restyling an existing map', () => {
  const nodes = [
    { id: 'r', type: 'editable', position: { x: 0, y: 0 }, data: { label: 'Root', color: '#f0f9ff' } },
    { id: 'a', type: 'editable', position: { x: 0, y: 0 }, data: { label: 'A' } },
    { id: 'a1', type: 'editable', position: { x: 0, y: 0 }, data: { label: 'A1' } },
    { id: 'b', type: 'editable', position: { x: 0, y: 0 }, data: { label: 'B' } },
    { id: 'n', type: 'note', position: { x: 0, y: 0 }, data: { text: 'sticky', color: '#fef9c3' } },
  ]
  const edges = [
    { id: '1', source: 'r', target: 'a', type: 'smoothstep', sourceHandle: 'b' },
    { id: '2', source: 'a', target: 'a1', type: 'labeled', data: { label: 'because' } },
    { id: '3', source: 'r', target: 'b', type: 'labeled', data: { label: '' } },
    { id: '4', source: 'b', target: 'a1', type: 'mind', data: { kind: 'link' } },
    { id: '5', source: 'b', target: 'n', type: 'smoothstep' },
  ]

  it('colours each main branch and leaves notes and labelled edges alone', () => {
    const result = colorByBranch(nodes, edges)
    const byId = new Map(result.nodes.map(node => [node.id, node]))
    expect(byId.get('r')!.data).toMatchObject({ tone: 'root' })
    expect(byId.get('r')!.data.color).toBeUndefined()
    expect(byId.get('a')!.data.borderColor).not.toBe(byId.get('b')!.data.borderColor)
    expect(byId.get('a1')!.data.borderColor).toBe(byId.get('a')!.data.borderColor)
    expect(byId.get('n')!.data).toEqual(nodes[4].data)
    const edgeById = new Map(result.edges.map(edge => [edge.id, edge]))
    expect(edgeById.get('1')).toMatchObject({ type: 'mind', sourceHandle: undefined })
    expect(edgeById.get('2')!.type).toBe('labeled')
    expect(edgeById.get('4')).toEqual(edges[3])
  })

  it('turns plain connectors into branch edges only once', () => {
    const converted = toBranchEdges(edges)
    expect(converted.map(edge => edge.type)).toEqual(['mind', 'labeled', 'mind', 'mind', 'mind'])
    expect(toBranchEdges(converted)).toBe(converted)
  })
})
