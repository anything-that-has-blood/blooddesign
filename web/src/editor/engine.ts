import { at } from '../route'
import { loadCode } from './load'
import { openDesk } from './wasm'

export type Kind = 'frame' | 'text' | 'image' | 'svg' | 'instance' | 'live'
/** A version of a frame for another size, or nothing. */
export type Size = '' | 'tablet' | 'phone'
export type Style = Record<string, string>
export type DesignNode = {
  id: string
  kind: Kind
  parent: string
  name?: string
  tag?: string
  text?: string
  src?: string
  link?: string
  /** How the next frame comes: a kind and its milliseconds. */
  motion?: string
  of?: string
  size?: Size
  style?: Style
  hover?: Style
  press?: Style
  over?: Record<string, string>
  theme?: string
  hidden?: boolean
  locked?: boolean
  component?: boolean
  backdrop?: boolean
  option?: string
  family?: string
  variant?: string
  stands_for?: CodeLink
  origin?: string
}
export type Page = { id: string; name: string }
/** A value that is not in the design system. */
export type Breach = {
  node: string
  key: string
  value: string
  why: string
  /** The closest value of the system, such as `--accent`. */
  near?: string
  exact: boolean
  /** In a drawing or a live frame, which have colours of their own. */
  hint: boolean
}
export type Stray = { breach: Breach; page: string; screen: string; title: string }
/** What is outside in a whole design. `same` counts those that the system has too, and `list` ends after some thousand. */
export type Outside = { count: number; same: number; hints: number; list: Stray[] }
/** What a design has three times or more without a name. `job` is what a value does, and the first of `ids` becomes the component. */
export type Repeats = {
  values: { name: string; job: string; value: string; count: number }[]
  parts: { name: string; ids: string[] }[]
}
/** The code that a component stands for. `props` has the properties in code for each variant, and for all with an empty name. */
export type CodeLink = { from: string; name: string; props?: Record<string, Record<string, string>>; text?: string }
export type Component = {
  id: string
  name: string
  family: string
  variant: string
  origin: string
  stands_for?: CodeLink
}
export type Parts = { system: string; edition: number; tokens: Token[]; nodes: DesignNode[] }
export type Token = {
  name: string
  value: string
  dark?: string
  kind: 'color' | 'size' | 'number' | 'font' | 'shadow' | 'text'
  min?: number
  max?: number
  step?: number
}
/** A file of a typeface that somebody brought. */
export type Face = { family: string; weight?: string; italic: boolean; src: string }
export type Op =
  | { op: 'add'; node: DesignNode; before?: string }
  | { op: 'set'; id: string; key: string; value: string }
  | { op: 'move'; id: string; parent: string; before?: string }
  | { op: 'remove'; id: string }
  | { op: 'add_page'; page: Page; before?: string }
  | { op: 'name_page'; id: string; name: string }
  | { op: 'remove_page'; id: string }
  | { op: 'move_page'; id: string; before?: string }
  | { op: 'set_token'; token: Token }
  | { op: 'remove_token'; name: string }
  | { op: 'move_token'; name: string; before?: string }
  | { op: 'rename_token'; name: string; to: string }
  | { op: 'set_face'; face: Face }
  | { op: 'remove_face'; face: Face }
/** A picture on the canvas, in pixels of the screen, and what it has loaded. The side 0 is the whole picture. */
export type Shown = { w: number; h: number; own_w: number; own_h: number; side: number; near: boolean }
/** Which copy it should have, and whether that one was not made yet. */
export type Choice = { side: number; again?: boolean }

export type Patch = {
  id: string
  gone: boolean
  parent?: string
  before?: string
  css?: string
  kind?: Kind
  html?: string | null
  src?: string
  theme?: string
}
export type Picture = {
  patches: Patch[]
  tokens?: string | null
  fonts?: string[] | null
  faces?: string | null
  tree: boolean
}
export type Layer = {
  id: string
  parent: string
  depth: number
  kind: Kind
  title: string
  kids: number
  hidden: boolean
  locked: boolean
  component: boolean
  option: string
  size: Size
  of: string
}
export type Whereabouts = { id: string; page: string; screen: string; title: string }
export type Screen = { id: string; title: string; page: string; w: number; h: number; sizes?: Version[] }
export type Version = { id: string; size: Size; w: number }
export type About = {
  pages: Page[]
  tokens: Token[]
  components: Component[]
  faces: Face[]
  page: string
  can_undo: boolean
  can_redo: boolean
}
export type Seen = {
  node: DesignNode
  look: Style
  parent: Style | null
  title: string
  inside: string
  size: Size
  differs: string[]
  /** For a frame on a page and its versions for other sizes: the frame, and those versions. */
  home: string
  sizes: Version[]
}
export type GodotScene = {
  name: string
  scene: string
  files: { path: string; text?: string; src?: string }[]
  notes: string[]
}
export type Tx = { tag: string; ops: Op[] }

export type FigmaPage = { id: string; name: string; layers: number; on: boolean }
export type FigmaPlaced = { ids: string[]; notes: string[]; trouble: string }
/** What became of a picture that went to the server. */
export type FigmaSent = { name?: string; status?: number; said?: string; id?: string }

/** The methods of the engine: what each takes and gives. */
type Methods = {
  /** The design as text, for `open` or `reload` right after it. */
  doc: [Uint8Array, boolean]
  open: [{ seq: number; me: string }, boolean]
  /** The number of the last change that is in the design. */
  seq: [null, number]
  change: [{ ops: Op[]; group: string }, boolean]
  send: [null, Tx | null]
  last: [null, Tx | null]
  remote: [{ seq: number; tag: string; ops: Op[] }, boolean]
  reload: [{ seq: number }, boolean]
  undo: [null, boolean]
  redo: [null, boolean]
  picture: [null, Picture]
  mount: [{ id: string }, string]
  layers: [null, Layer[]]
  screens: [null, Screen[]]
  about: [null, About]
  /** The page of layers, the screen that they are on, and their names. Those that are gone are not in it. */
  whereabouts: [{ ids: string[] }, Whereabouts[]]
  seen: [{ id: string }, Seen | null]
  copy: [{ ids: string[] }, DesignNode[]]
  paste: [{ nodes: DesignNode[]; parent: string; before: string }, string[]]
  options: [{ id: string; count: number }, string[]]
  choose: [{ id: string }, boolean]
  /** The columns or rows that CSS names, or nothing when it says more than people can set here. */
  tracks: [{ css: string }, Track[] | null]
  tracks_css: [{ tracks: Track[] }, string]
  /** Makes one drawing of several shapes, from back to front. */
  combine: [Combining, { id: string; trouble: string }]
  adopt: [{ parts: Parts; ids: string[] }, string[]]
  renew: [Parts, boolean]
  size: [{ id: string; size: Size }, string[]]
  /** Arranges new layers of a version, and says whether there were any. */
  fit: [{ id: string }, boolean]
  /** Takes away what a version changes in a layer. With `keep` all sizes get it first. */
  settle: [{ id: string; child: string; keep: boolean }, boolean]
  swap: [{ id: string; to: string }, boolean]
  /** Gives the design those of these files that it names and does not have. Undo leaves them alone. */
  faces: [{ faces: Face[] }, boolean]
  detach: [{ id: string }, string[]]
  /** Where layers from Figma are about to go. The engine remembers pictures and answers for the whole visit. */
  copies: [Shown[], Choice[]]
  /** From which zoom on the names of screens fit. */
  names: [{ x: number; y: number; w: number; h: number; wide: number; least: number; name: boolean }[], number[]]
  figma_start: [{ workspace: string; fonts: string[]; memory: string }, boolean]
  /** Takes the layers from the engine that has the file, and gives the fonts to ask about. */
  figma_hold: [Uint8Array, { turn: number; fonts: string[]; lines: number; trouble: string }]
  figma_fonts: [{ turn: number; google: boolean }, boolean]
  figma_next: [FigmaSent & { turn: number }, { name: string; wait: number; said: string }]
  /** Puts them on pages of their own, or beside other layers. */
  figma_place: [{ turn: number; parent?: string; before?: string; flows?: boolean; group: string }, FigmaPlaced]
  figma_memory: [null, string]
  import: [
    { html: string; parent: string; before: string; instead: string; group?: string },
    { ids: string[]; left_out: string[] },
  ]
  /** Keeps the components of a design system, for `shelf_html`: one of them as a page. */
  shelf: [Parts, boolean]
  shelf_html: [{ id: string; theme: string }, string]
  html: [{ ids: string[]; title: string; theme: string; use: 'code' | 'picture' | 'play' | 'marked' }, string]
  /** The address of a link as a design keeps it, or an empty text. */
  link: [{ id: string }, string]
  /** Why a text cannot be the link to code of a component, or an empty text. */
  code_trouble: [{ id: string }, string]
  react: [{ id: string }, { name: string; jsx: string; css: string }]
  godot: [{ id: string; dark: boolean }, GodotScene]
  outside: [{ system: Token[] }, Outside]
  /** The same for one layer, also for one in a copy of a component. */
  outside_here: [{ system: Token[]; id: string }, Breach[]]
  /** Puts the closest value there, or without a place all that are the same, and says whether that changed something. */
  correct: [{ system: Token[]; node?: string; key?: string; value?: string }, boolean]
  has_dark: [null, boolean]
  /** The screens of a page and their versions for other sizes. */
  screens_on: [{ id: string }, string[]]
  /** What is wrong on screens, from what `measure.js` wrote down. */
  findings: [{ screen: string; dark: boolean; parts: unknown[] }[], Finding[]]
  /** Gives the layers of a finding its better value, and says whether that changed something. */
  repair: [Finding, boolean]
  repeats: [null, Repeats]
  /** Gives names to what repeats, in one step, and says whether that changed something. */
  gather: [Repeats, boolean]
  save: [null, string]
}
/** Something that the checks found. `better` is a value that would do. */
export type Finding = {
  key: string
  rule: 'contrast' | 'fit' | 'space'
  title: string
  why: string
  nodes: string[]
  screen: string
  dark: boolean
  now?: string
  better?: string
  paint?: string
  gain?: string
}
/** A column or a row of a grid: a share of the room, pixels, or as large as what is in it. */
export type Track = { kind: 'share' | 'fixed' | 'fits'; size: number }
export type Way = 'union' | 'subtract' | 'intersect' | 'exclude'
/** Shapes as they lie on the canvas, and where the result goes. */
export type Combining = {
  how: Way
  shapes: { id: string; x: number; y: number; w: number; h: number; turn: number; corners: string[]; rim: number[] }[]
  parent: string
  before: string
  x: number
  y: number
  laid: boolean
}
export type Engine = <M extends keyof Methods>(method: M, args: Methods[M][0]) => Methods[M][1]

/** The compiled engine. The server names its version in the page, so that a browser can keep it. */
const compile = () =>
  loadCode(
    document.querySelector<HTMLMetaElement>('meta[name=engine]')?.content ?? at('/engine.wasm'),
    'The editor did not load',
  )
let code: Promise<WebAssembly.Module> | undefined = compile()
/** When it did not load, the next one who needs it tries again. */
const compiled = () => {
  code ??= compile()
  return code.catch((error) => {
    code = undefined
    throw error
  })
}
code.catch(() => undefined)

const read = new TextDecoder()
/** What the engine answered. It says so when something is wrong. */
export const heard = (bytes: Uint8Array, asked = '') => {
  const answer = JSON.parse(read.decode(bytes))
  if (answer && typeof answer === 'object' && 'error' in answer) throw new Error(asked + answer.error)
  return answer
}

export const openEngine = async (doc: string, seq: number, me: string): Promise<Engine> => {
  const desk = await openDesk(await compiled())
  const engine: Engine = (method, args) => heard(desk.call(method, args), `${method}: `)
  engine('doc', new TextEncoder().encode(doc))
  engine('open', { seq, me })
  return engine
}

/** The style sheet of a typeface. The server has those of the list, and sends on to Google Fonts for others. */
export const fontLink = (name: string) => {
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = at(`/fonts/${encodeURIComponent(name.replaceAll(' ', '-'))}.css`)
  return link
}

/** The engine does not know in which folder the page is. */
export const placed = (html: string) =>
  at('') === '' ? html : html.replaceAll(/(href=(?:"|&quot;|&amp;quot;))\/fonts\//g, `$1${at('/fonts/')}`)

export const px = (value: string | undefined): number => Number.parseFloat(value ?? '') || 0
export const round = (n: number, steps = 1) => Math.round(n * steps) / steps
