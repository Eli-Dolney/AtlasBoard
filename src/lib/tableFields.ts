import type { TableColumn, TableRow } from './db'
import type { FieldDef, FieldType } from './views'

const TYPE_MAP: Record<TableColumn['type'], FieldType> = {
  text: 'text',
  url: 'text',
  number: 'number',
  select: 'select',
  date: 'date',
  checkbox: 'checkbox',
}

export const DEFAULT_SELECT_OPTIONS = ['To Do', 'In Progress', 'Done']

// Table columns as view fields; ids are column ids so saved views survive renames.
export function tableFields(columns: TableColumn[]): FieldDef<TableRow>[] {
  return [...columns]
    .sort((a, b) => a.sort - b.sort)
    .map(column => ({
      id: column.id,
      label: column.name || 'Untitled',
      type: TYPE_MAP[column.type] ?? 'text',
      options: column.type === 'select' ? (column.options ?? DEFAULT_SELECT_OPTIONS).map(o => ({ id: o, label: o })) : undefined,
      get: row => row.cells[column.id],
    }))
}

export const tableViewScope = (tableId: string) => `table:${tableId}`
