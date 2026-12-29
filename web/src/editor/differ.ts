import { at, CODE_MS, within } from '../route'
import { heard, type Op, placed } from './engine'
import { openDesk } from './wasm'

/** One value that is different. The keys are those of `Edit` in `engine/diff.blood`. */
export type Edit = { key: string; was: string; now: string }
export type How = 'new' | 'gone' | 'different'
/** Something that is new, gone or different. In a screen or a component, `layers` has those for which that is so. */
export type Difference = { id: string; title: string; how: How; edits?: Edit[]; layers?: Difference[] }
export type Group = 'screens' | 'components' | 'values' | 'pages' | 'typefaces'
export type Comparison = Partial<Record<Group, Difference[]>>
/** The outermost layer around another one, and what both are called. A layer that is not there has no name. */
export type Spot = { top: string; title: string; screen: string }
type What = 'layer' | 'screen' | 'value' | 'page' | 'typeface'

type Methods = {
  /** A design as text, for `keep` right after it. */
  doc: [Uint8Array, boolean]
  keep: [{ form: string }, boolean]
  compare: [{ from: string; to: string }, Comparison]
  /** A screen or a component as a page in which each layer has its id, or an empty text. */
  look: [{ form: string; id: string; theme: string }, string]
  spot: [{ form: string; id: string }, Spot]
  back: [{ from: string; to: string; what: What; id: string }, { ops: Op[]; why: string }]
}

/** What compares designs is WebAssembly of its own, and comes when somebody needs it. */
let code: Promise<WebAssembly.Module> | undefined
const compiled = () => {
  code ??= within(CODE_MS, WebAssembly.compileStreaming(fetch(at('/differ.wasm')))).catch(() => {
    code = undefined
    throw new Error('The part that compares designs did not load. Check the connection and try again.')
  })
  return code
}

/** Several forms of one design, each under a name. */
export class Differ {
  private constructor(private readonly desk: Awaited<ReturnType<typeof openDesk>>) {}

  static async open(): Promise<Differ> {
    return new Differ(await openDesk(await compiled()))
  }

  private ask<M extends keyof Methods>(method: M, args: Methods[M][0]): Methods[M][1] {
    return heard(this.desk.call(method, args))
  }

  keep(form: string, doc: string) {
    this.ask('doc', new TextEncoder().encode(doc))
    this.ask('keep', { form })
  }

  compare(from: string, to: string) {
    return this.ask('compare', { from, to })
  }

  look(form: string, id: string, dark: boolean) {
    return placed(this.ask('look', { form, id, theme: dark ? 'dark' : '' }))
  }

  spot(form: string, id: string) {
    return this.ask('spot', { form, id })
  }

  /** The changes of `to` that bring something back from `from`. */
  back(from: string, to: string, what: What, id: string): Op[] {
    const { ops, why } = this.ask('back', { from, to, what, id })
    if (why) throw new Error(`This cannot come back: ${why}.`)
    return ops
  }
}

const NAMES: Record<string, string> = {
  in: 'Inside',
  order: 'Place',
  of: 'Component',
  src: 'Picture',
  stands_for: 'Code',
  tag: 'Element',
  option: 'Option of',
  dark: 'Value in dark',
  min: 'Least',
  max: 'Most',
  range: 'Slider',
  gone: 'Whether it is there',
  fits: 'Whether it fits',
  system: 'Design system',
}
const plain = (key: string) => key.replaceAll('-', ' ')
const capital = (text: string) => `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`

/** What a key means. `titleOf` names a layer of a component that an instance changes. */
export const wordsOf = (key: string, titleOf: (id: string) => string): string => {
  const [head = '', ...rest] = key.split('.')
  const name = rest.join('.')
  if (name === 'order') return 'Order of its styles'
  if (head === 'style') return capital(plain(name))
  if (head === 'hover') return `${capital(plain(name))}, under the pointer`
  if (head === 'press') return `${capital(plain(name))}, while pressed`
  if (head === 'over') {
    const [child = '', ...more] = name.split('/')
    return `“${titleOf(child)}”: ${wordsOf(more.length > 1 ? `over.${more.join('/')}` : more.join(), titleOf).toLowerCase()}`
  }
  return NAMES[key] ?? capital(plain(key))
}

export const HOWS: Record<How, string> = { new: 'New', gone: 'Gone', different: 'Changed' }
