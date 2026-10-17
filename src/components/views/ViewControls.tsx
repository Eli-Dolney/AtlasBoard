import { useState } from 'react'
import { DATE_PRESETS, OPS_BY_TYPE, activeRuleCount, canGroupBy, newRuleId, type FieldDef, type FilterOp, type ViewConfig } from '../../lib/views'
import './views.css'

type Props<T> = {
  fields: FieldDef<T>[]
  config: ViewConfig
  onChange: (config: ViewConfig) => void
  allowGroup?: boolean
}

// Filter / sort / group editor shared by tasks and tables.
export default function ViewControls<T>({ fields, config, onChange, allowGroup = true }: Props<T>) {
  const [open, setOpen] = useState(false)
  const count = activeRuleCount(config)
  const field = (id: string) => fields.find(f => f.id === id)

  const addFilter = () => {
    const first = fields[0]
    if (!first) return
    onChange({ ...config, filters: [...config.filters, { id: newRuleId(), field: first.id, op: OPS_BY_TYPE[first.type][0].op, value: '' }] })
  }
  const updateFilter = (id: string, changes: Partial<ViewConfig['filters'][number]>) =>
    onChange({
      ...config,
      filters: config.filters.map(rule => {
        if (rule.id !== id) return rule
        const next = { ...rule, ...changes }
        // Changing the field resets the operator and value to something valid.
        if (changes.field && changes.field !== rule.field) {
          const def = field(changes.field)
          next.op = def ? OPS_BY_TYPE[def.type][0].op : next.op
          next.value = ''
        }
        return next
      }),
    })
  const removeFilter = (id: string) => onChange({ ...config, filters: config.filters.filter(r => r.id !== id) })
  const addSort = () => {
    const first = fields.find(f => !config.sort.some(s => s.field === f.id))
    if (!first) return
    onChange({ ...config, sort: [...config.sort, { field: first.id, direction: 'asc' }] })
  }

  const valueControl = (rule: ViewConfig['filters'][number]) => {
    const def = field(rule.field)
    if (!def) return null
    const op = OPS_BY_TYPE[def.type].find(o => o.op === rule.op)
    if (!op?.needsValue) return null
    if (def.type === 'select' || def.type === 'multiSelect') {
      return (
        <select className="select" aria-label="Filter value" value={rule.value ?? ''} onChange={e => updateFilter(rule.id, { value: e.target.value })}>
          <option value="">Choose…</option>
          {def.options?.map(o => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )
    }
    if (def.type === 'date') {
      const custom = rule.value && !DATE_PRESETS.some(p => p.id === rule.value)
      return (
        <span className="view-date-value">
          <select
            className="select"
            aria-label="Date"
            value={custom ? 'custom' : (rule.value ?? '')}
            onChange={e => updateFilter(rule.id, { value: e.target.value === 'custom' ? new Date().toISOString().slice(0, 10) : e.target.value })}
          >
            <option value="">Choose…</option>
            {DATE_PRESETS.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="custom">A date…</option>
          </select>
          {custom && <input className="input" type="date" aria-label="Pick a date" value={rule.value} onChange={e => updateFilter(rule.id, { value: e.target.value })} />}
        </span>
      )
    }
    return (
      <input
        className="input"
        type={def.type === 'number' ? 'number' : 'text'}
        aria-label="Filter value"
        placeholder={def.type === 'number' ? '0' : 'Value'}
        value={rule.value ?? ''}
        onChange={e => updateFilter(rule.id, { value: e.target.value })}
      />
    )
  }

  return (
    <div className="view-controls">
      <button type="button" className={`btn btn-ghost view-toggle ${count ? 'is-active' : ''}`} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        ⚙ Filter · Sort{allowGroup ? ' · Group' : ''}
        {count > 0 && <span className="view-count">{count}</span>}
      </button>
      {open && (
        <div className="view-panel" role="group" aria-label="View settings">
          <section>
            <header>
              <h4>Filters</h4>
              <button type="button" className="text-button" onClick={addFilter}>
                ＋ Add filter
              </button>
            </header>
            {config.filters.length === 0 && <p className="muted">Showing everything.</p>}
            {config.filters.map(rule => {
              const def = field(rule.field)
              return (
                <div className="view-rule" key={rule.id}>
                  <select className="select" aria-label="Filter field" value={rule.field} onChange={e => updateFilter(rule.id, { field: e.target.value })}>
                    {fields.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <select className="select" aria-label="Filter operator" value={rule.op} onChange={e => updateFilter(rule.id, { op: e.target.value as FilterOp })}>
                    {(def ? OPS_BY_TYPE[def.type] : []).map(o => (
                      <option key={o.op} value={o.op}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {valueControl(rule)}
                  <button type="button" className="icon-button" aria-label="Remove filter" onClick={() => removeFilter(rule.id)}>
                    ×
                  </button>
                </div>
              )
            })}
          </section>
          <section>
            <header>
              <h4>Sort</h4>
              <button type="button" className="text-button" onClick={addSort}>
                ＋ Add sort
              </button>
            </header>
            {config.sort.length === 0 && <p className="muted">Manual order (drag to arrange).</p>}
            {config.sort.map((rule, index) => (
              <div className="view-rule" key={`${rule.field}-${index}`}>
                <select
                  className="select"
                  aria-label="Sort field"
                  value={rule.field}
                  onChange={e => onChange({ ...config, sort: config.sort.map((s, i) => (i === index ? { ...s, field: e.target.value } : s)) })}
                >
                  {fields.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  aria-label="Sort direction"
                  value={rule.direction}
                  onChange={e => onChange({ ...config, sort: config.sort.map((s, i) => (i === index ? { ...s, direction: e.target.value as 'asc' | 'desc' } : s)) })}
                >
                  <option value="asc">Ascending</option>
                  <option value="desc">Descending</option>
                </select>
                <button type="button" className="icon-button" aria-label="Remove sort" onClick={() => onChange({ ...config, sort: config.sort.filter((_, i) => i !== index) })}>
                  ×
                </button>
              </div>
            ))}
          </section>
          {allowGroup && (
            <section>
              <header>
                <h4>Group</h4>
              </header>
              <select className="select" aria-label="Group by" value={config.groupBy ?? ''} onChange={e => onChange({ ...config, groupBy: e.target.value || undefined })}>
                <option value="">No grouping</option>
                {fields.filter(f => canGroupBy(f as FieldDef<unknown>)).map(f => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </section>
          )}
          {count > 0 && (
            <button type="button" className="text-button view-clear" onClick={() => onChange({ filters: [], sort: [], layout: config.layout })}>
              Clear all
            </button>
          )}
        </div>
      )}
    </div>
  )
}
