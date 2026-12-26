const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
const sumOf = (bytes: Uint8Array) => {
  let c = 0xffffffff
  for (const b of bytes) c = (table[(c ^ b) & 255] ?? 0) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export type Entry = { name: string; bytes: Uint8Array<ArrayBuffer> }

/** Packs files into one, without making them smaller. */
export const zip = (files: Entry[]): Blob => {
  const parts: Uint8Array<ArrayBuffer>[] = []
  const index: Uint8Array<ArrayBuffer>[] = []
  let at = 0
  /** The part of an entry that stands both in front of the file and in the list at the end. */
  const about = (name: Uint8Array, bytes: Uint8Array, sum: number, start: number, more: number) => {
    const head = new Uint8Array(start + 26 + more + name.length)
    const view = new DataView(head.buffer)
    view.setUint16(start, 20, true)
    view.setUint16(start + 2, 0x0800, true)
    view.setUint16(start + 8, 0x21, true)
    view.setUint32(start + 10, sum, true)
    view.setUint32(start + 14, bytes.length, true)
    view.setUint32(start + 18, bytes.length, true)
    view.setUint16(start + 22, name.length, true)
    head.set(name, start + 26 + more)
    return { head, view }
  }
  for (const { name, bytes } of files) {
    const title = new TextEncoder().encode(name)
    const sum = sumOf(bytes)
    const local = about(title, bytes, sum, 4, 0)
    local.view.setUint32(0, 0x04034b50, true)
    const central = about(title, bytes, sum, 6, 14)
    central.view.setUint32(0, 0x02014b50, true)
    central.view.setUint16(4, 20, true)
    central.view.setUint32(42, at, true)
    parts.push(local.head, bytes)
    index.push(central.head)
    at += local.head.length + bytes.length
  }
  const size = index.reduce((n, one) => n + one.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, at, true)
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' })
}
