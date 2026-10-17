import { db, type RollupFn, type TableColumn, type TableRow } from './db'

// Relations link rows across tables (a cell holds the linked row ids);
// rollups aggregate a column of the linked rows. Both are resolved on read.

export type TableLookup = {
  columnsByTable: Map<string, TableColumn[]>
  rowsByTable: Map<string, TableRow[]>
}

export const ROLLUP_FNS: { id: RollupFn; label: string; needsColumn: boolean }[] = [
  { id: 'count', label: 'Count linked', needsColumn: false },
  { id: 'sum', label: 'Sum', needsColumn: true },
  { id: 'avg', label: 'Average', needsColumn: true },
  { id: 'min', label: 'Minimum', needsColumn: true },
  { id: 'max', label: 'Maximum', needsColumn: true },
  { id: 'checked', label: 'Checked count', needsColumn: true },
]

export function buildLookup(columns: TableColumn[], rows: TableRow[]): TableLookup {
  const columnsByTable = new Map<string, TableColumn[]>()
  const rowsByTable = new Map<string, TableRow[]>()
  for (const column of [...columns].sort((a, b) => a.sort - b.sort)) {
    if (!columnsByTable.has(column.tableId)) columnsByTable.set(column.tableId, [])
    columnsByTable.get(column.tableId)!.push(column)
  }
  for (const row of [...rows].sort((a, b) => a.sort - b.sort)) {
    if (!rowsByTable.has(row.tableId)) rowsByTable.set(row.tableId, [])
    rowsByTable.get(row.tableId)!.push(row)
  }
  return { columnsByTable, rowsByTable }
}

export async function loadLookup(workspaceId: string): Promise<TableLookup> {
  const tableIds = await db.tableMetas.where('workspaceId').equals(workspaceId).primaryKeys()
  const columns = await db.tableColumns.where('tableId').anyOf(tableIds).toArray()
  const rows = await db.tableRows.where('tableId').anyOf(tableIds).toArray()
  return buildLookup(columns, rows)
}

// The value shown for a linked row: its first text column, else the first filled cell.
export function rowTitle(row: TableRow, columns: TableColumn[]): string {
  const text = columns.find(c => c.type === 'text' && String(row.cells[c.id] ?? '').trim())
  if (text) return String(row.cells[text.id]).trim()
  for (const column of columns) {
    if (column.type === 'relation' || column.type === 'rollup') continue
    const value = row.cells[column.id]
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim()
  }
  return 'Untitled'
}

export const linkedIds = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : typeof value === 'string' && value ? [value] : [])

export function linkedRows(row: TableRow, column: TableColumn, lookup: TableLookup): TableRow[] {
  if (column.type !== 'relation' || !column.relation) return []
  const targets = lookup.rowsByTable.get(column.relation.tableId) ?? []
  const ids = new Set(linkedIds(row.cells[column.id]))
  return targets.filter(r => ids.has(r.id))
}

export function linkedTitles(row: TableRow, column: TableColumn, lookup: TableLookup): { id: string; title: string }[] {
  const columns = column.relation ? (lookup.columnsByTable.get(column.relation.tableId) ?? []) : []
  return linkedRows(row, column, lookup).map(r => ({ id: r.id, title: rowTitle(r, columns) }))
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'boolean' ? (value ? 1 : 0) : Number(value)
  return Number.isFinite(n) ? n : null
}

// Aggregates the linked rows' target column; count needs no column.
export function computeRollup(row: TableRow, column: TableColumn, ownColumns: TableColumn[], lookup: TableLookup): number | null {
  if (column.type !== 'rollup' || !column.rollup) return null
  const relation = ownColumns.find(c => c.id === column.rollup!.relationColumnId)
  if (!relation || relation.type !== 'relation' || !relation.relation) return null
  const rows = linkedRows(row, relation, lookup)
  const { fn, targetColumnId } = column.rollup
  if (fn === 'count') return rows.length
  if (!targetColumnId) return null
  const values = rows.map(r => r.cells[targetColumnId])
  if (fn === 'checked') return values.filter(v => v === true || v === 'true').length
  const numbers = values.map(toNumber).filter((n): n is number => n !== null)
  if (!numbers.length) return null
  if (fn === 'sum') return numbers.reduce((a, b) => a + b, 0)
  if (fn === 'avg') return Math.round((numbers.reduce((a, b) => a + b, 0) / numbers.length) * 100) / 100
  if (fn === 'min') return Math.min(...numbers)
  return Math.max(...numbers)
}

// Plain display text for any cell, resolving relations and rollups.
export function cellText(row: TableRow, column: TableColumn, ownColumns: TableColumn[], lookup: TableLookup): string {
  if (column.type === 'relation') return linkedTitles(row, column, lookup).map(l => l.title).join('; ')
  if (column.type === 'rollup') {
    const value = computeRollup(row, column, ownColumns, lookup)
    return value === null ? '' : String(value)
  }
  const value = row.cells[column.id]
  if (value === null || value === undefined) return ''
  return typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value)
}

export async function setLink(rowId: string, columnId: string, targetId: string, on: boolean, multiple: boolean) {
  const row = await db.tableRows.get(rowId)
  if (!row) return
  const current = linkedIds(row.cells[columnId])
  const next = on ? (multiple ? [...new Set([...current, targetId])] : [targetId]) : current.filter(id => id !== targetId)
  await db.tableRows.put({ ...row, cells: { ...row.cells, [columnId]: next } })
}

// When a row is deleted, drop it from every relation cell that pointed at it.
export async function removeRowReferences(rowId: string, tableId: string) {
  const relationColumns = await db.tableColumns.filter(c => c.type === 'relation' && c.relation?.tableId === tableId).toArray()
  if (!relationColumns.length) return
  const byTable = new Map<string, TableColumn[]>()
  for (const column of relationColumns) {
    if (!byTable.has(column.tableId)) byTable.set(column.tableId, [])
    byTable.get(column.tableId)!.push(column)
  }
  await db.transaction('rw', db.tableRows, async () => {
    for (const [sourceTable, columns] of byTable) {
      await db.tableRows
        .where('tableId')
        .equals(sourceTable)
        .modify(row => {
          for (const column of columns) {
            const ids = linkedIds(row.cells[column.id])
            if (ids.includes(rowId)) row.cells[column.id] = ids.filter(id => id !== rowId)
          }
        })
    }
  })
}
