import type { Edge, Node } from '@reactflow/core'
import type { LayoutStyle } from './boardLayouts'
import type { NodeData } from './boardTypes'
import { assembleMap, type BuiltMap, type MapItem } from './mapBuilder'
import { KNOWLEDGE_ATLAS } from './knowledgeAtlas'
import { TEMPLATE_CATEGORIES, TEMPLATE_DEFS, type TemplateCategory, type TemplateDef } from './mindmapTemplateData'

export { TEMPLATE_CATEGORIES, type TemplateCategory }

export type MindMapTemplate = Pick<TemplateDef, 'id' | 'name' | 'description' | 'icon' | 'category' | 'layout'>

const DEFS: TemplateDef[] = [...TEMPLATE_DEFS.slice(0, 1), KNOWLEDGE_ATLAS, ...TEMPLATE_DEFS.slice(1)]
const BY_ID = new Map(DEFS.map(def => [def.id, def]))

export const MIND_MAP_TEMPLATES: MindMapTemplate[] = DEFS.map(({ id, name, description, icon, category, layout }) => ({ id, name, description, icon, category, layout }))

export type BuiltInTemplateId = string
export const BUILT_IN_TEMPLATE_IDS: BuiltInTemplateId[] = DEFS.map(def => def.id)

// Not a fixed template: the canvas builds this map from the workspace's own
// tasks, notes, docs, goals and projects.
export const WORKSPACE_MAP_TEMPLATE_ID = 'workspace-brain'

// Older ids from the gallery and welcome screen that still arrive in addresses.
const ALIASES: Record<string, string> = {
  'weekly-planner': 'weekly-focus',
  'adhd-task-hub': 'brain-dump',
  'work-projects': 'project-management',
  'school-hub': 'school-organized',
  'study-notes': 'knowledge-base',
  'side-projects': 'side-project',
  'family-life': 'life-dashboard',
  'goals-vision': 'goal-planning',
}

export function resolveMindMapTemplateId(id: string): BuiltInTemplateId | null {
  const resolved = ALIASES[id] ?? id
  return BY_ID.has(resolved) ? resolved : null
}

export const getMindMapTemplate = (id: string): MindMapTemplate | undefined => MIND_MAP_TEMPLATES.find(template => template.id === id)

// Outline text -> item tree. See mindmapTemplateData.ts for the format.
export function parseTemplateOutline(source: string): MapItem {
  const stack: { indent: number; item: MapItem }[] = []
  let root: MapItem | null = null
  for (const line of source.split('\n')) {
    if (!line.trim()) continue
    const indent = line.search(/\S/)
    const text = line.trim()
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop()
    const parent = stack[stack.length - 1]?.item
    if (parent?.kind === 'checklist') {
      parent.items = [...(parent.items ?? []), text]
      continue
    }
    let item: MapItem
    if (text.startsWith('> ')) item = { label: text.slice(2), kind: 'note', items: [text.slice(2)], children: [] }
    else if (text.endsWith(' [ ]')) item = { label: text.slice(0, -4), kind: 'checklist', items: [], children: [] }
    else item = { label: text, children: [] }
    if (parent) parent.children!.push(item)
    else if (!root) root = item
    stack.push({ indent, item })
  }
  return root ?? { label: 'Central topic', children: [] }
}

export type BuiltTemplate = BuiltMap & { name: string; layout: LayoutStyle }

// A fresh copy of a template as nodes and edges, already laid out around
// (0, 0). `idPrefix` keeps ids unique when a template is added to a map twice.
export function buildTemplateGraph(id: string, idPrefix = `m${Date.now().toString(36)}${Math.round(Math.random() * 1e4).toString(36)}_`): BuiltTemplate | null {
  const resolved = resolveMindMapTemplateId(id)
  const def = resolved ? BY_ID.get(resolved) : undefined
  if (!def) return null
  const built = assembleMap(parseTemplateOutline(def.outline), {
    layout: def.layout,
    idPrefix,
    links: def.links?.map(([from, to, label]) => ({ from, to, label })),
  })
  return { ...built, name: def.name, layout: def.layout }
}

// Built once per template for gallery thumbnails and node counts.
const previews = new Map<string, BuiltTemplate>()
export function previewTemplateGraph(id: string): BuiltTemplate | null {
  if (!previews.has(id)) {
    const built = buildTemplateGraph(id, 'p')
    if (!built) return null
    previews.set(id, built)
  }
  return previews.get(id)!
}

export function parseCustomMindMapTemplate(data: string): { nodes: Node<NodeData>[]; edges: Edge[] } | null {
  try {
    const parsed = JSON.parse(data) as { nodes?: Node<NodeData>[]; edges?: Edge[] }
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return null
    return {
      nodes: parsed.nodes.map(node => ({ ...node, type: node.type || 'editable', selected: false })),
      edges: parsed.edges.map(edge => ({ type: 'labeled', ...edge })),
    }
  } catch {
    return null
  }
}
