/** Reads and writes the styles that hold several things in one value: shadows, fills and filters. No page is needed here. */
import type { Style } from './engine'

/** Splits at commas or spaces that are not inside brackets or quotes. */
export const split = (value: string, at: ',' | ' ' | '/'): string[] => {
  const out: string[] = []
  let part = ''
  let depth = 0
  let quote = ''
  for (const c of value) {
    if (quote) quote = c === quote ? '' : quote
    else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === at && depth === 0) {
      out.push(part.trim())
      part = ''
      continue
    }
    part += c
  }
  out.push(part.trim())
  return at === ' ' ? out.filter((one) => one !== '') : out
}

/** Words that stand for a whole value, and are nothing beside others. */
const isWhole = (word: string) => /^(none|inherit|initial|unset|revert|revert-layer)$/i.test(word)
const isEmpty = (value: string) => /^(|none|initial)$/i.test(value.trim())

/** The parts of a list, none for a value that shows nothing, or undefined for one that cannot be taken apart. */
const listOf = (value: string): string[] | undefined => {
  if (isEmpty(value)) return []
  const parts = split(value, ',')
  return parts.some((part) => part === '' || isWhole(part)) ? undefined : parts
}

/** What kind of value a name stands for, or an empty text. */
export type KindOf = (name: string) => string

const varName = (word: string) => /^var\(\s*--([\w-]+)\s*\)$/.exec(word)?.[1] ?? ''
const isLength = (word: string, kindOf: KindOf) =>
  /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?[a-z]*$/i.test(word) ||
  /^(calc|min|max|clamp)\(/i.test(word) ||
  /^(size|number)$/.test(kindOf(varName(word)))
const isTint = (word: string, kindOf: KindOf) =>
  /^#[\da-f]{3,8}$/i.test(word) ||
  /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i.test(word) ||
  (/^[a-z]+$/i.test(word) && !isWhole(word)) ||
  kindOf(varName(word)) === 'color'

// ── Shadows ──

export type Shadow = { inset: boolean; x: string; y: string; blur: string; spread: string; color: string }

/** One shadow, or undefined for what the fields could not show, such as a value of the design that is a whole shadow. */
export const readShadow = (css: string, kindOf: KindOf = () => ''): Shadow | undefined => {
  const words = split(css, ' ')
  const inset = words.filter((w) => w.toLowerCase() === 'inset').length
  const ends = [words[0], words.at(-1)].some((w) => w?.toLowerCase() === 'inset')
  if (inset > 1 || (inset === 1 && !ends)) return undefined
  const rest = words.filter((w) => w.toLowerCase() !== 'inset')
  const long = rest.map((w) => isLength(w, kindOf))
  const from = long.indexOf(true)
  const lengths = rest.filter((_, i) => long[i])
  const [color = '', ...others] = rest.filter((_, i) => !long[i])
  if (lengths.length < 2 || lengths.length > 4 || others.length > 0) return undefined
  if (color !== '' && !isTint(color, kindOf)) return undefined
  if (long.lastIndexOf(true) - from + 1 !== lengths.length) return undefined
  const [x = '0px', y = '0px', blur = '0px', spread = '0px'] = lengths
  return { inset: inset === 1, x, y, blur, spread, color }
}

export const writeShadow = (s: Shadow): string =>
  [s.inset ? 'inset' : '', s.x, s.y, s.blur, s.spread, s.color].filter((w) => w !== '').join(' ')

/** The shadows of a value as they are written, the one on top first. */
export const readShadows = listOf

// ── Filters ──

/** The size of the blur in a filter, or undefined if the value cannot be taken apart or blurs more than once. */
export const blurOf = (value: string): string | undefined => {
  if (isEmpty(value)) return ''
  const parts = split(value, ' ')
  if (parts.some((part) => !/^[a-z-]+\(.*\)$/i.test(part))) return undefined
  const all = parts.filter((part) => /^blur\(/i.test(part))
  return all.length > 1 ? undefined : (all[0]?.slice(5, -1).trim() ?? '')
}

/** The filter with another blur, or without one. All else in it stays. */
export const withBlur = (value: string, blur: string): string => {
  if (blurOf(value) === undefined) return value
  const parts = isEmpty(value) ? [] : split(value, ' ')
  const at = parts.findIndex((part) => /^blur\(/i.test(part))
  const fresh = blur === '' ? [] : [`blur(${blur})`]
  if (at < 0) parts.push(...fresh)
  else parts.splice(at, 1, ...fresh)
  return parts.join(' ')
}

// ── Fills ──

/** One image of a background, the one on top first. Empty texts are what CSS takes when nothing is said. */
export type Fill = { image: string; size: string; position: string; repeat: string }

const PARTS = ['size', 'position', 'repeat'] as const
const usual = { size: 'auto', position: '0% 0%', repeat: 'repeat' }

/** What a set of fills is written into. The plain colour below them is `background-color`, which stays on its own. */
export const FILL_KEYS = [
  'background',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
]

const isImage = (word: string) => /^((repeating-)?(linear|radial|conic)-gradient|url)\(.*\)$/i.test(word)

/** A layer of the short form: an image, then maybe its place, its size and how it repeats. */
const readShort = (layer: string): Fill | undefined => {
  const [head = '', tail, more] = split(layer, '/')
  const [image = '', ...rest] = split(head, ' ')
  if (!isImage(image) || more !== undefined) return undefined
  const repeats = /^(no-repeat|repeat|repeat-x|repeat-y|round|space)$/
  const sizes = /^(cover|contain|auto|[\d.]+[a-z%]*)$/
  const places = /^(left|right|top|bottom|center|-?[\d.]+[a-z%]*)$/
  const after = tail === undefined ? [] : split(tail, ' ')
  const size = after.filter((w) => sizes.test(w))
  const late = after.slice(size.length)
  const repeat = [...rest.filter((w) => repeats.test(w)), ...late]
  const position = rest.filter((w) => !repeats.test(w))
  if (tail !== undefined && (size.length === 0 || size.length > 2 || position.length === 0)) return undefined
  if (late.some((w) => !repeats.test(w)) || !position.every((w) => places.test(w))) return undefined
  if (repeat.length > 2 || position.length > 2) return undefined
  return { image, size: size.join(' '), position: position.join(' '), repeat: repeat.join(' ') }
}

/** The images of a background, or undefined if they cannot be told apart reliably. */
export const readFills = (look: Style): Fill[] | undefined => {
  const keys = Object.keys(look)
  const short = look.background ?? ''
  const long = look['background-image'] ?? ''
  const from = keys.indexOf('background')
  // The short form takes away what was said before it.
  const later = (key: string) => (keys.indexOf(key) > from ? (look[key] ?? '') : '')
  if (short !== '' && long !== '' && !(isEmpty(short) && later('background-image') !== '')) return undefined
  const layers = listOf(isEmpty(short) ? long : short)
  if (!layers) return undefined
  const out: Fill[] = []
  for (const layer of layers) {
    const one = isEmpty(short) ? { image: layer, size: '', position: '', repeat: '' } : readShort(layer)
    if (!one) return undefined
    out.push(one)
  }
  for (const part of PARTS) {
    const value = later(`background-${part}`)
    if (value === '' || isWhole(value)) continue
    const all = split(value, ',')
    // Nobody can see how many values a name holds.
    const unclear = all.length > 1 && layers.some((layer) => layer.startsWith('var('))
    if (unclear || all.some((one) => one === '' || isWhole(one) || one.includes('var('))) return undefined
    // A list that is too short begins again.
    out.forEach((fill, i) => {
      fill[part] = all[i % all.length] ?? ''
    })
  }
  return out
}

/** The styles for these fills. An empty value takes a style away. */
export const writeFills = (fills: Fill[]): Style => {
  const out: Style = { background: '', 'background-image': fills.map((f) => f.image).join(', ') }
  for (const part of PARTS) {
    const all = fills.map((f) => f[part] || usual[part])
    const [first = ''] = all
    const same = all.every((one) => one === first)
    out[`background-${part}`] = same ? (first === usual[part] ? '' : first) : all.join(', ')
  }
  return out
}

/** The colour of a fill that is one colour all over, which CSS only knows as a gradient from it to itself. */
export const plainColor = (image: string): string => {
  const inside = /^linear-gradient\((.*)\)$/i.exec(image)?.[1]
  const [a = '', b, more] = split(inside ?? '', ',')
  return a !== '' && a === b && more === undefined && split(a, ' ').length === 1 ? a : ''
}
export const fillOf = (color: string) => `linear-gradient(${color}, ${color})`

// ── A style on several layers ──

const BORDER = [
  ...['border-width', 'border-style', 'border-color', 'border-top', 'border-right', 'border-bottom', 'border-left'],
  ...['border-radius', 'border-top-left-radius', 'border-top-right-radius'],
  ...['border-bottom-right-radius', 'border-bottom-left-radius', 'outline', 'outline-offset'],
]
const EFFECTS = ['opacity', 'box-shadow', 'filter', 'backdrop-filter', 'mix-blend-mode']
const FILL = [
  ...FILL_KEYS,
  ...['background-color', 'background-clip', '-webkit-background-clip', '-webkit-text-fill-color'],
  ...['fill', 'stroke', 'stroke-width'],
]
const TYPE = [
  ...['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric'],
  ...['font-feature-settings', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration'],
  'text-shadow',
]

/** The styles that go along when a style is copied. Fill and type mean something else on another kind of layer. */
export const looksOf = (sameKind: boolean): string[] => [...BORDER, ...EFFECTS, ...(sameKind ? [...FILL, ...TYPE] : [])]

/** What shows nothing in a copy of a component, where an empty value brings back that of the component. */
const NOTHING: Style = {
  background: 'none',
  'background-color': 'transparent',
  'background-image': 'none',
  'border-width': '0px',
  'border-style': 'none',
  'box-shadow': 'none',
  filter: 'none',
  'backdrop-filter': 'none',
  'mix-blend-mode': 'normal',
  opacity: '1',
  outline: 'none',
  'text-decoration': 'none',
  'min-width': 'auto',
  'min-height': 'auto',
  'max-width': 'none',
  'max-height': 'none',
}
const nothing = (key: string) => NOTHING[key] ?? (TYPE.includes(key) ? 'inherit' : 'initial')

/**
 * The changes, in their order, that give `keys` of a layer the values of `to` and take away the others.
 * `copy` says that the layer shows a component.
 */
export const changesFor = (look: Style, keys: string[], to: Style, copy: boolean): [string, string][] => {
  const old = Object.keys(look).filter((key) => keys.includes(key))
  const fresh = Object.entries(to).filter(([key, value]) => keys.includes(key) && value !== '')
  const changed = fresh.filter(([key, value]) => look[key] !== value)
  const gone = old.filter((key) => !to[key])
  if (copy)
    return [
      ...gone.filter((key) => look[key] !== nothing(key)).map((key): [string, string] => [key, nothing(key)]),
      ...changed,
    ]
  // CSS is read in its order, and the short form of the background takes the colour with it when it goes.
  const kept = old.filter((key) => !gone.includes(key))
  const order = [...kept, ...fresh.map(([key]) => key).filter((key) => !kept.includes(key))]
  const settled = fresh.every(([key], i) => order[i] === key) && !gone.includes('background')
  // From the last to the first, so that undo brings them back in the order that they had.
  const away = (settled ? gone : old).reverse().map((key): [string, string] => [key, ''])
  return [...away, ...(settled ? changed : fresh)]
}
