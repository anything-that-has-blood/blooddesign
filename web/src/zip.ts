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

const DAMAGED = 'This ZIP file is damaged. Save it again and try once more.'
/** What one file in a ZIP may become, and how many there may be. A small ZIP can hold far more than a browser can. */
const MOST_IN_ONE = 100_000_000
const MOST_FILES = 5000

/** Unpacks what a stream gives, and stops when it becomes too much. */
export const unpack = async (packed: Blob, how: CompressionFormat, most = MOST_IN_ONE): Promise<Blob> => {
  const parts: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  const reader = packed.stream().pipeThrough(new DecompressionStream(how)).getReader()
  while (true) {
    const { done, value } = await reader.read()
    if (done) return new Blob(parts)
    size += value.length
    if (size > most) {
      reader.cancel().catch(() => undefined)
      throw new Error('This file is too large to open here.')
    }
    parts.push(value)
  }
}

export type Packed = { name: string; open: () => Promise<Blob> }

/** The files in a ZIP. Each one is unpacked when somebody opens it. */
export const unzip = async (file: Blob): Promise<Packed[]> => {
  const from = Math.max(0, file.size - 65_557)
  const tail = new DataView(await file.slice(from).arrayBuffer())
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error(DAMAGED)
  const count = tail.getUint16(end + 10, true)
  const start = tail.getUint32(end + 16, true)
  const list = new DataView(await file.slice(start, start + tail.getUint32(end + 12, true)).arrayBuffer())
  if (count > MOST_FILES) throw new Error(`This ZIP has more than ${MOST_FILES.toLocaleString()} files.`)
  const all: Packed[] = []
  for (let i = 0, at = 0; i < count; i++) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== 0x02014b50) throw new Error(DAMAGED)
    const secret = (list.getUint16(at + 8, true) & 1) === 1
    const how = list.getUint16(at + 10, true)
    const size = list.getUint32(at + 20, true)
    const long = list.getUint16(at + 28, true)
    const head = list.getUint32(at + 42, true)
    if (at + 46 + long > list.byteLength) throw new Error(DAMAGED)
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, long)).replaceAll('\\', '/')
    at += 46 + long + list.getUint16(at + 30, true) + list.getUint16(at + 32, true)
    if (name.endsWith('/')) continue
    const open = async () => {
      if (secret) throw new Error('This ZIP has a password. Save it without one.')
      const local = new DataView(await file.slice(head, head + 30).arrayBuffer())
      if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw new Error(DAMAGED)
      const data = head + 30 + local.getUint16(26, true) + local.getUint16(28, true)
      const packed = file.slice(data, data + size)
      if (packed.size !== size || (how !== 0 && how !== 8)) throw new Error(DAMAGED)
      if (how === 0) return packed
      return unpack(packed, 'deflate-raw').catch((error) => {
        throw error instanceof TypeError ? new Error(DAMAGED) : error
      })
    }
    all.push({ name, open })
  }
  return all
}
