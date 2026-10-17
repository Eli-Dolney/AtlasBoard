import type { TableColumn, TableRow } from './db'
import { cellText, type TableLookup } from './tableRelations'

export function csvEscape(value: unknown) {
  const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(headers: string[], rows: unknown[][]) {
  return [headers, ...rows].map(row => row.map(csvEscape).join(',')).join('\r\n') + '\r\n'
}

// With a lookup, relations export as linked row titles and rollups as values.
export function tableToCsv(columns: TableColumn[], rows: TableRow[], lookup?: TableLookup) {
  const ordered = [...columns].sort((a, b) => a.sort - b.sort)
  const body = [...rows]
    .sort((a, b) => a.sort - b.sort)
    .map(row =>
      ordered.map(column => {
        if (lookup && (column.type === 'relation' || column.type === 'rollup')) return cellText(row, column, ordered, lookup)
        const value = row.cells[column.id]
        if (column.type === 'checkbox') return value ? 'true' : 'false'
        return value
      })
    )
  return toCsv(
    ordered.map(c => c.name),
    body
  )
}
