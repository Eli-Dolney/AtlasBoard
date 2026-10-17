import { db, type SavedView, type ViewConfig, type ViewFilterRule, type ViewSortRule } from './db'
import { localDate } from './planner'

export type { ViewConfig, ViewFilterRule, ViewSortRule, SavedView }

// ---------- Field schema ----------
// A view engine works over FieldDefs: how to read a value from an item, what
// type it is, and (optionally) its options and how to write it back.
export type FieldType = 'text' | 'select' | 'multiSelect' | 'date' | 'number' | 'checkbox'
export type FieldOption = { id: string; label: string; color?: string }
export type FieldDef<T> = {
  id: string
  label: string
  type: FieldType
  options?: FieldOption[]
  get: (item: T) => unknown
  // Assigns a group value when a card is dropped into a grouped column.
  set?: (item: T, value: string | null) => Promise<void>
  // For multi-value fields: removes the value of the column a card left.
  unset?: (item: T, value: string) => Promise<void>
}

export type FilterOp = 'is' | 'isNot' | 'contains' | 'isEmpty' | 'isNotEmpty' | 'before' | 'after' | 'on' | 'gt' | 'lt' | 'checked' | 'unchecked'

export const OPS_BY_TYPE: Record<FieldType, { op: FilterOp; label: string; needsValue: boolean }[]> = {
  text: [
    { op: 'contains', label: 'contains', needsValue: true },
    { op: 'is', label: 'is', needsValue: true },
    { op: 'isNot', label: 'is not', needsValue: true },
    { op: 'isEmpty', label: 'is empty', needsValue: false },
    { op: 'isNotEmpty', label: 'is not empty', needsValue: false },
  ],
  select: [
    { op: 'is', label: 'is', needsValue: true },
    { op: 'isNot', label: 'is not', needsValue: true },
    { op: 'isEmpty', label: 'is empty', needsValue: false },
    { op: 'isNotEmpty', label: 'is not empty', needsValue: false },
  ],
  multiSelect: [
    { op: 'is', label: 'includes', needsValue: true },
    { op: 'isNot', label: 'does not include', needsValue: true },
    { op: 'isEmpty', label: 'is empty', needsValue: false },
    { op: 'isNotEmpty', label: 'is not empty', needsValue: false },
  ],
  date: [
    { op: 'on', label: 'is on', needsValue: true },
    { op: 'before', label: 'is before', needsValue: true },
    { op: 'after', label: 'is after', needsValue: true },
    { op: 'isEmpty', label: 'is empty', needsValue: false },
    { op: 'isNotEmpty', label: 'is set', needsValue: false },
  ],
  number: [
    { op: 'is', label: '=', needsValue: true },
    { op: 'gt', label: '>', needsValue: true },
    { op: 'lt', label: '<', needsValue: true },
    { op: 'isEmpty', label: 'is empty', needsValue: false },
    { op: 'isNotEmpty', label: 'is not empty', needsValue: false },
  ],
  checkbox: [
    { op: 'checked', label: 'is checked', needsValue: false },
    { op: 'unchecked', label: 'is not checked', needsValue: false },
  ],
}

// ---------- Dates ----------
export const DATE_PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'weekEnd', label: 'End of this week' },
  { id: 'nextWeekEnd', label: 'End of next week' },
]

const dayString = (at: number) => localDate(new Date(at))
const shiftDay = (day: string, days: number) => {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + days)
  return localDate(d)
}
// Weeks end on Sunday.
const weekEnd = (today: string) => {
  const dow = new Date(`${today}T12:00:00`).getDay()
  return shiftDay(today, (7 - dow) % 7)
}

export function resolveDateValue(value: string | undefined, today = localDate()): string | null {
  if (!value) return null
  if (value === 'today') return today
  if (value === 'tomorrow') return shiftDay(today, 1)
  if (value === 'yesterday') return shiftDay(today, -1)
  if (value === 'weekEnd') return weekEnd(today)
  if (value === 'nextWeekEnd') return shiftDay(weekEnd(today), 7)
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

const toDay = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? dayString(value) : null
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10)
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? null : dayString(parsed)
  }
  return null
}

export const DATE_BUCKETS: FieldOption[] = [
  { id: 'overdue', label: 'Overdue', color: '#f87168' },
  { id: 'today', label: 'Today', color: '#f5cd47' },
  { id: 'tomorrow', label: 'Tomorrow', color: '#fea362' },
  { id: 'week', label: 'This week', color: '#579dff' },
  { id: 'later', label: 'Later', color: '#9f8fef' },
  { id: '', label: 'No date', color: '#8590a2' },
]

export function dateBucket(value: unknown, today = localDate()): string {
  const day = toDay(value)
  if (!day) return ''
  if (day < today) return 'overdue'
  if (day === today) return 'today'
  if (day === shiftDay(today, 1)) return 'tomorrow'
  if (day <= weekEnd(today)) return 'week'
  return 'later'
}

// A sensible date for a card dropped into a bucket column (null clears it).
export function dateForBucket(bucket: string, today = localDate()): string | null | undefined {
  if (bucket === 'today') return today
  if (bucket === 'tomorrow') return shiftDay(today, 1)
  if (bucket === 'week') return weekEnd(today)
  if (bucket === 'later') return shiftDay(weekEnd(today), 7)
  if (bucket === '') return null
  return undefined // overdue: nothing sensible to assign
}

// ---------- Evaluation ----------
const isEmptyValue = (value: unknown) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0) || value === false

export function matchesRule<T>(item: T, rule: ViewFilterRule, field: FieldDef<T>, today = localDate()): boolean {
  const value = field.get(item)
  const wanted = (rule.value ?? '').trim()
  switch (rule.op) {
    case 'isEmpty':
      return isEmptyValue(value)
    case 'isNotEmpty':
      return !isEmptyValue(value)
    case 'checked':
      return value === true || value === 'true'
    case 'unchecked':
      return !(value === true || value === 'true')
    case 'contains':
      return String(value ?? '').toLowerCase().includes(wanted.toLowerCase())
    case 'is':
    case 'isNot': {
      let hit: boolean
      if (field.type === 'multiSelect') hit = Array.isArray(value) && value.map(String).includes(wanted)
      else if (field.type === 'number') hit = Number(value) === Number(wanted)
      else if (field.type === 'text') hit = String(value ?? '').toLowerCase() === wanted.toLowerCase()
      else hit = String(value ?? '') === wanted
      return rule.op === 'is' ? hit : !hit
    }
    case 'gt':
      return !isEmptyValue(value) && Number(value) > Number(wanted)
    case 'lt':
      return !isEmptyValue(value) && Number(value) < Number(wanted)
    case 'on':
    case 'before':
    case 'after': {
      const day = toDay(value)
      const target = resolveDateValue(wanted, today)
      if (!day || !target) return false
      if (rule.op === 'on') return day === target
      return rule.op === 'before' ? day < target : day > target
    }
    default:
      return true
  }
}

export function applyFilters<T>(items: T[], rules: ViewFilterRule[], fields: FieldDef<T>[], today = localDate()) {
  const active = rules
    .map(rule => ({ rule, field: fields.find(f => f.id === rule.field) }))
    .filter((r): r is { rule: ViewFilterRule; field: FieldDef<T> } => !!r.field)
    .filter(({ rule, field }) => !OPS_BY_TYPE[field.type].find(o => o.op === rule.op)?.needsValue || (rule.value ?? '').trim() !== '')
  if (!active.length) return items
  return items.filter(item => active.every(({ rule, field }) => matchesRule(item, rule, field, today)))
}

function sortKey<T>(item: T, field: FieldDef<T>): number | string | null {
  const value = field.get(item)
  if (isEmptyValue(value)) return null
  switch (field.type) {
    case 'number':
      return Number(value)
    case 'date': {
      const day = toDay(value)
      return day ?? null
    }
    case 'checkbox':
      return value === true || value === 'true' ? 0 : 1
    case 'select': {
      const index = field.options?.findIndex(o => o.id === String(value)) ?? -1
      return index >= 0 ? index : String(value)
    }
    case 'multiSelect': {
      const first = Array.isArray(value) ? value[0] : value
      const index = field.options?.findIndex(o => o.id === String(first)) ?? -1
      return index >= 0 ? index : String(first)
    }
    default:
      return String(value).toLowerCase()
  }
}

export function applySort<T>(items: T[], rules: ViewSortRule[], fields: FieldDef<T>[]) {
  const active = rules
    .map(rule => ({ rule, field: fields.find(f => f.id === rule.field) }))
    .filter((r): r is { rule: ViewSortRule; field: FieldDef<T> } => !!r.field)
  if (!active.length) return items
  return [...items].sort((a, b) => {
    for (const { rule, field } of active) {
      const ka = sortKey(a, field)
      const kb = sortKey(b, field)
      if (ka === kb) continue
      if (ka === null) return 1 // empties last either way
      if (kb === null) return -1
      const cmp = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb))
      if (cmp !== 0) return rule.direction === 'asc' ? cmp : -cmp
    }
    return 0
  })
}

export type Group<T> = { key: string; label: string; color?: string; items: T[] }

export const canGroupBy = (field: FieldDef<unknown>) => field.type !== 'text' && field.type !== 'number'

// Groups items by a field. Select/multi-select groups follow option order and
// include empty options so a grouped board shows every column; multi-select
// items appear under each of their values.
export function groupItems<T>(items: T[], field: FieldDef<T>, today = localDate()): Group<T>[] {
  const buckets = new Map<string, T[]>()
  const push = (key: string, item: T) => {
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(item)
  }
  for (const item of items) {
    const value = field.get(item)
    if (field.type === 'date') push(dateBucket(value, today), item)
    else if (field.type === 'checkbox') push(value === true || value === 'true' ? 'true' : 'false', item)
    else if (field.type === 'multiSelect') {
      const values = Array.isArray(value) ? value.map(String).filter(Boolean) : []
      if (!values.length) push('', item)
      else for (const v of values) push(v, item)
    } else push(isEmptyValue(value) ? '' : String(value), item)
  }
  const checkboxOptions: FieldOption[] = [
    { id: 'true', label: 'Checked' },
    { id: 'false', label: 'Not checked' },
  ]
  const options: FieldOption[] =
    field.type === 'date' ? DATE_BUCKETS : field.type === 'checkbox' ? checkboxOptions : [...(field.options ?? []), { id: '', label: `No ${field.label.toLowerCase()}` }]
  const known = new Set(options.map(o => o.id))
  const extra: FieldOption[] = [...buckets.keys()].filter(k => !known.has(k)).sort().map(k => ({ id: k, label: k }))
  return [...options, ...extra].map(option => ({
    key: option.id,
    label: option.label,
    color: option.color,
    items: buckets.get(option.id) ?? [],
  }))
}

export function applyView<T>(items: T[], config: ViewConfig, fields: FieldDef<T>[], today = localDate()) {
  return applySort(applyFilters(items, config.filters, fields, today), config.sort, fields)
}

// ---------- Config helpers ----------
export const emptyViewConfig = (): ViewConfig => ({ filters: [], sort: [] })

export const normalizeConfig = (config: ViewConfig): ViewConfig => ({
  filters: config.filters.map(f => ({ id: f.id, field: f.field, op: f.op, value: f.value ?? '' })),
  sort: config.sort.map(s => ({ field: s.field, direction: s.direction })),
  groupBy: config.groupBy || undefined,
  layout: config.layout,
})

export const isSameConfig = (a: ViewConfig, b: ViewConfig) => JSON.stringify(normalizeConfig(a)) === JSON.stringify(normalizeConfig(b))

export const activeRuleCount = (config: ViewConfig) => config.filters.length + config.sort.length + (config.groupBy ? 1 : 0)

// ---------- Persistence ----------
export async function saveView(workspaceId: string, scope: string, name: string, config: ViewConfig) {
  const count = await db.views.where('scope').equals(scope).filter(v => v.workspaceId === workspaceId).count()
  const view: SavedView = {
    id: crypto.randomUUID(),
    workspaceId,
    scope,
    name: name.trim() || 'Untitled view',
    config: normalizeConfig(config),
    sort: count,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  await db.views.add(view)
  return view.id
}

export async function updateView(id: string, changes: Partial<Pick<SavedView, 'name' | 'config'>>) {
  await db.views.update(id, { ...changes, ...(changes.config ? { config: normalizeConfig(changes.config) } : {}), updatedAt: Date.now() })
}

export async function deleteView(id: string) {
  await db.views.delete(id)
}

export const newRuleId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random()))
