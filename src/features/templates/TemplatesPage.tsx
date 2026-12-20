import { memo, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type BoardTemplate } from '../../lib/db'
import { LAYOUT_STYLES, buildForest, isCrossLink, nodeSize } from '../boards/boardLayouts'
import {
  MIND_MAP_TEMPLATES,
  TEMPLATE_CATEGORIES,
  WORKSPACE_MAP_TEMPLATE_ID,
  previewTemplateGraph,
  type MindMapTemplate,
} from '../boards/mindmapTemplates'

interface TemplatesPageProps {
  onSelectTemplate: (templateId: string, templateName?: string) => void
}

const layoutLabel = (id: string) => LAYOUT_STYLES.find(style => style.id === id)?.label ?? 'Mind map'

// A miniature of the real map: the same nodes, colours and layout the template creates.
const TemplateThumb = memo(function TemplateThumb({ id }: { id: string }) {
  const drawing = useMemo(() => {
    const built = previewTemplateGraph(id)
    if (!built) return null
    const boxes = new Map(built.nodes.map(node => [node.id, { ...node.position, ...nodeSize(node) }]))
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const box of boxes.values()) {
      minX = Math.min(minX, box.x)
      minY = Math.min(minY, box.y)
      maxX = Math.max(maxX, box.x + box.w)
      maxY = Math.max(maxY, box.y + box.h)
    }
    const pad = Math.max(maxX - minX, maxY - minY) * 0.04
    return { built, boxes, viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}` }
  }, [id])
  if (!drawing) return null
  const { built, boxes, viewBox } = drawing
  return (
    <svg className="template-thumb" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {built.edges.map(edge => {
        const a = boxes.get(edge.source)
        const b = boxes.get(edge.target)
        if (!a || !b) return null
        const link = isCrossLink(edge)
        return (
          <line
            key={edge.id}
            x1={a.x + a.w / 2}
            y1={a.y + a.h / 2}
            x2={b.x + b.w / 2}
            y2={b.y + b.h / 2}
            stroke={link ? 'var(--text-tertiary)' : ((edge.style?.stroke as string | undefined) ?? 'var(--border-default)')}
            strokeWidth={link ? 1 : 1.5}
            strokeDasharray={link ? '3 3' : undefined}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
      {built.nodes.map(node => {
        const box = boxes.get(node.id)!
        const root = node.data.tone === 'root'
        const plain = !node.data.color || node.data.color === '#ffffff'
        return (
          <rect
            key={node.id}
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            rx={Math.min(box.h / 2, node.data.shape === 'ellipse' ? box.h / 2 : 12)}
            fill={root ? 'var(--text-primary)' : node.type === 'note' ? '#fef9c3' : plain ? 'var(--bg-primary)' : node.data.color}
            stroke={root ? 'var(--text-primary)' : (node.data.borderColor ?? 'var(--border-default)')}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
    </svg>
  )
})

// The template's main branches and what sits under each, for the preview dialog.
function branchSummary(id: string) {
  const built = previewTemplateGraph(id)
  if (!built) return []
  const byId = new Map(built.nodes.map(node => [node.id, node]))
  const forest = buildForest(built.nodes, built.edges)
  const text = (nodeId: string) => {
    const data = byId.get(nodeId)?.data
    return data?.label ?? data?.title ?? 'Note'
  }
  return (forest.children.get(forest.roots[0]) ?? []).map(branch => {
    const node = byId.get(branch)!
    const kids = forest.children.get(branch) ?? []
    return {
      id: branch,
      label: text(branch),
      color: node.data.borderColor ?? 'var(--border-default)',
      children: node.type === 'checklist' ? (node.data.items ?? []).map(item => item.text) : kids.filter(kid => byId.get(kid)?.type !== 'note').map(text),
    }
  })
}

export default function TemplatesPage({ onSelectTemplate }: TemplatesPageProps) {
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [previewTemplate, setPreviewTemplate] = useState<MindMapTemplate | null>(null)
  const customTemplates = useLiveQuery(() => db.templates.reverse().sortBy('createdAt'), [], [])
  const customDetails = (template: BoardTemplate) => {
    try {
      const parsed = JSON.parse(template.data) as { nodes?: unknown[]; edges?: unknown[] }
      return `${parsed.nodes?.length || 0} nodes · ${parsed.edges?.length || 0} connections`
    } catch {
      return 'Saved mind map'
    }
  }

  const query = searchQuery.trim().toLowerCase()
  const filteredTemplates = MIND_MAP_TEMPLATES.filter(template => {
    const matchesCategory = selectedCategory === 'All' || template.category === selectedCategory
    const matchesSearch = !query || template.name.toLowerCase().includes(query) || template.description.toLowerCase().includes(query)
    return matchesCategory && matchesSearch
  })
  const sections = (selectedCategory === 'All' ? TEMPLATE_CATEGORIES : TEMPLATE_CATEGORIES.filter(category => category === selectedCategory))
    .map(category => ({ category, items: filteredTemplates.filter(template => template.category === category) }))
    .filter(section => section.items.length)
  const showExtras = selectedCategory === 'All' && !query
  const nodeCount = (id: string) => previewTemplateGraph(id)?.nodes.length ?? 0
  const preview = previewTemplate ? branchSummary(previewTemplate.id) : []

  return (
    <div className="templates-page">
      <div className="templates-header">
        <div className="templates-header-content">
          <h1 className="templates-title">Templates</h1>
          <p className="templates-subtitle">
            {MIND_MAP_TEMPLATES.length} mind maps ready to make your own. Every one opens as a new map; nothing you have is touched.
          </p>
        </div>
        <div className="templates-search">
          <input type="text" className="input" placeholder="Search templates..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
        </div>
      </div>

      <div className="templates-categories">
        {['All', ...TEMPLATE_CATEGORIES].map(category => (
          <button
            key={category}
            className={`templates-category-btn ${selectedCategory === category ? 'active' : ''}`}
            onClick={() => setSelectedCategory(category)}
          >
            {category}
          </button>
        ))}
      </div>

      <div className="templates-content">
        {showExtras && (
          <div className="template-feature" data-testid="workspace-map-card">
            <div>
              <h2>🧠 Map my whole workspace</h2>
              <p>
                Builds a second brain from what is already in Atlas: every area, project, task, note, doc, goal, idea and habit becomes a
                node that opens the real item, with dashed links wherever they reference each other.
              </p>
            </div>
            <button className="btn btn-primary" onClick={() => onSelectTemplate(WORKSPACE_MAP_TEMPLATE_ID, 'Second Brain')}>
              Build my map
            </button>
          </div>
        )}

        {customTemplates.length > 0 && showExtras && (
          <div className="templates-section">
            <div className="templates-section-heading">
              <div>
                <h2 className="templates-section-title">Your Templates</h2>
                <p>Reusable maps saved locally from the canvas</p>
              </div>
            </div>
            <div className="templates-grid">
              {customTemplates.map(template => (
                <div key={template.id} className="template-card custom-template-card">
                  <div className="template-card-icon custom-template-icon">✦</div>
                  <div className="template-card-content">
                    <h3 className="template-card-title">{template.name}</h3>
                    <p className="template-card-description">{customDetails(template)}</p>
                    <small>Saved {new Date(template.createdAt).toLocaleDateString()}</small>
                  </div>
                  <div className="template-card-actions">
                    <button className="btn btn-primary btn-sm" onClick={() => onSelectTemplate(template.id, template.name)}>
                      Create New Map
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={async () => {
                        const name = prompt('Rename template', template.name)?.trim()
                        if (name) await db.templates.update(template.id, { name })
                      }}
                    >
                      Rename
                    </button>
                    <button
                      className="btn btn-ghost btn-sm danger-text"
                      onClick={async () => {
                        if (confirm(`Delete template “${template.name}”?`)) await db.templates.delete(template.id)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {sections.map(section => (
          <div key={section.category} className="templates-section">
            <h2 className="templates-section-title">{section.category}</h2>
            <div className="templates-grid">
              {section.items.map(template => (
                <div key={template.id} className="template-card" data-testid={`template-${template.id}`} onClick={() => setPreviewTemplate(template)}>
                  <div className="template-thumb-frame">
                    <TemplateThumb id={template.id} />
                  </div>
                  <div className="template-card-content">
                    <h3 className="template-card-title">
                      <span aria-hidden="true">{template.icon}</span> {template.name}
                    </h3>
                    <p className="template-card-description">{template.description}</p>
                  </div>
                  <div className="template-card-actions template-card-footer">
                    <small>
                      {nodeCount(template.id).toLocaleString()} nodes · {layoutLabel(template.layout)}
                    </small>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={e => {
                        e.stopPropagation()
                        onSelectTemplate(template.id, template.name)
                      }}
                    >
                      Create New Map
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}

        {filteredTemplates.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-icon">🔍</div>
            <div className="empty-state-title">No templates found</div>
            <div className="empty-state-description">Try adjusting your search or category filter</div>
          </div>
        )}
      </div>

      {previewTemplate && (
        <div className="modal-overlay" onClick={() => setPreviewTemplate(null)}>
          <div className="modal template-preview-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">
                  {previewTemplate.icon} {previewTemplate.name}
                </h2>
                <span className="badge badge-default">{previewTemplate.category}</span>
              </div>
              <button className="modal-close" onClick={() => setPreviewTemplate(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p style={{ color: 'var(--text-secondary)', marginBottom: 'var(--space-md)' }}>{previewTemplate.description}</p>
              <div className="template-thumb-frame large">
                <TemplateThumb id={previewTemplate.id} />
              </div>
              <div className="template-branch-list">
                {preview.slice(0, 16).map(branch => (
                  <div key={branch.id} style={{ borderLeftColor: branch.color }}>
                    <b>{branch.label}</b>
                    {branch.children.length > 0 && (
                      <span>
                        {branch.children.slice(0, 5).join(' · ')}
                        {branch.children.length > 5 ? ` · +${branch.children.length - 5}` : ''}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <p className="template-preview-note">
                {nodeCount(previewTemplate.id).toLocaleString()} nodes, {layoutLabel(previewTemplate.layout).toLowerCase()} layout. Creates a new
                map; your current maps stay untouched.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setPreviewTemplate(null)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  onSelectTemplate(previewTemplate.id, previewTemplate.name)
                  setPreviewTemplate(null)
                }}
              >
                Create New Map
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
