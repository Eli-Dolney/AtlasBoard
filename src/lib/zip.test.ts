import { describe, expect, it } from 'vitest'
import { ZipWriter, crc32 } from './zip'

describe('zip writer', () => {
  it('computes the standard CRC32', () => {
    expect(crc32(new TextEncoder().encode('123456789')).toString(16)).toBe('cbf43926')
  })

  it('writes a valid stored archive with unique names', async () => {
    const zip = new ZipWriter()
    expect(zip.add('docs/a.md', 'hello')).toBe('docs/a.md')
    expect(zip.add('docs/a.md', 'again')).toBe('docs/a (2).md')
    const bytes = new Uint8Array(await zip.toBlob().arrayBuffer())
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50)
    expect(view.getUint16(bytes.length - 22 + 10, true)).toBe(2)
    expect(new TextDecoder().decode(bytes.slice(30, 39))).toBe('docs/a.md')
  })
})
