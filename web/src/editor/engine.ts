import { at } from '../route'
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
  origin?: string
}
export type Page = { id: string; name: string }
export type Component = { id: string; name: string; family: string; variant: string; origin: string }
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
  | { op: 'set_token'; token: Token }
  | { op: 'remove_token'; name: string }
  | { op: 'rename_token'; name: string; to: string }
  | { op: 'set_face'; face: Face }
  | { op: 'remove_face'; face: Face }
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
export type Screen = { id: string; title: string; page: string; w: number; sizes?: Version[] }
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
}
export type GodotScene = {
  name: string
  scene: string
  files: { path: string; text?: string; src?: string }[]
  notes: string[]
}
export type Tx = { tag: string; ops: Op[] }

export type FigmaPage = { id: string; name: string; layers: number }
/** A page of a Figma file as the engine took it. Only the engine looks into the rest. */
export type FigmaTaken = { name: string; pictures: string[]; fonts: string[] }
type FigmaPlacing = {
  taken: FigmaTaken[]
  /** Where the pictures are kept. */
  pictures: Record<string, string>
  /** Fonts that nobody here has, and whether Google may be asked for them. */
  fonts: Record<string, boolean>
  parent: string
  before: string
  flows: boolean
  group: string
}
type FigmaPlaced = { ids: string[]; lost: number; notes: string[]; trouble: string }

/** The methods of the engine: what each takes and gives. */
type Methods = {
  open: [{ doc: string; seq: number; me: string }, boolean]
  change: [{ ops: Op[]; group: string }, boolean]
  send: [null, Tx | null]
  last: [null, Tx | null]
  remote: [{ seq: number; tag: string; ops: Op[] }, boolean]
  reload: [{ doc: string; seq: number; me: string }, boolean]
  undo: [null, boolean]
  redo: [null, boolean]
  picture: [null, Picture]
  mount: [{ id: string }, string]
  layers: [null, Layer[]]
  screens: [null, Screen[]]
  about: [null, About]
  seen: [{ id: string }, Seen | null]
  copy: [{ ids: string[] }, DesignNode[]]
  paste: [{ nodes: DesignNode[]; parent: string; before: string }, string[]]
  options: [{ id: string; count: number }, string[]]
  choose: [{ id: string }, boolean]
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
  /** Puts what came from Figma on pages of its own, or beside other layers. */
  place_figma: [FigmaPlacing, FigmaPlaced]
  import: [{ html: string; parent: string; before: string; instead: string }, string[]]
  html: [{ ids: string[]; title: string; theme: string; use: 'code' | 'picture' | 'play' }, string]
  /** The address of a link as a design keeps it, or an empty text. */
  link: [{ id: string }, string]
  react: [{ id: string }, { name: string; jsx: string; css: string }]
  godot: [{ id: string; dark: boolean }, GodotScene]
  save: [null, string]
}
export type Engine = <M extends keyof Methods>(method: M, args: Methods[M][0]) => Methods[M][1]

/** The compiled engine. A worker gets it from here too. */
export const code = WebAssembly.compileStreaming(fetch(at('/engine.wasm')))

export const openEngine = async (doc: string, seq: number, me: string): Promise<Engine> => {
  const desk = await openDesk(await code)
  const engine: Engine = (method, args) => {
    const answer = JSON.parse(desk.call(method, args))
    if (answer && typeof answer === 'object' && 'error' in answer) throw new Error(`${method}: ${answer.error}`)
    return answer
  }
  engine('open', { doc, seq, me })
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
