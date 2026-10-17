import { describe, expect, it } from 'vitest'
import { csvEscape, tableToCsv } from './csv'

describe('csv export', () => {
  it('escapes quotes, commas, and newlines', () => {
    expect(csvEscape('plain')).toBe('plain')
    expect(csvEscape('a,b')).toBe('"a,b"')
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""')
    expect(csvEscape('line\nbreak')).toBe('"line\nbreak"')
    expect(csvEscape(undefined)).toBe('')
  })

  it('writes columns in sort order with checkbox booleans', () => {
    const csv = tableToCsv(
      [
        { id: 'c2', tableId: 't', name: 'Done', type: 'checkbox', sort: 2 },
        { id: 'c1', tableId: 't', name: 'Name', type: 'text', sort: 1 },
      ],
      [
        { id: 'r2', tableId: 't', sort: 2, cells: { c1: 'Second', c2: false } },
        { id: 'r1', tableId: 't', sort: 1, cells: { c1: 'First, really', c2: true } },
      ]
    )
    expect(csv).toBe('Name,Done\r\n"First, really",true\r\nSecond,false\r\n')
  })
})
