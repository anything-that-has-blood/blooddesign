/** What a font file says about itself, as far as it can be read. People can correct all of it. */
export type Letters = { family: string; weight: string; italic: boolean }

export const FONT_FILES = '.woff2,.woff,.ttf,.otf'
export const isFont = (file: File) => /\.(woff2?|ttf|otf)$/i.test(file.name)

/** A name without what would need care in a style sheet. The server cleans it in the same way. */
export const cleanFamily = (text: string) =>
  text
    .replace(/[^\w-]+/g, ' ')
    .trimStart()
    .slice(0, 60)
    .trim()

const names: [RegExp, string][] = [
  [/thin|hairline/i, '100'],
  [/(extra|ultra)[ _-]?light/i, '200'],
  [/(semi|demi)[ _-]?bold/i, '600'],
  [/(extra|ultra)[ _-]?bold/i, '800'],
  [/light/i, '300'],
  [/medium/i, '500'],
  [/black|heavy/i, '900'],
  [/bold/i, '700'],
]

/** What the name of a file tells, such as `AcmeSans-SemiBoldItalic.woff2`. */
export const fromName = (name: string): Letters => {
  const plain = name.replace(/\.\w+$/, '')
  const cut = plain.search(
    /[ _-]*(\[|\b|_|(?<=[a-z])(?=[A-Z]))(variable|vf|wght|thin|hairline|(extra|ultra|semi|demi)?[ _-]?(light|bold)|regular|normal|book|medium|black|heavy|italic|oblique|[1-9]00(?!\d))/i,
  )
  const family = (cut > 0 ? plain.slice(0, cut) : plain).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ')
  const rest = cut > 0 ? plain.slice(cut) : ''
  return {
    family: cleanFamily(family),
    weight: /variable|vf|wght/i.test(rest)
      ? '100 900'
      : (names.find(([is]) => is.test(rest))?.[1] ?? rest.match(/[1-9]00(?!\d)/)?.[0] ?? '400'),
    italic: /italic|oblique/i.test(rest),
  }
}

const inflate = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()

type Tables = (name: string) => Promise<DataView | undefined>

/** The tables of a TTF, an OTF or a WOFF file. */
const tablesOf = (data: ArrayBuffer): Tables => {
  const view = new DataView(data)
  const woff = view.getUint32(0) === 0x774f4646
  const count = view.getUint16(woff ? 12 : 4)
  return async (name) => {
    for (let i = 0; i < count; i++) {
      const at = woff ? 44 + i * 20 : 12 + i * 16
      if (String.fromCharCode(...new Uint8Array(data, at, 4)) !== name) continue
      if (!woff) return new DataView(data, view.getUint32(at + 8), view.getUint32(at + 12))
      const packed = new Uint8Array(data, view.getUint32(at + 4), view.getUint32(at + 8))
      return packed.length < view.getUint32(at + 12)
        ? new DataView(await inflate(packed))
        : new DataView(data, packed.byteOffset, packed.length)
    }
    return undefined
  }
}

/** The name of the typeface. The one for all of its weights is better than the one for four of them. */
const familyIn = (name: DataView) => {
  const texts = name.getUint16(4)
  let best = ''
  let rank = 0
  for (let i = 0; i < name.getUint16(2); i++) {
    const at = 6 + i * 12
    const [platform, language, id] = [name.getUint16(at), name.getUint16(at + 4), name.getUint16(at + 6)]
    if (id !== 1 && id !== 16) continue
    const mine = (id === 16 ? 4 : 0) + (platform === 3 ? 1 : 0) + (language === 0x409 ? 2 : 0) + 1
    if (mine <= rank) continue
    const bytes = new Uint8Array(name.buffer, name.byteOffset + texts + name.getUint16(at + 10), name.getUint16(at + 8))
    const text = cleanFamily(new TextDecoder(platform === 1 ? 'macintosh' : 'utf-16be').decode(bytes))
    if (text) [best, rank] = [text, mine]
  }
  return best
}

/** The weights that a variable font has. */
const rangeIn = (fvar: DataView) => {
  for (let i = 0; i < fvar.getUint16(8); i++) {
    const at = fvar.getUint16(4) + i * fvar.getUint16(10)
    if (fvar.getUint32(at) === 0x77676874) return [fvar.getInt32(at + 4), fvar.getInt32(at + 12)].map((n) => n >> 16)
  }
  return undefined
}

/** Whether a WOFF2 file has axes. Its tables are packed in a way that few browsers open, but their list is not. */
const isVariable = (data: Uint8Array) => {
  let at = 48
  const size = () => {
    let n = 0
    for (let i = 0; i < 5; i++) {
      const b = data[at++] ?? 0
      n = n * 128 + (b & 127)
      if (b < 128) break
    }
    return n
  }
  for (let i = 0; i < (data[12] ?? 0) * 256 + (data[13] ?? 0); i++) {
    const flags = data[at++] ?? 0
    const table = flags & 63
    if (table === 47) return true
    if (table === 63) at += 4
    size()
    const glyphs = table === 10 || table === 11
    if (glyphs ? flags >> 6 !== 3 : flags >> 6 !== 0) size()
  }
  return false
}

export const lettersOf = async (file: File): Promise<Letters> => {
  const told = fromName(file.name)
  try {
    const data = await file.arrayBuffer()
    const kind = new DataView(data).getUint32(0)
    if (kind === 0x774f4632) return isVariable(new Uint8Array(data)) ? { ...told, weight: '100 900' } : told
    const table = tablesOf(data)
    const [name, os2, fvar] = [await table('name'), await table('OS/2'), await table('fvar')]
    const range = fvar && rangeIn(fvar)
    const weight = os2?.getUint16(4) ?? 0
    return {
      family: (name && familyIn(name)) || told.family,
      weight: range ? range.join(' ') : weight >= 1 && weight <= 1000 ? `${weight}` : told.weight,
      italic: os2 ? (os2.getUint16(62) & 1) === 1 : told.italic,
    }
  } catch {
    return told
  }
}
