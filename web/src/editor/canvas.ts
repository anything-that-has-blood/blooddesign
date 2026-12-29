import { type Choice, fontLink, type Patch, placed, px, type Shown } from './engine'
import { Runner } from './live'
import { Painter, SMALL } from './painter'
import { crashed } from './trace'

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
  /** What the open comment is about. */
  about: string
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

/** Where the elements are while the painter reads them. */
const OWN_SIZE: View = { x: 0, y: 0, z: 1 }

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
  private readonly aboutRim = make('rim told', this.over)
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
  /** Where the elements of the world are. */
  private lies: View = { x: 0, y: 0, z: 0 }
  private painter: Painter | undefined
  /** If people see what the painter draws. Until its pictures are there, they see the elements. */
  private front = false
  private ended = false
  private toRead: Set<Element> | 'all' | undefined
  /** If the page has live frames, which only run where somebody sees them. */
  private live = false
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
    if (!crashed) void this.bringPainter()
  }

  end() {
    this.ended = true
    this.watcher.disconnect()
    document.fonts.removeEventListener('loadingdone', this.newLetters)
    this.painter?.end()
    this.seer.disconnect()
    this.runner.end()
    clearTimeout(this.sharp)
    this.sheet.remove()
    this.faces.remove()
    for (const link of this.fonts.values()) link.remove()
  }

  private async bringPainter() {
    // Without WebGL, or without a graphics card, the browser goes on drawing the elements.
    const painter = await Painter.open(
      () => this.repaint(),
      () => this.leavePainter(),
    ).catch(() => undefined)
    if (!painter) return
    if (this.ended) {
      painter.end()
      return
    }
    this.painter = painter
    painter.sheet.style.visibility = 'hidden'
    this.world.before(painter.sheet)
    document.fonts.addEventListener('loadingdone', this.newLetters)
    this.toRead = 'all'
    this.repaint(true)
    this.bringFront(performance.now() + 10_000)
  }

  /** Shows what the painter draws as soon as its pictures are there, so that nothing is missing for a moment. */
  private bringFront(latest: number) {
    const { painter } = this
    if (!painter || this.ended) return
    if (this.drawn.z === 0 || this.toRead || (!painter.settled && performance.now() < latest)) {
      setTimeout(() => this.bringFront(latest), 50)
      return
    }
    this.front = true
    this.repaint(true)
    painter.sheet.style.visibility = ''
    this.stage.classList.add('by-painter')
  }

  /** The browser draws the elements itself again, for as long as this design is open. */
  private leavePainter() {
    const { painter } = this
    if (!painter) return
    this.painter = undefined
    this.front = false
    document.fonts.removeEventListener('loadingdone', this.newLetters)
    clearTimeout(this.brings)
    painter.end()
    this.stage.classList.remove('by-painter', 'mixed')
    for (const el of this.world.querySelectorAll('.holds')) el.classList.remove('holds')
    this.said?.remove()
    this.said = undefined
    this.saidOf.clear()
    this.unsaid = undefined
    this.toRead = undefined
    this.bringWorld()
  }

  private readonly newLetters = (e: FontFaceSetLoadEvent) => {
    if (!this.painter?.uses(e.fontfaces)) return
    this.painter?.forget()
    this.toRead = 'all'
    this.repaint(true)
  }

  /** Reads what has changed, and draws. */
  private repaint(sharp = false) {
    const { painter } = this
    if (!painter || this.drawn.z === 0) return
    const { width, height } = this.size
    if (this.toRead) {
      this.live = this.world.querySelector('[data-doc]') !== null
      this.mix()
      // The browser measures best in the design's own size.
      this.bringWorld(OWN_SIZE)
      painter.read(this.world, this.toRead === 'all' ? undefined : this.toRead, (r) => this.inDesign(r))
      this.bringWorld()
      if (painter.missing) {
        this.leavePainter()
        return
      }
      if (SMALL)
        this.unsaid =
          this.toRead === 'all' || this.unsaid === 'all' ? 'all' : new Set([...(this.unsaid ?? []), ...this.toRead])
      this.toRead = undefined
      this.takePictures()
      // Whoever asked for this drawing, what is new has to become sharp, and screen readers have to get its words.
      if (!sharp) this.rest()
    }
    if (sharp) {
      painter.sharpen(this.drawn, width, height)
      this.say()
    }
    painter.frame(this.drawn, width, height)
  }

  /** On touch screens the elements are hidden, because Safari would keep their pictures in memory. Screen readers get the words of
   *  each screen from here instead. */
  private say() {
    const { painter, unsaid } = this
    if (!painter || !unsaid) return
    this.unsaid = undefined
    const roots = this.tops()
    const changed =
      unsaid === 'all' ? undefined : new Set([...unsaid].map((el) => roots.find((root) => root.contains(el))))
    const old = new Map(this.saidOf)
    this.saidOf.clear()
    this.said ??= make('read-aloud', this.stage)
    const { said } = this
    said.replaceChildren(
      ...roots.map((root) => {
        const had = old.get(root)
        const part = had && changed && !changed.has(root) ? had : document.createElement('div')
        if (part !== had)
          part.append(
            ...painter.texts(root).map((text) => {
              const line = document.createElement('p')
              line.textContent = text
              return line
            }),
          )
        this.saidOf.set(root, part)
        return part
      }),
    )
  }
  private unsaid: Set<Element> | 'all' | undefined
  private said: HTMLElement | undefined
  private readonly saidOf = new Map<HTMLElement, HTMLElement>()

  /** The middle and the size of something in the world. */
  private inDesign(at: DOMRect): [number, number, number, number] {
    const { left, top } = this.size
    const { x, y, z } = this.lies
    return [
      (at.left + at.width / 2 - left - x) / z,
      (at.top + at.height / 2 - top - y) / z,
      at.width / z,
      at.height / z,
    ]
  }

  /** Finds its own size. It does so by itself when that changes, but only after the next frame. */
  settle() {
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
    this.toRead = 'all'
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
    this.toRead = 'all'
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
      this.shift = undefined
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
      if (el.parentElement !== parent || el.nextElementSibling !== before) {
        this.readAgain(el.parentElement)
        parent.insertBefore(el, before?.parentElement === parent ? before : null)
      }
      this.readAgain(el)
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

  private readAgain(el: Element | null) {
    if (!this.painter || !el || this.toRead === 'all') return
    this.toRead ??= new Set()
    // When a screen comes or goes, the painter sees that by itself.
    if (el !== this.world) this.toRead.add(el)
  }

  private forget(el: HTMLElement) {
    this.readAgain(el.parentElement)
    this.sleep(el)
    for (const one of [el, ...el.querySelectorAll<HTMLElement>('[data-kind]')]) {
      this.els.delete(one.dataset.id ?? '')
      this.inner.delete(one.dataset.id ?? '')
    }
    el.remove()
  }

  /** These have changed, and with them perhaps the place of anything on the same screen. */
  touched(all: (Element | null)[]) {
    this.boxes.clear()
    this.shift = undefined
    for (const el of all) this.readAgain(el)
  }

  /** The letters of the page are others now. If those of the design are too, the painter finds that out by itself. */
  forgetBoxes() {
    this.boxes.clear()
  }

  /** A drag has moved these by so much from where they were. */
  moved(ids: string[], x: number, y: number) {
    const was = this.shift
    this.shift = { x, y }
    for (const id of ids) {
      const box = this.boxes.get(id)
      // To measure again would make the browser arrange the page at each step.
      const turned = this.el(id)?.parentElement?.closest('[style*="rotate"], [style*="transform"]') ?? this.world
      if (was && box && turned === this.world)
        this.boxes.set(id, { ...box, x: box.x + x - was.x, y: box.y + y - was.y })
      else this.boxes.delete(id)
    }
    const { painter } = this
    if (!painter) return
    const all = ids.map((id) => this.el(id))
    // The first time, the order of the layers may be another one, so the page is read.
    if (!was || this.toRead || !all.every((el) => el && painter.move(el, x - was.x, y - was.y)))
      for (const el of all) this.readAgain(el)
  }
  private shift: Point | undefined

  /** Measures some nodes again, or all, such as after fonts or pictures have come. */
  stale(ids?: string[]) {
    this.shift = undefined
    if (!ids) {
      this.boxes.clear()
      this.toRead = 'all'
      return
    }
    for (const id of ids) {
      this.boxes.delete(id)
      this.readAgain(this.el(id))
    }
  }

  // ── Pictures ──

  /** Gives each picture the copy that fits how large it is seen, a moment after things stand still. */
  private sharpen(wait = 200) {
    clearTimeout(this.sharp)
    this.sharp = window.setTimeout(() => this.sharpenNow(), wait)
  }

  private sharpenNow() {
    // A tab in the background has drawn nothing yet. The first drawing comes back here.
    if (this.drawn.z === 0) return
    const all = [...this.world.querySelectorAll<HTMLImageElement>('img[src*="?side="]')].filter((img) => img.complete)
    if (all.length < this.world.querySelectorAll('img[src*="?side="]').length) this.sharpen(500)
    if (all.length === 0) return
    const { width, height } = this.size
    const dots = devicePixelRatio
    const chosen = this.choose(
      all.map((img) => {
        const [midX, midY, ownW, ownH] = this.inDesign(img.getBoundingClientRect())
        const { x, y, z } = this.drawn
        const [w, h] = [ownW * z, ownH * z]
        const near =
          Math.abs(midX * z + x - width / 2) < 1.5 * width + w / 2 &&
          Math.abs(midY * z + y - height / 2) < 1.5 * height + h / 2
        const side = Number(img.getAttribute('src')?.match(/side=(\d+)/)?.[1])
        return {
          w: w * dots,
          h: h * dots,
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
    if (this.painter) this.takePictures()
  }

  /** The painter gets new pictures, all that come within a moment together. */
  private takePictures() {
    clearTimeout(this.brings)
    this.brings = window.setTimeout(() => {
      if (this.painter?.loadPictures(this.world)) this.painter.build()
      this.repaint(true)
      if ([...this.world.querySelectorAll('img')].some((img) => !img.complete)) this.takePictures()
    }, 60)
  }
  private brings = 0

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
    // What has just changed counts, also before the next frame.
    if (this.toRead) this.repaint()
    const { left, top } = this.size
    const { x: atX, y: atY, z } = this.drawn
    const hits = this.painter
      ? this.painter.at((x - left - atX) / z, (y - top - atY) / z)
      : document.elementsFromPoint(x, y)
    for (const hit of hits) {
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

  /** Puts the elements where the view has them. With the painter they follow at once only for what people type into or use,
   *  and else when the view rests: screen readers go by them, also for what a finger touches. */
  bringWorld(to = this.view) {
    if (this.lies === to) return
    const { x, y, z } = to
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${z})`
    this.lies = to
  }

  /** Says what holds something that people type into or use, because the browser itself shows that. */
  mix() {
    if (!this.painter) return
    for (const el of this.world.querySelectorAll('.holds')) el.classList.remove('holds')
    const shown = this.live || this.typing ? this.world.querySelectorAll('.typing, [data-doc]') : []
    for (const el of shown)
      for (let up = el.parentElement; up && up !== this.world; up = up.parentElement) up.classList.add('holds')
    this.stage.classList.toggle('mixed', shown.length > 0)
  }

  measure(el: HTMLElement): Box {
    const at = el.getBoundingClientRect()
    const { left, top } = this.size
    const { x, y, z } = this.lies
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
    const side = width < 600 ? 16 : 48
    const z = clamp(Math.min((width - 2 * side) / box.w, (height - 112) / box.h), 0.02, most)
    this.look({ x: (width - box.w * z) / 2 - box.x * z, y: (height - box.h * z) / 2 - box.y * z + 8, z })
  }

  /** Shows the first screens of a page. When more follow below, they begin at the top, without an empty space above. */
  start(first: Box, all: Box) {
    this.fit(first)
    const { x, y, z } = this.view
    const top = 56 - first.y * z
    if (top < y && bottom(all) * z + y > this.size.height) this.look({ x, y: top, z })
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

  /** Does what waits until nothing has moved or changed for a moment. */
  private rest() {
    clearTimeout(this.calm)
    this.calm = window.setTimeout(() => {
      for (const el of this.movers) el.style.willChange = ''
      this.bringWorld()
      this.sharpen(0)
      this.repaint(true)
    }, 180)
  }

  draw(marks: Marks) {
    const { x, y, z } = this.view
    const was = this.drawn
    if (!this.front || was.z === 0 || this.typing || this.live) this.bringWorld()
    if (x !== was.x || y !== was.y || z !== was.z) {
      if (!this.front) for (const el of this.movers) el.style.willChange = 'transform'
      this.notes.style.transform = `translate(${x}px, ${y}px)`
      this.over.style.transform = `translate(${x}px, ${y}px)`
      if (z !== was.z) this.notes.style.setProperty('--z', String(z))
      this.drawn = this.view
      if (z !== was.z) this.fitNames()
      this.rest()
    } else if (this.shift && this.painter) this.rest()
    this.repaint()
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
    this.place(this.aboutRim, marks.about ? this.box(marks.about) : undefined)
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
