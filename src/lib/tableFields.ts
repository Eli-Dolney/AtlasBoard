import type { TableColumn, TableRow } from './db'
import type { FieldDef, FieldType } from './views'
import { computeRollup, linkedIds, rowTitle, type TableLookup } from './tableRelations'

const TYPE_MAP: Record<TableColumn['type'], FieldType> = {
  text: 'text',
  url: 'text',
  number: 'number',
  select: 'select',
  date: 'date',
  checkbox: 'checkbox',
  relation: 'multiSelect',
  rollup: 'number',
}

export const DEFAULT_SELECT_OPTIONS = ['To Do', 'In Progress', 'Done']

// Table columns as view fields; ids are column ids so saved views survive
// renames. Relations filter and group by linked row; rollups sort as numbers.
export function tableFields(columns: TableColumn[], lookup?: TableLookup): FieldDef<TableRow>[] {
  const ordered = [...columns].sort((a, b) => a.sort - b.sort)
  return ordered.map(column => {
    if (column.type === 'relation') {
      const targetColumns = column.relation ? (lookup?.columnsByTable.get(column.relation.tableId) ?? []) : []
      const targetRows = column.relation ? (lookup?.rowsByTable.get(column.relation.tableId) ?? []) : []
      return {
        id: column.id,
        label: column.name || 'Untitled',
        type: 'multiSelect',
        options: targetRows.map(row => ({ id: row.id, label: rowTitle(row, targetColumns) })),
        get: row => linkedIds(row.cells[column.id]),
      }
    }
    if (column.type === 'rollup') {
      return { id: column.id, label: column.name || 'Untitled', type: 'number', get: row => (lookup ? computeRollup(row, column, ordered, lookup) : null) }
    }
    return {
      id: column.id,
      label: column.name || 'Untitled',
      type: TYPE_MAP[column.type] ?? 'text',
      options: column.type === 'select' ? (column.options ?? DEFAULT_SELECT_OPTIONS).map(o => ({ id: o, label: o })) : undefined,
      get: row => row.cells[column.id],
    }
  })
}

export const tableViewScope = (tableId: string) => `table:${tableId}`
