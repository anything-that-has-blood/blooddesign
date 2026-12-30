import {
  type AgentTurn,
  type Asked,
  base64,
  type Card,
  type Font,
  type Github,
  get,
  type Job,
  type Message,
  type Opened,
  type Part,
  post,
  postLast,
  Refused,
  type Remark,
  type Skill,
  type Vote,
  why,
} from '../api'
import { me } from '../me'
import { type Brought, keepFont } from '../Typefaces'
import { deviceName, freeColor, tell, tellWhy } from '../ui'
import { around, type Box, bottom, Canvas, type Line, right, type View } from './canvas'
import { type Cell, cell } from './cell'
import { Checker } from './checker'
import { type About, type Engine, type Layer, type Op, openEngine, type Style, type Token } from './engine'
import type { Shapes, Sketch } from './shapes'
import type { Words } from './words'

export type Tool = 'move' | 'hand' | 'frame' | 'box' | 'oval' | 'text' | 'line' | 'arrow' | 'pen' | 'note'
export type Visitor = {
  visit: string
  name: string
  colour: string
  x: number
  y: number
  picked: string[]
  page: string
  /** The part of the page that they see. */
  view: Box
  /** The visit that they follow. */
  follows: string
  seen: number
  /** An agent has no pointer: it is where it changed something last. Without a size of `view`, that is not known yet. */
  agent?: boolean
}
type At = { visit: string; name: string; page: string; nodes: string[] }
export type Saving = 'saved' | 'saving' | 'offline'
type Here = Omit<Visitor, 'visit' | 'seen' | 'colour'>
type House = { id: string; name: string; tokens: Token[] }
type Change = { seq: number; tag: string; author: string; ops: Op[] }
type Said = { job: string; t: 'start' | 'text' | 'tool' | 'miss' | 'trouble' | 'end'; v: string }

/** How long the live line may say nothing before the page goes on without it. */
/** A change that got no answer for this long is sent again. A large one gets a millisecond more for each of its parts. */
const SEND_MS = 20_000
const SILENT_MS = 1200
/** How long the layers that an agent changed are marked, and how long it stays when it does nothing more. */
const MARKED_MS = 5000
const AGENT_MS = 30_000
const nowhere: Box = { x: 0, y: 0, w: 0, h: 0, turn: 0 }
const nothing: About = { pages: [], tokens: [], components: [], faces: [], page: '', can_undo: false, can_redo: false }
const chance = () => `v${crypto.getRandomValues(new Uint32Array(2)).reduce((all, n) => all + n.toString(36), '')}`

/** A design that is open: its engine, its canvas, and the line to the server. Without `file` it only shows `opened`. */
export class Studio {
  readonly canvas = new Canvas()
  readonly picked = cell<string[]>([])
  readonly hover = cell('')
  readonly tool = cell<Tool>('move')
  readonly zoom = cell(1)
  /** Counts the pictures: whoever shows something of the design asks again when it moves. */
  readonly beat = cell(0)
  readonly layers = cell<Layer[]>([])
  readonly about = cell<About>(nothing)
  readonly saving = cell<Saving>('saved')
  readonly visitors = cell<Visitor[]>([])
  /** The folder that `blooddesign sync` keeps in step with the design, while it says so. */
  readonly folder = cell<{ name: string; branch: string; seen: number } | undefined>(undefined)
  /** What folders and the design both changed, for people to decide. */
  readonly undecided = cell<Asked[]>([])
  /** Where the design lives at GitHub. */
  readonly github = cell<Github | undefined>(undefined)
  /** The agent from outside that last read the design during this visit. */
  readonly reader = cell('')
  /** The visit whose view this one goes along with. */
  readonly following = cell('')
  readonly remarks = cell<Remark[]>([])
  /** The layer that the open comment is about, or the one that somebody writes about. */
  readonly outlined = cell('')
  readonly votes = cell<Vote[]>([])
  /** Counts up when a design system that this design uses has a new edition. */
  readonly edition = cell(0)
  /** The design system that this design follows. The design in which one is made follows none. */
  readonly house = cell<House | undefined>(undefined)
  readonly houseLost = cell('')
  /** The frame whose options somebody makes or compares. */
  readonly choosing = cell<{ id: string; compare: boolean } | undefined>(undefined)
  readonly messages = cell<Message[]>([])
  /** What agents did, the last turn first. */
  readonly turns = cell<AgentTurn[]>([])
  readonly live = cell<{ job: string; parts: Part[] } | null>(null)
  readonly dark = cell(false)
  readonly shelf = cell<Skill[]>([])
  /** The skills for the next message to the agent, and what is written of it. */
  readonly chosen = cell<string[]>([])
  readonly draft: Cell<string>
  readonly card: Cell<Card>
  readonly checks: Checker
  /** The styles that a gesture gives something before it ends. */
  readonly trial = cell<Style>({})
  /** The text that somebody writes in, and its selected words. */
  readonly words = cell<Words | undefined>(undefined)
  /** The files of typefaces that somebody is about to add, and who wants to use them. */
  readonly bring = cell<{ files: File[]; use?: (font: string) => void } | undefined>(undefined)
  /** The Figma file or the web pages that somebody is about to import. */
  readonly figma = cell<File | undefined>(undefined)
  readonly web = cell<File | undefined>(undefined)
  /** Whether the sheet is open that names what repeats. */
  readonly naming = cell(false)
  /** Fonts that nobody here has, and what goes on when somebody said whether Google may be asked for them. */
  readonly strange = cell<{ fonts: string[]; go: (google: boolean) => void } | undefined>(undefined)
  /** The typefaces that this workspace has. */
  readonly fonts = cell<Font[]>([])
  readonly may: boolean
  marquee: Box | undefined
  home = ''
  lines: Line[] = []
  /** While something is dragged, the handles would only be in the way. */
  busy = false
  /** Where the pointer was last, for things that come by keyboard. */
  lastPointer: () => { clientX: number; clientY: number } = () => ({ clientX: 0, clientY: 0 })
  /** The marks on lines and paths, while somebody can change them. */
  shapes: Shapes | undefined
  readonly sketch = cell<Sketch | undefined>(undefined)
  /** The agents that changed something since the last drawing, and what. */
  private readonly moved = new Map<string, string[]>()
  private tidying = 0
  private dirty = false
  private viewed = true
  private asked = 0
  private count = 0
  /** The name of the changes that are on their way. */
  private due = ''
  private timer = 0
  private stream: EventSource | undefined
  /** A change may have come between the design and the line that tells of changes. */
  private unsure = false
  private again = 0
  private at = { x: 0, y: 0 }
  private told = 0
  private goal: View | undefined
  private saidView: View | undefined
  private pulse = 0
  private readonly views = new Map<string, { x: number; y: number; z: number }>()

  private constructor(
    readonly file: string,
    readonly opened: Opened,
    readonly engine: Engine,
    /** The name of this visit. Its changes and its new nodes begin with it. */
    readonly visit: string,
    /** Where the server has the design. Empty: it has not. */
    readonly place: string,
  ) {
    this.canvas.choose = (shown) => this.engine('copies', shown)
    this.may = opened.role !== 'viewer'
    this.card = cell(opened.card)
    this.checks = new Checker(this)
    const task = `task ${file}`
    this.draft = cell(sessionStorage.getItem(task) ?? '')
    sessionStorage.removeItem(task)
  }

  static async open(file: string, place = `/files/${file}`): Promise<Studio> {
    const early: Change[] = []
    const stream = new EventSource(`/api${place}/events`)
    const keep = (e: MessageEvent<string>) => early.push(JSON.parse(e.data))
    stream.addEventListener('change', keep)
    try {
      const opened = await get<Opened>(place)
      const studio = await Studio.show(file, opened, place)
      stream.removeEventListener('change', keep)
      studio.listen(stream)
      studio.readFonts().catch(() => undefined)
      studio.readHouse()
      for (const change of early) studio.take(change)
      return studio
    } catch (error) {
      stream.close()
      throw error
    }
  }

  static async show(file: string, opened: Opened, place = ''): Promise<Studio> {
    const visit = chance()
    const studio = new Studio(file, opened, await openEngine(opened.doc, opened.seq, visit), visit, place)
    studio.turnTo('')
    return studio
  }

  /** Whether the design belongs to a workspace. If not, `keep` gets it some time after each change. */
  get stays() {
    return this.file !== ''
  }
  keep: ((doc: string) => void) | undefined

  end() {
    this.leave()
    removeEventListener('pagehide', this.leave)
    removeEventListener('pageshow', this.back)
    removeEventListener('beforeunload', this.hold)
    clearTimeout(this.again)
    this.stream?.close()
    this.checks.end()
    clearInterval(this.pulse)
    clearInterval(this.tidying)
    this.canvas.end()
  }

  fresh(): string {
    this.count += 1
    return `${this.visit}n${this.count}`
  }

  // ── Drawing ──

  /** Asks for a new frame. Whatever happens before it is drawn together. */
  readonly draw = () => {
    if (this.asked) return
    this.asked = requestAnimationFrame(() => {
      this.asked = 0
      this.drawNow()
    })
  }

  /** Draws the changes at once, so that what was only moved on the screen does not jump back for a moment. */
  drawNow() {
    const { canvas } = this
    if (this.dirty) {
      this.dirty = false
      const p = this.engine('picture', null)
      canvas.apply(p.patches)
      if (p.tokens != null) canvas.paint(p.tokens)
      // The files of our own come in a moment. Nobody else is asked for them.
      if (p.fonts) canvas.useFonts(p.fonts.filter((name) => !this.fonts.now.some((f) => f.family === name)))
      if (p.faces != null) {
        canvas.useFaces(p.faces)
        this.fillFaces()
      }
      if (p.tree) this.readTree()
      else if (p.tokens != null || !this.about.now.can_undo || this.about.now.can_redo)
        this.about.set(this.engine('about', null))
      this.beat.set(this.beat.now + 1)
    }
    this.placeAgents()
    // A line has marks at its ends, and no box around it.
    const marked = this.shapes?.look()
    canvas.draw({
      picked: marked ? [] : this.picked.now,
      hover: marked && this.picked.now.includes(this.hover.now) ? '' : this.hover.now,
      handles: this.may && !this.busy && canvas.typing === '',
      marquee: this.marquee,
      home: this.home,
      about: this.outlined.now,
      lines: this.lines,
      others: this.visitors.now
        .filter((v) => v.page === this.about.now.page)
        .flatMap((v) => v.picked.map((id) => ({ id, colour: v.colour })))
        .slice(0, 100),
    })
    this.shapes?.draw()
    this.zoom.set(canvas.view.z)
    if (canvas.view !== this.saidView) {
      this.saidView = canvas.view
      this.sayHere()
    }
  }

  /** Keeps a typeface: in the workspace, or in the design itself when no server has it. */
  async keepFont(one: Brought) {
    if (this.stays) {
      const font = await keepFont(this.opened.card.workspace, one)
      this.fonts.set([...this.fonts.now, font])
      this.fillFaces()
      return
    }
    const kind = one.file.name.split('.').at(-1)?.toLowerCase()
    const { family, weight, italic, file } = one
    this.change([
      { op: 'set_face', face: { family, weight, italic, src: `data:font/${kind};base64,${await base64(file)}` } },
    ])
  }

  async readFonts() {
    if (!this.stays || !this.may) return
    this.fonts.set(await get<Font[]>(`/workspaces/${this.opened.card.workspace}/fonts`))
    this.fillFaces()
  }

  async readHouse() {
    const { system, source } = this.card.now
    this.houseLost.set('')
    if (this.house.now?.id !== system) this.house.set(undefined)
    if (!this.stays || system === '' || source !== '') return
    try {
      const got = await get<House>(`/files/${this.file}/system`)
      if (this.card.now.system === got.id) this.house.set(got)
    } catch (error) {
      this.houseLost.set(why(error))
    }
  }

  /** The values that the design is compared with, or nothing. Tracks what it reads. */
  compared(): Token[] | undefined {
    const card = this.card.see()
    return card.guard === 'off' || card.source !== '' ? undefined : this.house.see()?.tokens
  }

  /** Gives the design the files of typefaces that it names. The server does so too, but this shows them at once. */
  private fillFaces() {
    const all = this.fonts.now.map((f) => ({
      family: f.family,
      weight: f.weight,
      italic: f.italic === 1,
      src: `/assets/${f.id}`,
    }))
    if (all.length > 0 && this.engine('faces', { faces: all })) this.changed()
  }

  private readTree() {
    this.layers.set(this.engine('layers', null))
    this.about.set(this.engine('about', null))
    const { canvas } = this
    const kept = this.picked.now.filter((id) => canvas.el(id))
    if (kept.length !== this.picked.now.length) this.picked.set(kept)
  }

  turnTo(page: string) {
    const { canvas } = this
    if (page !== this.about.now.page) this.shapes?.finish()
    if (page !== this.leader?.page) this.follow('')
    if (this.about.now.page) this.views.set(this.about.now.page, canvas.view)
    canvas.mount(this.engine('mount', { id: page }))
    this.picked.set([])
    this.hover.set('')
    this.dirty = true
    const now = this.engine('about', null).page
    const view = this.views.get(now)
    if (view) canvas.look(view)
    this.viewed = view !== undefined
    if (canvas.stage.isConnected) this.settle()
    this.draw()
  }

  /** Shows the whole page the first time that it is seen. */
  settle() {
    this.drawNow()
    if (!this.viewed) {
      this.viewed = true
      const all = this.canvas.boxesSeen()
      if (all.length > 0) this.canvas.start(around(all.slice(0, 6)), around(all))
      else this.canvas.look({ x: 80, y: 80, z: 1 })
    }
    this.draw()
  }

  setDark(on: boolean) {
    this.dark.set(on)
    if (on) this.canvas.world.dataset.theme = 'dark'
    else delete this.canvas.world.dataset.theme
    this.canvas.turnLive()
  }

  pick(ids: string[]) {
    if (ids.length === this.picked.now.length && ids.every((id, i) => id === this.picked.now[i])) return
    this.picked.set(ids)
    this.sayHere()
    this.draw()
  }

  point(id: string) {
    if (id === this.hover.now) return
    this.hover.set(id)
    this.draw()
  }

  // ── Changes ──

  change(ops: Op[], group = '') {
    if (!this.may || ops.length === 0) return
    this.engine('change', { ops, group })
    this.changed()
  }

  changed() {
    this.dirty = true
    this.draw()
    this.saving.set('saving')
    if (!this.timer) this.timer = window.setTimeout(() => this.send(), 70)
  }

  /** Sets one value of nodes. One inside an instance changes only what that instance shows. */
  set(key: string, value: string, group = '', ids = this.picked.now) {
    this.change(
      ids.map((id) => setOp(id, key, value)),
      group && `${group} ${key}`,
    )
  }

  step(back: boolean) {
    // While the pen draws, only its last point is taken back.
    if (back && this.shapes?.back()) return
    if (!this.may || !this.engine(back ? 'undo' : 'redo', null)) return
    this.changed()
  }

  /** Sends the next changes, unless the last ones are still on their way: the engine gives nothing then. */
  private async send() {
    clearTimeout(this.timer)
    this.timer = 0
    const tx = this.place ? this.engine('send', null) : null
    if (!tx) {
      this.keep?.(this.engine('save', null))
      if (!this.due) this.saving.set('saved')
      return
    }
    this.due = tx.tag
    try {
      const { seq } = await post<{ seq: number }>(`${this.place}/changes`, tx, SEND_MS + tx.ops.length)
      // The live line brings changes back in their order. When it is silent, the answer has to do.
      setTimeout(() => {
        if (this.due === tx.tag) this.take({ ...tx, seq, author: '' })
      }, SILENT_MS)
    } catch (error) {
      if (error instanceof Refused && ![0, 408, 429].includes(error.status) && error.status < 500) {
        tellWhy(error)
        setTimeout(() => location.reload(), 1500)
        return
      }
      this.saving.set('offline')
      setTimeout(() => this.reload(), 2000)
    }
  }

  /** Waits until the server has every change. */
  async settled() {
    for (let i = 0; i < 200 && this.saving.now !== 'saved'; i++) await new Promise((done) => setTimeout(done, 50))
    if (this.saving.now !== 'saved') throw new Error('The last changes are not saved yet. Try again in a moment.')
  }

  /** A page that comes back from memory has lost its live line, and what it sent last. */
  private readonly back = (e: PageTransitionEvent) => {
    if (e.persisted) location.reload()
  }

  /** Asks before the page closes with changes that cannot be sent. */
  private readonly hold = (e: BeforeUnloadEvent) => {
    if (this.saving.now === 'offline' && this.may) e.preventDefault()
  }

  private readonly leave = () => {
    this.flush()
    if (this.place) postLast(`${this.place}/here`, { visit: this.visit, about: '' })
  }

  /** What the server may not have yet goes with the last breath of the page, also the words that are being typed. */
  private flush() {
    if (!this.place || !this.may) return
    this.words.now?.end()
    const tx = this.engine('last', null)
    if (tx) postLast(`${this.place}/changes`, tx)
  }

  private take(change: Change) {
    const own = change.tag.startsWith(this.visit)
    if (!this.engine('remote', change)) {
      this.reload()
      return
    }
    if (change.ops.length > 0 && !own) {
      this.dirty = true
      this.draw()
      this.keep?.(this.engine('save', null))
    }
    if (own) {
      this.due = ''
      this.send()
    }
  }

  private async reload() {
    const { page } = this.about.now
    try {
      const { doc, seq } = await get<Opened>(this.place)
      this.engine('doc', new TextEncoder().encode(doc))
      this.engine('reload', { seq })
      const kept = this.picked.now
      this.turnTo(page)
      this.pick(kept.filter((id) => this.canvas.el(id)))
      this.due = ''
      this.send()
    } catch (error) {
      // Who may not see it any more hears so from the page itself.
      if (error instanceof Refused && (error.status === 401 || error.status === 404)) {
        this.saving.set('saved')
        location.reload()
        return
      }
      this.saving.set('offline')
      setTimeout(() => this.reload(), 4000)
    }
  }

  // ── Others ──

  private listen(stream: EventSource) {
    addEventListener('pagehide', this.leave)
    addEventListener('pageshow', this.back)
    addEventListener('beforeunload', this.hold)
    this.hearFrom(stream, true)
    this.pulse = window.setInterval(() => {
      this.sayHere(true)
      const now = Date.now()
      this.visitors.set(this.visitors.now.filter((v) => now - v.seen < 50_000))
      if (this.folder.now && now - this.folder.now.seen >= 50_000) this.folder.set(undefined)
      if (!this.leader) this.follow('')
    }, 20_000)
    this.sayHere(true)
  }

  private readTalk() {
    this.readChat()
    this.readRemarks()
    this.readVotes()
    this.readAsked()
    this.readGithub()
  }

  private hearFrom(stream: EventSource, opening = false) {
    this.stream = stream
    const on = <T>(name: string, then: (it: T) => void) =>
      stream.addEventListener(name, (e: MessageEvent<string>) => then(JSON.parse(e.data)))
    on<Change>('change', (c) => this.take(c))
    on('reload', () => this.reload())
    on<{ visit: string; about: string }>('here', (h) => this.meet(h.visit, h.about))
    on<Said>('agent', (s) => this.hear(s))
    on<At>('agent-at', (at) => this.meetAgent(at))
    on<At>('read', ({ visit, name }) => {
      this.reader.set(name)
      const seen = Date.now()
      this.visitors.set(this.visitors.now.map((v) => (v.visit === visit ? { ...v, seen } : v)))
    })
    on<{ name: string; branch: string }>('folder', (f) => this.folder.set({ ...f, seen: Date.now() }))
    on<Card>('card', (card) => {
      const { system, source } = this.card.now
      this.card.set(card)
      if (card.system !== system || card.source !== source) this.readHouse()
    })
    on('comments', () => this.readRemarks())
    on('votes', () => this.readVotes())
    on('asked', () => this.readAsked())
    on('github', () => this.readGithub())
    on<{ id: string }>('system', ({ id }) => {
      this.edition.set(this.edition.now + 1)
      if (this.card.now.system === id) this.readHouse()
      if (this.card.now.system === id || this.about.now.components.some((c) => c.origin.startsWith(`${id}/`)))
        tell('Its design system has a new edition. Take it in the Library, under Components.')
    })
    on('moved', () => this.openAgain())
    // A browser tries again by itself only when the line broke, not when it was refused.
    const closed = () => {
      if (stream.readyState === EventSource.CLOSED) this.again = window.setTimeout(() => this.openAgain(), 3000)
    }
    stream.addEventListener('error', () => {
      this.saving.set('offline')
      closed()
    })
    closed()
    // The design came at the same time as this line. The server says whether a change fell in between.
    // What people said is read after that, so that nothing is missed, and without the line if it does not come.
    let first = opening
    const wait = opening ? window.setTimeout(() => this.readTalk(), SILENT_MS) : 0
    const began = () => {
      this.unsure = true
      this.sayHere(true)
    }
    stream.addEventListener('error', () => {
      first = false
    })
    if (first && stream.readyState === EventSource.OPEN) {
      first = false
      began()
      clearTimeout(wait)
      this.readTalk()
    }
    stream.addEventListener('open', () => {
      clearTimeout(wait)
      if (first) {
        first = false
        began()
      } else this.reload()
      this.readTalk()
    })
  }

  /** Loads the design again if a change is missing and does not come by itself. */
  private catchUp(seq: number) {
    const behind = () => this.engine('seq', null) < seq
    if (behind()) setTimeout(() => behind() && this.reload(), SILENT_MS)
  }

  private openAgain() {
    clearTimeout(this.again)
    this.stream?.close()
    this.reload()
    this.hearFrom(new EventSource(`/api${this.place}/events`))
  }

  private meet(visit: string, about: string) {
    if (visit === this.visit) return
    const others = this.visitors.now.filter((v) => v.visit !== visit)
    if (about === '') {
      this.visitors.set(others)
      if (visit === this.following.now) this.follow('')
      this.draw()
      return
    }
    if (others.length === this.visitors.now.length) this.sayHere(true)
    const here: Here = JSON.parse(about)
    const before = this.visitors.now.find((v) => v.visit === visit)
    const now = { visit, ...here, colour: before?.colour ?? this.colourFor(here.name), seen: Date.now() }
    this.visitors.set(before ? this.visitors.now.map((v) => (v === before ? now : v)) : [...others, now])
    if (visit === this.following.now) this.goAlong(now)
    if (before?.page !== here.page || before.picked.join() !== here.picked.join()) this.draw()
  }

  private meetAgent({ visit, name, page, nodes }: At) {
    const all = this.visitors.now
    const before = all.find((v) => v.visit === visit)
    const own = before?.name ?? this.nameFor(name)
    const now: Visitor = {
      visit,
      name: own,
      colour: before?.colour ?? this.colourFor(own),
      x: before?.x ?? 0,
      y: before?.y ?? 0,
      view: before?.view ?? nowhere,
      picked: nodes,
      page: page || (before?.page ?? this.about.now.page),
      follows: '',
      seen: Date.now(),
      agent: true,
    }
    this.moved.set(visit, nodes)
    this.visitors.set(before ? all.map((v) => (v === before ? now : v)) : [...all, now])
    if (!this.tidying) this.tidying = window.setInterval(this.tidyAgents, 1000)
    if (visit === this.following.now && now.page !== this.about.now.page) this.turnTo(now.page)
    this.draw()
  }

  private colourFor(name: string) {
    return freeColor(
      name,
      this.visitors.now.map((v) => v.colour),
    )
  }

  /** Two agents of the same kind get a number. */
  private nameFor(name: string) {
    const taken = this.visitors.now.map((v) => v.name)
    let free = name
    for (let i = 2; taken.includes(free); i++) free = `${name} ${i}`
    return free
  }

  private readonly tidyAgents = () => {
    const now = Date.now()
    const rests = (v: Visitor) => v.agent && v.picked.length > 0 && now - v.seen > MARKED_MS
    const gone = (v: Visitor) => v.agent && now - v.seen > AGENT_MS
    const all = this.visitors.now
    if (all.some((v) => rests(v) || gone(v)))
      this.setAgents(all.filter((v) => !gone(v)).map((v) => (rests(v) ? { ...v, picked: [] } : v)))
  }

  private setAgents(all: Visitor[]) {
    this.visitors.set(all)
    if (!all.some((v) => v.agent)) {
      clearInterval(this.tidying)
      this.tidying = 0
      this.moved.clear()
    }
    if (!this.leader) this.follow('')
    this.draw()
  }

  /** Finds the places of agents, once what they changed is on the canvas. */
  private placeAgents() {
    if (this.moved.size === 0) return
    const { canvas } = this
    const placed = new Map<string, Visitor>()
    for (const v of this.visitors.now) {
      const id = v.page === this.about.now.page && this.moved.get(v.visit)?.findLast((one) => canvas.box(one))
      const box = id && canvas.box(id)
      if (!box) continue
      this.moved.delete(v.visit)
      // Whoever follows sees the frame around it, or a part of one that is long.
      const frame = canvas.box(canvas.chain(id)[0] ?? id) ?? box
      const w = frame.w + 160
      const h = Math.min(frame.h + 160, Math.max(w * 0.8, 1000))
      const top = frame.y - 80
      const y = Math.max(top, Math.min(box.y + box.h / 2 - h / 2, top + frame.h + 160 - h))
      const view = { x: frame.x - 80, y, w, h, turn: 0 }
      placed.set(v.visit, { ...v, x: right(box), y: Math.min(bottom(box), y + h - 40), view })
    }
    if (placed.size === 0) return
    this.visitors.set(this.visitors.now.map((v) => placed.get(v.visit) ?? v))
    const { leader } = this
    if (leader && placed.has(leader.visit)) this.goAlong(leader)
  }

  private get leader() {
    return this.visitors.now.find((v) => v.visit === this.following.now)
  }

  /** Goes along with what somebody sees, until one moves the view oneself. */
  follow(visit: string) {
    if (visit === this.following.now) return
    const who = this.visitors.now.find((v) => v.visit === visit)
    if (who?.follows === this.visit) {
      tell(`${who.name} follows you already.`)
      return
    }
    this.following.set(who ? visit : '')
    this.goal = undefined
    if (who) this.goAlong(who)
    this.sayHere()
  }

  private goAlong(who: Visitor) {
    if (who.page !== this.about.now.page) {
      this.turnTo(who.page)
      this.goal = undefined
    }
    if (who.view.w === 0) return
    const still = this.goal === undefined
    this.goal = this.canvas.viewOf(who.view)
    if (still) this.glide()
  }

  /** Comes nearer to the goal with each picture, so that a few messages a second look like one movement. */
  private readonly glide = () => {
    const { goal, canvas } = this
    if (!goal) return
    const { x, y, z } = canvas.view
    const part = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0.22
    const near = Math.abs(goal.x - x) + Math.abs(goal.y - y) < 0.5 && Math.abs(goal.z / z - 1) < 0.001
    canvas.look(near ? goal : { x: x + (goal.x - x) * part, y: y + (goal.y - y) * part, z: z + (goal.z - z) * part })
    if (near) this.goal = undefined
    else requestAnimationFrame(this.glide)
    this.draw()
  }

  /** Tells the others where one is, at most some times a second. */
  sayHere(always = false, at = this.at) {
    this.at = at
    if (!this.place) return
    if (!always && this.visitors.now.every((v) => v.agent) && this.told > 0 && Date.now() - this.told < 3000) return
    if (this.told > Date.now()) return
    this.told = Date.now() + 90
    setTimeout(() => {
      this.told = Date.now()
      const here: Here = {
        name: me()?.local ? deviceName() : this.opened.me.name,
        x: Math.round(this.at.x),
        y: Math.round(this.at.y),
        picked: this.picked.now.slice(0, 40),
        page: this.about.now.page,
        // Whoever follows shows the others what they see, not how it fits into their own window.
        view: this.leader?.view ?? this.canvas.seen,
        follows: this.following.now,
      }
      this.tellHere(JSON.stringify(here))
    }, 90)
  }

  private tellHere(about: string) {
    const { unsure } = this
    this.unsure = false
    post<{ seq: number }>(`${this.place}/here`, { visit: this.visit, about }).then(
      ({ seq }) => unsure && this.catchUp(seq),
      () => {
        this.unsure ||= unsure
      },
    )
  }

  readRemarks() {
    if (this.file) get<Remark[]>(`/files/${this.file}/comments`).then((all) => this.remarks.set(all), tellWhy)
  }

  readGithub() {
    if (!this.file || !me()?.repos) return
    get<Github>(`/files/${this.file}/github`).then((now) => {
      const before = this.github.now?.link
      this.github.set(now)
      if (before?.main && before.state !== 'merged' && now.link?.state === 'merged')
        tell('This branch is merged. The design that follows the repository takes it in.')
    }, tellWhy)
  }

  /** Shows a comment at once. The server tells of it, too. */
  keepRemark(r: Remark) {
    this.remarks.set([...this.remarks.now.filter((one) => one.id !== r.id), r])
  }

  /** Shows for a comment which layer it is about. */
  tell(id: string) {
    if (id === this.outlined.now) return
    this.outlined.set(id)
    this.draw()
  }

  /** The link through which somebody without an account sees the design. They can vote, too. */
  link = ''

  readVotes() {
    if (this.link) this.voteByLink('', false)
    else if (this.file) get<Vote[]>(`/files/${this.file}/votes`).then((all) => this.votes.set(all), tellWhy)
  }

  readAsked() {
    if (this.file && this.may) get<Asked[]>(`/files/${this.file}/asked`).then((all) => this.undecided.set(all), tellWhy)
  }

  vote(node: string, on: boolean) {
    if (this.link) this.voteByLink(node, on)
    else post(`/files/${this.file}/votes`, { node, on }).catch(tellWhy)
  }

  private voteByLink(node: string, on: boolean) {
    const voter = localStorage.getItem('voter') ?? crypto.randomUUID()
    if (node) localStorage.setItem('voter', voter)
    post<Vote[]>(`/shared/${this.link}/votes`, { voter, node, on }).then((all) => this.votes.set(all), tellWhy)
  }

  // ── The agent ──

  async readChat() {
    if (!this.file) return
    const chat = await get<{ messages: Message[]; run: Job | null }>(`/files/${this.file}/chat`).catch(() => undefined)
    if (!chat) return
    if (this.may) await this.readTurns()
    this.messages.set(chat.messages)
    this.live.set(chat.run && { job: chat.run.id, parts: joined(partsOf(chat.run.answer)) })
  }

  readTurns = () =>
    get<AgentTurn[]>(`/files/${this.file}/turns`).then(
      (all) => this.turns.set(all),
      () => {},
    )

  /** Takes back all that an agent did in a turn, as a change of this person, so that they can undo it. */
  async takeBack(turn: AgentTurn) {
    const { ops, kept } = await post<{ ops: Op[]; kept: number }>(`/files/${this.file}/turns/${turn.id}`)
    if (ops.length === 0) {
      tell('Nothing of this is left to undo.')
      return
    }
    this.change(ops)
    const stay = kept === 1 ? 'One change stays' : `${kept} changes stay`
    tell(
      kept === 0
        ? 'The changes of the agent are undone. Undo brings them back.'
        : `The changes of the agent are undone. ${stay}, because somebody went on from there.`,
    )
  }

  async ask(text: string, model: string) {
    await post(`/files/${this.file}/chat`, {
      text,
      model,
      page: this.about.now.page,
      selection: this.picked.now,
      skills: this.chosen.now,
    })
  }

  private hear(said: Said) {
    if (said.t === 'start') {
      this.live.set({ job: said.job, parts: [] })
      this.readChat()
      return
    }
    if (said.t === 'end') {
      this.setAgents(this.visitors.now.filter((v) => v.visit !== 'job'))
      this.readChat()
      return
    }
    const live = this.live.now
    if (live) this.live.set({ job: live.job, parts: joined([...live.parts, { t: said.t, v: said.v }]) })
  }
}

/** The parts of a message. That of a run that goes on ends with a comma. */
export const partsOf = (text: string): Part[] => {
  const list = text.trim()
  if (list === '') return []
  try {
    return JSON.parse(list.startsWith('[') ? list : `[${list.replace(/,$/, '')}]`)
  } catch {
    tell('A part of the chat could not be read.')
    return []
  }
}

export const joined = (parts: Part[]): Part[] => {
  const out: Part[] = []
  for (const part of parts) {
    const last = out.at(-1)
    if (last?.t === 'text' && part.t === 'text') out[out.length - 1] = { t: 'text', v: last.v + part.v }
    else out.push(part)
  }
  return out
}

export const setOp = (id: string, key: string, value: string): Op => {
  const [inst = '', child] = id.split('/')
  return child ? { op: 'set', id: inst, key: `over.${child}/${key}`, value } : { op: 'set', id, key, value }
}
