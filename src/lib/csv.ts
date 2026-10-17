import type { TableColumn, TableRow } from './db'

export function csvEscape(value: unknown) {
  const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(headers: string[], rows: unknown[][]) {
  return [headers, ...rows].map(row => row.map(csvEscape).join(',')).join('\r\n') + '\r\n'
}

export function tableToCsv(columns: TableColumn[], rows: TableRow[]) {
  const ordered = [...columns].sort((a, b) => a.sort - b.sort)
  const body = [...rows]
    .sort((a, b) => a.sort - b.sort)
    .map(row =>
      ordered.map(column => {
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
