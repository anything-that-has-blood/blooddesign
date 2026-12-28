import { type Choice, fontLink, type Patch, placed, px, type Shown } from './engine'
import { Runner } from './live'

export type Box = { x: number; y: number; w: number; h: number; turn: number }
export type View = { x: number; y: number; z: number }
export type Point = { x: number; y: number }
export type Line = { x: number; y: number; length: number; upright: boolean; text?: string }
/** What lies over the design. All places are in the design's own measure. */
export type Marks = {
  picked: string[]
  hover: string
  handles: boolean
  marquee?: Box
  home?: string
  lines: Line[]
  /** What others picked, each with the colour of the person. */
  others: { id: string; colour: string }[]
}

export const right = (b: Box) => b.x + b.w
export const bottom = (b: Box) => b.y + b.h
/** Whether one box is below most of the upper edge of another, where the name of that one stands. */
export const isUnderTop = (below: Box, box: Box): boolean =>
  below.y < box.y && bottom(below) > box.y && Math.min(right(below), right(box)) - Math.max(below.x, box.x) > box.w / 2
export const around = (all: Box[]): Box => {
  const x = Math.min(...all.map((b) => b.x))
  const y = Math.min(...all.map((b) => b.y))
  return { x, y, w: Math.max(...all.map(right)) - x, h: Math.max(...all.map(bottom)) - y, turn: 0 }
}
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
export const clampZoom = (z: number) => clamp(z, 0.02, 64)

const make = (name: string, into: Element, tag = 'div'): HTMLElement => {
  const el = document.createElement(tag)
  el.className = name
  into.append(el)
  return el
}

/** How many live frames go on running when nobody sees them. */
const AWAKE = 12

/** The address of a picture without which copy of it. */
const whole = (src: string | null | undefined) => (src ?? '').split('?side=')[0]

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type Handle = (typeof HANDLES)[number]
export const isHandle = (text: string | undefined): text is Handle => HANDLES.some((h) => h === text)

/**
 * Draws a design and what lies over it. It knows nothing about changes: the engine says what to draw.
 * Moving the view only moves three layers. The places of nodes are measured once, and again only after a change.
 */
export class Canvas {
  readonly stage = document.createElement('div')
  readonly world = make('world dy', this.stage)
  /** Things that stay at a place of the design but keep their size, such as names and pins. */
  readonly notes = make('notes', this.stage)
  readonly over = make('over', this.stage)
  private readonly movers = [this.world, this.notes, this.over]
  private readonly grabbed = make('grabbed', this.stage)
  private readonly sheet = document.createElement('style')
  private readonly faces = document.createElement('style')
  private readonly els = new Map<string, HTMLElement>()
  private readonly inner = new Map<string, string>()
  private readonly boxes = new Map<string, Box>()
  private readonly fonts = new Map<string, HTMLLinkElement>()
  private readonly rims: HTMLElement[] = []
  private readonly rules: HTMLElement[] = []
  private readonly otherRims: HTMLElement[] = []
  private readonly hoverRim = make('rim soft', this.over)
  private readonly homeRim = make('rim home', this.over)
  private readonly marquee = make('marquee', this.over)
  private readonly grip = make('grip', this.over)
  private readonly badge = make('badge', this.grip)
  private readonly watcher = new ResizeObserver(() => this.settle())
  private readonly runner = new Runner(window, () => this.stage.focus({ preventScroll: true }))
  private readonly runs = new Map<Element, HTMLIFrameElement>()
  private readonly seer = new IntersectionObserver((all) => this.wake(all), { root: this.stage, rootMargin: '200px' })
  private readonly late = new Map<HTMLElement, number>()
  private frame = { left: 0, top: 0, width: 0, height: 0 }
  private calm = 0
  view: View = { x: 0, y: 0, z: 1 }
  private drawn: View = { x: 0, y: 0, z: 0 }
  /** The text that somebody types in. The engine does not draw into it. */
  typing = ''
  /** The live frame that somebody uses. */
  using = ''
  /** The engine says which copy of each picture is sharp enough. */
  choose: (shown: Shown[]) => Choice[] = () => []
  private readonly asked = new Map<string, number>()
  private sharp = 0

  constructor() {
    this.stage.className = 'stage'
    this.stage.tabIndex = 0
    document.head.append(this.sheet, this.faces)
    for (const at of HANDLES) make(`handle ${at}`, this.grip).dataset.handle = at
    for (const at of ['nw', 'ne', 'se', 'sw']) make(`turn ${at}`, this.grip).dataset.turn = at
    this.watcher.observe(this.stage)
  }

  end() {
    this.watcher.disconnect()
    this.seer.disconnect()
    this.runner.end()
    clearTimeout(this.sharp)
    this.sheet.remove()
    this.faces.remove()
    for (const link of this.fonts.values()) link.remove()
  }

  private settle() {
    const at = this.stage.getBoundingClientRect()
    this.frame = { left: at.left, top: at.top, width: at.width, height: at.height }
  }

  get size() {
    if (!this.frame.width) this.settle()
    return this.frame
  }

  // ── The design ──

  mount(html: string) {
    this.sleep(this.world)
    this.world.innerHTML = html
    this.els.clear()
    this.inner.clear()
    this.boxes.clear()
    for (const el of this.world.querySelectorAll<HTMLElement>('[data-kind]')) this.els.set(el.dataset.id ?? '', el)
    this.lay(this.world)
    this.sharpen()
  }

  // ── Live frames ──

  /** Lets the live frames in `root` run as soon as somebody sees them. */
  private lay(root: HTMLElement) {
    for (const el of root.querySelectorAll('[data-doc]')) this.seer.observe(el)
  }

  /** Ends those in `root`, and `root` itself. */
  private sleep(root: HTMLElement) {
    for (const el of [root, ...root.querySelectorAll<HTMLElement>('[data-doc]')]) {
      this.seer.unobserve(el)
      const frame = this.runs.get(el)
      if (frame) this.runner.stop(frame)
      this.runs.delete(el)
    }
  }

  private wake(all: IntersectionObserverEntry[]) {
    for (const { target: el, isIntersecting: seen } of all) {
      const frame = this.runs.get(el)
      if (!seen && frame && this.runs.size > AWAKE) {
        this.runner.stop(frame)
        this.runs.delete(el)
      }
      if (!seen || frame || !(el instanceof HTMLElement)) continue
      const fresh = document.createElement('iframe')
      fresh.tabIndex = -1
      fresh.title = 'Live frame'
      el.append(fresh)
      this.runs.set(el, fresh)
      this.runner.run(fresh, () => ({
        code: el.dataset.doc ?? '',
        theme: el.closest<HTMLElement>('[data-theme]')?.dataset.theme ?? 'light',
      }))
    }
  }

  private renew(el: HTMLElement) {
    clearTimeout(this.late.get(el))
    const frame = this.runs.get(el)
    if (frame)
      this.late.set(
        el,
        window.setTimeout(() => {
          this.late.delete(el)
          this.runner.renew(frame)
        }, 80),
      )
  }

  /** Light or dark is new for all of them. */
  turnLive() {
    for (const frame of this.runs.values()) this.runner.renew(frame)
  }

  /** Lets somebody use a live frame, or ends that. */
  use(id: string) {
    this.el(this.using)?.classList.remove('in-use')
    this.using = id
    const el = this.el(id)
    const frame = el && this.runs.get(el)
    if (!frame) this.using = ''
    else {
      el.classList.add('in-use')
      frame.focus()
    }
  }

  /** Lets a live frame begin anew. */
  startAgain(id: string) {
    const el = this.el(id)
    const frame = el && this.runs.get(el)
    if (frame) this.runner.renew(frame)
  }

  paint(css: string) {
    this.sheet.textContent = css
    this.boxes.clear()
  }

  /** The typefaces that people brought. Only a new list touches the sheet, because a browser loads all of it again. */
  useFaces(css: string) {
    if (this.faces.textContent !== css) this.faces.textContent = css
  }

  /** Each font has a sheet of its own, so that one that does not exist does no harm to the others. */
  useFonts(names: string[]) {
    for (const name of names) {
      if (this.fonts.has(name)) continue
      const link = fontLink(name)
      document.head.append(link)
      this.fonts.set(name, link)
    }
  }

  apply(patches: Patch[]) {
    if (patches.length > 0) {
      this.boxes.clear()
      this.sharpen()
    }
    for (const p of patches) {
      const old = this.els.get(p.id)
      if (p.gone) {
        if (old) this.forget(old)
        continue
      }
      const el = old && old.dataset.kind === p.kind ? old : this.fresh(p, old)
      if (el.getAttribute('style') !== p.css) el.setAttribute('style', p.css ?? '')
      if (p.theme) el.dataset.theme = p.theme
      else if (el.dataset.theme) delete el.dataset.theme
      if (el instanceof HTMLImageElement && whole(el.getAttribute('src')) !== whole(p.src))
        el.setAttribute('src', p.src ?? '')
      if (p.kind === 'live') {
        el.dataset.doc = placed(p.html ?? '')
        this.renew(el)
        this.seer.observe(el)
      } else if (p.html != null && this.typing !== p.id && this.inner.get(p.id) !== p.html) {
        this.sleep(el)
        el.innerHTML = p.html
        this.inner.set(p.id, p.html)
        this.lay(el)
      }
      const parent = this.els.get(p.parent ?? '') ?? this.world
      const before = this.els.get(p.before ?? '') ?? null
      if (el.parentElement !== parent || el.nextElementSibling !== before)
        parent.insertBefore(el, before?.parentElement === parent ? before : null)
    }
  }

  private fresh(p: Patch, old: HTMLElement | undefined): HTMLElement {
    const el = document.createElement(p.kind === 'image' ? 'img' : 'div')
    if (el instanceof HTMLImageElement) el.draggable = false
    el.className = 'n'
    el.dataset.id = p.id
    el.dataset.kind = p.kind
    if (old) this.sleep(old)
    old?.remove()
    this.inner.delete(p.id)
    this.els.set(p.id, el)
    return el
  }

  private forget(el: HTMLElement) {
    this.sleep(el)
    for (const one of [el, ...el.querySelectorAll<HTMLElement>('[data-kind]')]) {
      this.els.delete(one.dataset.id ?? '')
      this.inner.delete(one.dataset.id ?? '')
    }
    el.remove()
  }

  /** Measures some nodes again, or all, such as after fonts or pictures have come. */
  stale(ids?: string[]) {
    if (ids) for (const id of ids) this.boxes.delete(id)
    else this.boxes.clear()
  }

  // ── Pictures ──

  /** Gives each picture the copy that fits how large it is seen, a moment after things stand still. */
  private sharpen(wait = 200) {
    clearTimeout(this.sharp)
    this.sharp = window.setTimeout(() => this.sharpenNow(), wait)
  }

  private sharpenNow() {
    const all = [...this.world.querySelectorAll<HTMLImageElement>('img[src*="?side="]')].filter((img) => img.complete)
    if (all.length < this.world.querySelectorAll('img[src*="?side="]').length) this.sharpen(500)
    if (all.length === 0) return
    const { left, top, width, height } = this.size
    const dots = devicePixelRatio
    const chosen = this.choose(
      all.map((img) => {
        const at = img.getBoundingClientRect()
        const near =
          at.right > left - width && at.left < left + 2 * width && at.bottom > top - height && at.top < top + 2 * height
        const side = Number(img.getAttribute('src')?.match(/side=(\d+)/)?.[1])
        return {
          w: at.width * dots,
          h: at.height * dots,
          own_w: img.naturalWidth,
          own_h: img.naturalHeight,
          side,
          near,
        }
      }),
    )
    all.forEach((img, i) => {
      const old = img.getAttribute('src') ?? ''
      const { side, again } = chosen[i] ?? { side: 0, again: false }
      const next = `${whole(old)}?side=${side}`
      const tries = this.asked.get(next) ?? 0
      if (again && tries < 3) {
        this.asked.set(next, tries + 1)
        window.setTimeout(() => this.swap(img, old, `${next}&again=${tries + 1}`), 8000 * 3 ** tries)
      } else if (!again && !old.startsWith(next)) this.swap(img, old, next)
    })
  }

  /** The old one stays until the new one can be drawn, so nothing flickers. */
  private async swap(img: HTMLImageElement, old: string, next: string) {
    const early = new Image()
    early.src = next
    await early.decode().catch(() => undefined)
    if (!early.naturalWidth || !img.isConnected || img.getAttribute('src') !== old) return
    img.src = next
    this.sharpen()
  }

  // ── Finding things ──

  el(id: string): HTMLElement | null {
    return this.els.get(id) ?? (id.includes('/') ? this.world.querySelector(`[data-id="${CSS.escape(id)}"]`) : null)
  }

  tops(): HTMLElement[] {
    return [...this.world.children].filter((el) => el instanceof HTMLElement)
  }

  parent(id: string): string {
    return this.el(id)?.parentElement?.closest<HTMLElement>('[data-id]')?.dataset.id ?? ''
  }

  /** The nodes that hold `id`, from the outermost down to itself. */
  chain(id: string): string[] {
    const out: string[] = []
    for (let at = id; at; at = this.parent(at)) out.unshift(at)
    return out.filter((one) => one.split('/').length < 3)
  }

  /** The deepest node at a place of the window, without those that `skip` holds. */
  under(x: number, y: number, skip?: (el: HTMLElement) => boolean): HTMLElement | null {
    for (const hit of document.elementsFromPoint(x, y)) {
      if (hit === this.world || !this.world.contains(hit)) continue
      const el = hit.closest<HTMLElement>('[data-id]')
      if (el && !skip?.(el)) return el
    }
    return null
  }

  point(e: { clientX: number; clientY: number }): Point {
    const { left, top } = this.size
    return { x: (e.clientX - left - this.view.x) / this.view.z, y: (e.clientY - top - this.view.y) / this.view.z }
  }

  measure(el: HTMLElement): Box {
    const at = el.getBoundingClientRect()
    const { left, top } = this.size
    const { x, y, z } = this.drawn
    const box = { x: (at.left - left - x) / z, y: (at.top - top - y) / z, w: at.width / z, h: at.height / z, turn: 0 }
    const turn = px(el.style.rotate)
    if (!turn) return box
    const w = el.offsetWidth
    const h = el.offsetHeight
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h, turn }
  }

  box(id: string): Box | undefined {
    const known = this.boxes.get(id)
    if (known) return known
    const el = this.el(id)
    if (!el?.isConnected || this.drawn.z === 0) return undefined
    const box = this.measure(el)
    this.boxes.set(id, box)
    return box
  }

  boxesOf(ids: string[]): Box[] {
    return ids.map((id) => this.box(id)).filter((b) => b !== undefined)
  }

  /** The places of all that lies directly on the page and is not hidden. */
  boxesSeen(): Box[] {
    const seen = this.tops().filter((el) => el.getClientRects().length > 0)
    return this.boxesOf(seen.map((el) => el.dataset.id ?? ''))
  }

  // ── The view ──

  look(view: View) {
    this.view = { x: view.x, y: view.y, z: clampZoom(view.z) }
  }

  zoomAt(z: number, at?: { clientX: number; clientY: number }) {
    const { left, top, width, height } = this.size
    const x = at ? at.clientX - left : width / 2
    const y = at ? at.clientY - top : height / 2
    const to = clampZoom(z)
    const k = to / this.view.z
    this.look({ x: x - (x - this.view.x) * k, y: y - (y - this.view.y) * k, z: to })
  }

  fit(box: Box, most = 1) {
    const { width, height } = this.size
    const z = clamp(Math.min((width - 96) / box.w, (height - 112) / box.h), 0.02, most)
    this.look({ x: (width - box.w * z) / 2 - box.x * z, y: (height - box.h * z) / 2 - box.y * z + 8, z })
  }

  /** Moves the view just as far as it takes to see a box. */
  reveal(box: Box) {
    const { width, height } = this.size
    const { x, y, z } = this.view
    const seen = box.x * z + x < width && right(box) * z + x > 0 && box.y * z + y < height && bottom(box) * z + y > 0
    if (!seen)
      this.look({
        x: width / 2 - (box.x + box.w / 2) * z,
        y: height / 2 - (box.y + Math.min(box.h, height / z) / 2) * z,
        z,
      })
  }

  /** The part of the design that is on the screen. */
  get seen(): Box {
    const { width, height } = this.size
    const { x, y, z } = this.view
    return { x: -x / z, y: -y / z, w: width / z, h: height / z, turn: 0 }
  }

  /** The view that shows all of a box, and nothing more than its form needs. */
  viewOf(box: Box): View {
    const { width, height } = this.size
    const z = clampZoom(Math.min(width / box.w, height / box.h))
    return { x: width / 2 - (box.x + box.w / 2) * z, y: height / 2 - (box.y + box.h / 2) * z, z }
  }

  /** Shows the closed hand over everything, and gets the pointer. A cursor on the stage would give each node a new style. */
  holdView(pointerId: number) {
    this.grabbed.style.display = 'block'
    this.grabbed.setPointerCapture(pointerId)
  }

  get holdsView() {
    return this.grabbed.style.display !== ''
  }

  letViewGo() {
    this.grabbed.style.display = ''
  }

  // ── Drawing ──

  /** The names above the screens, each with the zoom from which on there is room for it. */
  private names: { el: HTMLElement; from: number; away: boolean }[] = []

  takeNames() {
    this.names = [...this.notes.querySelectorAll<HTMLElement>('.label')].map((el) => ({
      el,
      from: Number(el.dataset.from),
      away: el.hasAttribute('data-away'),
    }))
    this.fitNames()
  }

  private fitNames() {
    for (const name of this.names) {
      const away = this.drawn.z < name.from
      if (away === name.away) continue
      name.away = away
      name.el.toggleAttribute('data-away', away)
    }
  }

  draw(marks: Marks) {
    const { x, y, z } = this.view
    const was = this.drawn
    if (x !== was.x || y !== was.y || z !== was.z) {
      for (const el of this.movers) el.style.willChange = 'transform'
      this.world.style.transform = `translate(${x}px, ${y}px) scale(${z})`
      this.notes.style.transform = `translate(${x}px, ${y}px)`
      this.over.style.transform = `translate(${x}px, ${y}px)`
      if (z !== was.z) this.notes.style.setProperty('--z', String(z))
      this.drawn = this.view
      if (z !== was.z) this.fitNames()
      clearTimeout(this.calm)
      this.calm = window.setTimeout(() => {
        for (const el of this.movers) el.style.willChange = ''
        this.sharpen(0)
      }, 180)
    }
    marks.others.forEach(({ id, colour }, i) => {
      const rim = this.otherRims[i] ?? make('rim theirs', this.over)
      this.otherRims[i] = rim
      this.place(rim, this.box(id))
      rim.style.setProperty('--its', colour)
    })
    for (const rim of this.otherRims.slice(marks.others.length)) rim.style.display = 'none'
    const boxes = marks.picked.slice(0, 300).map((id) => ({ id, box: this.box(id) }))
    boxes.forEach(({ id, box }, i) => {
      const rim = this.rims[i] ?? make('rim', this.over)
      this.rims[i] = rim
      this.place(rim, box)
      rim.classList.toggle('part', id.includes('/') || this.el(id)?.dataset.kind === 'instance')
    })
    for (const rim of this.rims.slice(boxes.length)) rim.style.display = 'none'
    this.place(this.hoverRim, marks.hover && !marks.picked.includes(marks.hover) ? this.box(marks.hover) : undefined)
    this.place(this.homeRim, marks.home ? this.box(marks.home) : undefined)
    this.place(this.marquee, marks.marquee)
    this.drawGrip(
      boxes.map((b) => b.box).filter((b) => b !== undefined),
      marks,
    )
    this.drawLines(marks.lines)
  }

  private drawGrip(all: Box[], marks: Marks) {
    const [first] = all
    const box = first && (all.length === 1 ? first : around(all))
    this.place(this.grip, box)
    if (!box) return
    this.grip.classList.toggle('bare', !marks.handles)
    this.grip.classList.toggle('thin', Math.min(box.w, box.h) * this.view.z < 24)
    this.grip.classList.toggle('many', all.length > 1)
    this.badge.classList.toggle('up', this.covers(marks.picked[0] ?? '', box))
    const size = `${Math.round(box.w * 10) / 10} × ${Math.round(box.h * 10) / 10}`
    if (this.badge.textContent !== size) this.badge.textContent = size
  }

  /** Whether something of the design lies where the size of `box` is written. */
  private covers(id: string, box: Box): boolean {
    const low = bottom(box) + 28 / this.view.z
    return [...(this.el(id)?.parentElement?.children ?? [])].slice(0, 200).some((mate) => {
      const other = mate instanceof HTMLElement && mate.dataset.id !== id ? this.box(mate.dataset.id ?? '') : undefined
      return other && other.y < low && bottom(other) > bottom(box) && other.x < right(box) && right(other) > box.x
    })
  }

  private drawLines(lines: Line[]) {
    const { z } = this.view
    lines.forEach((line, i) => {
      const el = this.rules[i] ?? make('rule', this.over)
      this.rules[i] = el
      const size = Math.max(1, line.length * z)
      el.style.cssText = `transform:translate(${line.x * z}px, ${line.y * z}px);width:${line.upright ? 1 : size}px;height:${line.upright ? size : 1}px`
      el.dataset.text = line.text ?? ''
      el.classList.toggle('upright', line.upright)
    })
    for (const el of this.rules.slice(lines.length)) el.style.display = 'none'
  }

  private place(el: HTMLElement, box: Box | undefined) {
    if (!box) {
      el.style.display = 'none'
      return
    }
    const { z } = this.view
    el.style.display = ''
    el.style.transform = `translate(${box.x * z}px, ${box.y * z}px)${box.turn ? ` rotate(${box.turn}deg)` : ''}`
    el.style.width = `${box.w * z}px`
    el.style.height = `${box.h * z}px`
  }
}
