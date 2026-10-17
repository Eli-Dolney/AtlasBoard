// Minimal ZIP writer (stored, no compression) so exports need no dependency.
// Produces archives readable by Finder, Explorer, and every unzip tool.
type Entry = { name: string; data: Uint8Array; date: Date }

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(date: Date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  const day = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

export class ZipWriter {
  private entries: Entry[] = []
  private names = new Set<string>()

  add(name: string, content: string | Uint8Array, date = new Date()) {
    const data = typeof content === 'string' ? new TextEncoder().encode(content) : content
    let unique = name
    let counter = 2
    while (this.names.has(unique)) {
      const dot = name.lastIndexOf('.')
      unique = dot > name.lastIndexOf('/') ? `${name.slice(0, dot)} (${counter})${name.slice(dot)}` : `${name} (${counter})`
      counter += 1
    }
    this.names.add(unique)
    this.entries.push({ name: unique, data, date })
    return unique
  }

  get size() {
    return this.entries.length
  }

  toBlob() {
    const chunks: Uint8Array[] = []
    const central: Uint8Array[] = []
    let offset = 0
    const encoder = new TextEncoder()
    for (const entry of this.entries) {
      const nameBytes = encoder.encode(entry.name)
      const crc = crc32(entry.data)
      const { time, day } = dosDateTime(entry.date)
      const local = new DataView(new ArrayBuffer(30))
      local.setUint32(0, 0x04034b50, true)
      local.setUint16(4, 20, true) // version needed
      local.setUint16(6, 0x0800, true) // UTF-8 names
      local.setUint16(8, 0, true) // stored
      local.setUint16(10, time, true)
      local.setUint16(12, day, true)
      local.setUint32(14, crc, true)
      local.setUint32(18, entry.data.length, true)
      local.setUint32(22, entry.data.length, true)
      local.setUint16(26, nameBytes.length, true)
      local.setUint16(28, 0, true)
      chunks.push(new Uint8Array(local.buffer), nameBytes, entry.data)

      const dir = new DataView(new ArrayBuffer(46))
      dir.setUint32(0, 0x02014b50, true)
      dir.setUint16(4, 20, true)
      dir.setUint16(6, 20, true)
      dir.setUint16(8, 0x0800, true)
      dir.setUint16(10, 0, true)
      dir.setUint16(12, time, true)
      dir.setUint16(14, day, true)
      dir.setUint32(16, crc, true)
      dir.setUint32(20, entry.data.length, true)
      dir.setUint32(24, entry.data.length, true)
      dir.setUint16(28, nameBytes.length, true)
      dir.setUint16(30, 0, true)
      dir.setUint16(32, 0, true)
      dir.setUint16(34, 0, true)
      dir.setUint16(36, 0, true)
      dir.setUint32(38, 0, true)
      dir.setUint32(42, offset, true)
      central.push(new Uint8Array(dir.buffer), nameBytes)
      offset += 30 + nameBytes.length + entry.data.length
    }
    const centralSize = central.reduce((n, c) => n + c.length, 0)
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true)
    end.setUint16(8, this.entries.length, true)
    end.setUint16(10, this.entries.length, true)
    end.setUint32(12, centralSize, true)
    end.setUint32(16, offset, true)
    end.setUint16(20, 0, true)
    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' })
  }
}
