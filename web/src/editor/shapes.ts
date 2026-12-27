import type { Box, Point } from './canvas'
import { add, isLoose, pageOf, placeStyle } from './commands'
import { type Op, px, round, type Style } from './engine'
import {
  type At,
  across,
  type Drawing,
  digitsFor,
  fitted,
  type Knot,
  MOST_KNOTS,
  mapped,
  nearestOn,
  newDrawing,
  readDrawing,
  resized,
  type Spot,
  type Straight,
  type Strand,
  splitAt,
  steady,
  straightOf,
  strandsOf,
  switched,
  withArm,
  withAttr,
  withKnot,
  withoutKnot,
  writeDrawing,
  writePath,
} from './path'
import { type Studio, setOp } from './studio'

/** What somebody does with points: a new path with the pen, or a change of the points of one that is there. */
export type Sketch =
  | { of: 'pen'; knots: number }
  /** Whether a point is chosen, and whether it has handles. */
  | { of: 'points'; chosen: boolean; soft: boolean }

/** Something that goes on while a button is held down, as in gestures.ts. */
type Drag = { move: (e: PointerEvent) => void; end: (e: PointerEvent) => void; drop?: () => void }
/** Where a new drawing goes: into a frame, before one of its children if the frame lays them out, or on the page. */
export type Landing = { parent: string; laid: boolean; before: string; home: Point }

const css = (n: number) => `${round(n, 100)}px`

/** The drawing of a node that can be changed point by point. */
export const drawingOf = (s: Studio, id: string): Drawing | undefined => {
  if (id.includes('/') || s.canvas.el(id)?.dataset.kind !== 'svg') return undefined
  return readDrawing(s.engine('seen', { id })?.node.text ?? '')
}

// ── Places ──

/** The space between the box of a node and its drawing: its border and its padding. */
type Rim = { left: number; top: number; right: number; bottom: number }
const rimOf = (el: HTMLElement): Rim => {
  const look = getComputedStyle(el)
  const side = (name: string) =>
    px(look.getPropertyValue(`border-${name}-width`)) + px(look.getPropertyValue(`padding-${name}`))
  return { left: side('left'), top: side('top'), right: side('right'), bottom: side('bottom') }
}

const turned = (p: Spot, middle: Spot, degrees: number): Spot => {
  if (!degrees) return p
  const a = (degrees * Math.PI) / 180
  const x = p.x - middle.x
  const y = p.y - middle.y
  return { x: middle.x + x * Math.cos(a) - y * Math.sin(a), y: middle.y + x * Math.sin(a) + y * Math.cos(a) }
}

/** How the units of a drawing lie on the canvas. */
type Grid = { box: Box; rim: Rim; x: number; y: number; sx: number; sy: number }
const gridOf = (box: Box, rim: Rim, { view, fills }: Drawing): Grid => {
  const w = Math.max(0.01, box.w - rim.left - rim.right)
  const h = Math.max(0.01, box.h - rim.top - rim.bottom)
  const least = Math.min(w / view.w, h / view.h)
  const sx = fills ? w / view.w : least
  const sy = fills ? h / view.h : least
  // One that keeps its proportions lies in the middle of its box.
  return { box, rim, sx, sy, x: rim.left + (w - view.w * sx) / 2, y: rim.top + (h - view.h * sy) / 2 }
}
const middleOf = (box: Box): Spot => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 })
const toCanvas = (g: Grid, { view }: Drawing, p: Spot): Spot =>
  turned(
    { x: g.box.x + g.x + (p.x - view.x) * g.sx, y: g.box.y + g.y + (p.y - view.y) * g.sy },
    middleOf(g.box),
    g.box.turn,
  )
const toOwn = (g: Grid, { view }: Drawing, at: Spot): Spot => {
  const p = turned(at, middleOf(g.box), -g.box.turn)
  return { x: view.x + (p.x - g.box.x - g.x) / g.sx, y: view.y + (p.y - g.box.y - g.y) / g.sy }
}

const sameView = (a: Drawing['view'], b: Drawing['view']) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

/** One unit becomes one pixel again, so that edges and arrow heads are as they were meant. */
const flat = (was: Drawing, next: Drawing, { sx, sy }: Grid): Drawing => {
  const { x, y } = was.view
  if (Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005)
    return { ...next, strands: mapped(next.strands, (p) => ({ x: p.x - x, y: p.y - y })) }
  const to = (p: Spot): Spot => ({ x: (p.x - x) * sx, y: (p.y - y) * sy })
  const straight = straightOf(next)
  const width = Math.abs(sx / sy - 1) < 0.005 ? round(next.width * sx, 1000) : next.width
  const strands = straight
    ? strandsOf({ ...straight, from: to(straight.from), to: to(straight.to) }, width)
    : mapped(next.strands, to)
  return { ...(width === next.width ? next : withAttr(next, 'stroke-width', String(width))), width, strands }
}

/** The changes that give a node this drawing, in a box that holds it. What did not change stays where it is. */
const drawnOps = (s: Studio, id: string, grid: Grid, was: Drawing, next: Drawing): Op[] => {
  if (!was.tight) {
    const { sx, sy } = grid
    const fit = fitted({ ...next, view: was.view }, was)
    const { view } = fit
    const text = setOp(id, 'text', writeDrawing(fit, Math.max(sx, sy)).text)
    if (sameView(view, was.view)) return [text]
    const x = grid.x + (view.x - was.view.x) * sx
    const y = grid.y + (view.y - was.view.y) * sy
    return [text, ...boxOps(s, id, grid, { x, y, w: view.w * sx, h: view.h * sy })]
  }
  const own = fitted(flat(was, next, grid))
  const { x, y, w, h } = own.view
  return [
    setOp(id, 'text', writeDrawing(cornered(own)).text),
    ...boxOps(s, id, grid, { x: grid.x + x, y: grid.y + y, w, h }),
  ]
}

/** The same drawing, measured from the corner of its box. */
const cornered = (drawing: Drawing): Drawing => {
  const { x, y, w, h } = drawing.view
  return {
    ...drawing,
    strands: mapped(drawing.strands, (p) => ({ x: p.x - x, y: p.y - y })),
    view: { x: 0, y: 0, w, h },
  }
}

/** The changes of size and place for a drawing whose own box is now `to`, measured from the corner of the node. */
const boxOps = (
  s: Studio,
  id: string,
  { box, rim }: Grid,
  to: { x: number; y: number; w: number; h: number },
): Op[] => {
  const el = s.canvas.el(id)
  if (!el) return []
  const w = to.w + rim.left + rim.right
  const h = to.h + rim.top + rim.bottom
  const loose = isLoose(el)
  // A node turns around its middle, and that has moved.
  const middle = turned(
    { x: box.x + to.x - rim.left + w / 2, y: box.y + to.y - rim.top + h / 2 },
    middleOf(box),
    box.turn,
  )
  const style: Style = { width: css(w), height: css(h) }
  if (!loose && getComputedStyle(el).flexGrow !== '0') Object.assign(style, { 'flex-grow': '0', 'flex-basis': 'auto' })
  if (loose) Object.assign(style, placeStyle(s, id, { x: middle.x - w / 2, y: middle.y - h / 2, w, h }))
  return Object.entries(style).map(([k, value]) => setOp(id, `style.${k}`, value))
}

/** Changes the drawings that are picked, such as their thickness. Each stays where it is. */
export const redraw = (s: Studio, by: (drawing: Drawing) => Drawing | undefined, group = '') => {
  s.change(
    s.picked.now.flatMap((id) => {
      const was = drawingOf(s, id)
      const el = s.canvas.el(id)
      const box = s.canvas.box(id)
      const next = was && by(was)
      return next && el && box ? drawnOps(s, id, gridOf(box, rimOf(el), was), was, next) : []
    }),
    group && `${group} drawing`,
  )
  s.drawNow()
}

/**
 * What a drawing by hand looks like in another size: its points move apart, and its line stays as thick as it is.
 * Other drawings, such as icons, get nothing here and are only scaled.
 */
export const sizer = (s: Studio, id: string): ((w: number, h: number) => string) | undefined => {
  const was = drawingOf(s, id)
  const el = s.canvas.el(id)
  if (!was?.tight || !was.fills || !el) return undefined
  const rim = rimOf(el)
  return (w, h) => {
    const to = [Math.max(0.1, w - rim.left - rim.right), Math.max(0.1, h - rim.top - rim.bottom)] as const
    return writeDrawing(resized(was, ...to)).text
  }
}

/** Sizes in pixels that somebody typed, with the drawings that go with them. */
export const sizeOps = (s: Studio, rules: Record<string, string>): Op[] => {
  const now = (text: string | undefined, was: number) => (/^[\d.]+px$/.test(text ?? '') ? px(text) : was)
  if (!('width' in rules) && !('height' in rules)) return []
  return s.picked.now.flatMap((id) => {
    const box = s.canvas.box(id)
    const text = box && sizer(s, id)?.(now(rules.width, box.w), now(rules.height, box.h))
    return text ? [setOp(id, 'text', text)] : []
  })
}

// ── On the canvas ──

type Shown = { id: string; beat: number; drawing: Drawing | undefined; straight: Straight | undefined; rim: Rim }
type Live = { id: string; grid: Grid; drawing: Drawing; strands: Strand[] }

const SVG = 'http://www.w3.org/2000/svg'
const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)
const least = (e: PointerEvent) => (e.pointerType === 'touch' ? 8 : 3)

/** What lies over a drawing while somebody makes or changes it, and what the pointer does there. */
export class Shapes {
  private readonly marks = document.createElement('div')
  private readonly lines = document.createElementNS(SVG, 'svg')
  private readonly spine = this.stroke('spine')
  /** The lines to the handles, and the way to the pointer. */
  private readonly arms = this.stroke('arms')
  /** The same as the spine, but wide enough to be hit. */
  private readonly wide = this.stroke('wide')
  private readonly pool: HTMLElement[] = []
  /** What is picked, read again only after a change. */
  private shown: Shown | undefined
  /** The points of a drawing while they are moved, and where the drawing was at the start. */
  private live: Live | undefined
  /** A new line that is not in the design yet, in places of the canvas. */
  private ghost: Strand[] = []
  /** What the pen has drawn so far, in places of the canvas, and where the next point would be. */
  private draft:
    | { knots: Knot[]; landing: Landing; page: string; next?: Spot | undefined; closes?: boolean }
    | undefined
  /** The drawing whose points can be changed, and the one that is chosen. */
  private points: { id: string; at?: At | undefined } | undefined
  private tapped: { name: string; time: number } = { name: '', time: 0 }
  /** Whether the last press ended a path. A double click that did so does nothing more. */
  private ended = false

  constructor(
    private readonly s: Studio,
    private readonly landing: (e: PointerEvent) => Landing,
  ) {
    this.marks.className = 'knots'
    this.marks.append(this.lines)
    s.canvas.over.append(this.marks)
  }

  private stroke(name: string): SVGPathElement {
    const path = document.createElementNS(SVG, 'path')
    path.classList.add(name)
    this.lines.append(path)
    return path
  }

  // ── What is shown ──

  /** Reads what is picked. Says whether it has marks of its own here, instead of a box with handles. */
  look(): boolean {
    const { s } = this
    if (this.live) return true
    const [id = '', ...more] = s.picked.now
    if (this.points && (this.points.id !== id || more.length > 0 || s.tool.now !== 'move')) this.close()
    if (!s.may || s.busy || id === '' || more.length > 0) {
      this.shown = undefined
      return false
    }
    if (this.shown?.id !== id || this.shown.beat !== s.beat.now) {
      const el = s.canvas.el(id)
      const drawing = drawingOf(s, id)
      const rim = drawing && el ? rimOf(el) : { left: 0, top: 0, right: 0, bottom: 0 }
      this.shown = { id, beat: s.beat.now, drawing, straight: drawing && straightOf(drawing), rim }
      // Undo, or somebody else, may have taken the drawing or the point away.
      if (!drawing) this.close()
      if (this.points?.at && !this.knotAt(drawing?.strands, this.points.at)) this.points.at = undefined
      this.say()
    }
    return this.points !== undefined || this.shown.straight !== undefined
  }

  /** The drawing with marks, and how it lies on the canvas. */
  private get now(): Live | undefined {
    if (this.live) return this.live
    const { id = '', drawing, rim } = this.shown ?? {}
    const box = id ? this.s.canvas.box(id) : undefined
    if (!drawing || !rim || !box || box.w === 0) return undefined
    return { id, drawing, grid: gridOf(box, rim, drawing), strands: drawing.strands }
  }

  private knotAt(strands: Strand[] | undefined, at: At | undefined): Knot | undefined {
    return at && strands?.[at.strand]?.knots[at.knot]
  }

  /** Tells the page what goes on, for the bar with the buttons. */
  private say() {
    const knot = this.points && this.knotAt(this.now?.strands, this.points.at)
    const next: Sketch | undefined = this.draft
      ? { of: 'pen', knots: this.draft.knots.length }
      : this.points && { of: 'points', chosen: knot !== undefined, soft: Boolean(knot?.in || knot?.out) }
    if (JSON.stringify(next) !== JSON.stringify(this.s.sketch.now)) this.s.sketch.set(next)
  }

  draw() {
    const { x, y, z } = this.s.canvas.view
    const onScreen = (p: Spot): Spot => ({ x: p.x * z + x, y: p.y * z + y })
    const { draft, points } = this
    const now = !draft && this.look() ? this.now : undefined
    const strands = now
      ? mapped(now.strands, (p) => onScreen(toCanvas(now.grid, now.drawing, p)))
      : mapped(draft ? [{ knots: draft.knots, closed: false }] : this.ghost, onScreen)
    this.marks.style.display = strands.length > 0 ? '' : 'none'
    if (strands.length === 0) return
    const line = writePath(strands, 1)
    // A line that is there shows itself, in its own colour.
    this.spine.setAttribute('d', now && !points ? '' : line)
    this.wide.setAttribute('d', points ? line : '')
    const arms: Strand[] = []
    let count = 0
    const mark = (kind: string, at: Spot, name: string) => {
      const el = this.pool[count] ?? document.createElement('div')
      if (!el.isConnected) this.marks.append(el)
      this.pool[count] = el
      count += 1
      if (el.className !== kind) el.className = kind
      if (el.dataset.mark !== name) el.dataset.mark = name
      el.style.cssText = `transform:translate(${round(at.x, 10)}px, ${round(at.y, 10)}px)`
    }
    const handles = (knot: Knot | undefined, name: string, sides: ('in' | 'out')[]) => {
      for (const side of sides) {
        const arm = knot?.[side]
        if (!knot || !arm) continue
        arms.push({ knots: [{ x: knot.x, y: knot.y }, { ...arm }], closed: false })
        mark('knot arm', arm, `${name} ${side}`)
      }
    }
    const [first] = strands
    if (draft && first) {
      const { knots } = first
      const last = knots.at(-1)
      knots.forEach((k, i) => {
        mark(i === 0 && draft.closes ? 'knot on' : 'knot', k, '')
      })
      handles(last, '', ['in', 'out'])
      if (last && draft.next) {
        const next = draft.closes && knots[0] ? knots[0] : onScreen(draft.next)
        arms.push({ knots: [{ x: last.x, y: last.y, ...(last.out ? { out: last.out } : {}) }, next], closed: false })
      }
    } else if (now && points) {
      strands.forEach(({ knots }, i) => {
        knots.forEach((k, j) => {
          mark(points.at?.strand === i && points.at.knot === j ? 'knot on' : 'knot', k, `${i} ${j}`)
        })
      })
      // The handles come last, so that they can be taken where they lie on a point.
      const { strand = -1, knot = -1 } = points.at ?? {}
      const { knots, closed } = strands[strand] ?? { knots: [], closed: false }
      const many = knots.length
      const before = knot > 0 ? knot - 1 : closed ? many - 1 : -1
      const after = knot < many - 1 ? knot + 1 : closed ? 0 : -1
      handles(knots[knot], `${strand} ${knot}`, ['in', 'out'])
      if (before !== knot) handles(knots[before], `${strand} ${before}`, before === after ? ['in', 'out'] : ['out'])
      if (after !== knot && after !== before) handles(knots[after], `${strand} ${after}`, ['in'])
    } else if (now && first?.knots[0] && first.knots[1]) {
      mark('knot', first.knots[0], 'from')
      mark('knot', first.knots[1], 'to')
    }
    this.arms.setAttribute('d', writePath(arms, 1))
    for (const el of this.pool.slice(count)) el.style.display = 'none'
  }

  // ── The pointer ──

  /** Whole pixels, or finer steps when somebody looks closely. */
  private get steps() {
    return this.s.canvas.view.z > 3 ? 10 : 1
  }
  private spot(e: PointerEvent, from?: Spot): Spot {
    const at = this.s.canvas.point(e)
    if (from && e.shiftKey) return steady(from, at, this.steps)
    return { x: round(at.x, this.steps), y: round(at.y, this.steps) }
  }

  /** What begins on one of the marks, if there is one below the pointer. */
  grab(e: PointerEvent): Drag | undefined {
    this.ended = false
    const { now, points } = this
    const straight = this.shown?.straight
    if (!now) return undefined
    const { grid, drawing, strands } = now
    const mark = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('[data-mark]') : null
    const own = (at: Spot) => toOwn(grid, drawing, at)
    const seen = (at: Spot) => toCanvas(grid, drawing, at)
    if (!points) {
      const name = mark?.dataset.mark
      if (!straight || (name !== 'from' && name !== 'to')) return undefined
      const other = seen(straight[name === 'from' ? 'to' : 'from'])
      return this.reshape(e, now, (m) => strandsOf({ ...straight, [name]: own(this.spot(m, other)) }, drawing.width))
    }
    if (e.target === this.wide) return this.add(e, now)
    if (!mark) return undefined
    const [strand = 0, knot = 0, side] = (mark.dataset.mark ?? '')
      .split(' ')
      .map((n) => (/^\d+$/.test(n) ? Number(n) : n))
    const at = { strand: Number(strand), knot: Number(knot) }
    const is = this.knotAt(strands, at)
    if (!is) return undefined
    const from = seen(is)
    if (side === 'in' || side === 'out')
      return this.reshape(e, now, (m) => withArm(strands, at, side, own(this.spot(m, from)), m.altKey))
    this.choose(at)
    const again = this.tapped.name === mark.dataset.mark && e.timeStamp - this.tapped.time < 400
    this.tapped = { name: again ? '' : (mark.dataset.mark ?? ''), time: e.timeStamp }
    return this.reshape(
      e,
      now,
      (m) => withKnot(strands, at, own(this.spot(m, from))),
      () => again && this.switch(),
    )
  }

  /** Puts a new point where the path is pressed. It can be moved at once. */
  private add(e: PointerEvent, now: Live): Drag | undefined {
    const { grid, drawing } = now
    const near = nearestOn(now.strands, toOwn(grid, drawing, this.s.canvas.point(e)))
    if (!near) return undefined
    const strands = splitAt(now.strands, near)
    const at = { strand: near.strand, knot: near.knot + 1 }
    const from = toCanvas(grid, drawing, this.knotAt(strands, at) ?? { x: 0, y: 0 })
    return this.reshape(
      e,
      now,
      (m) => {
        if (this.points) this.points.at = at
        return withKnot(strands, at, toOwn(grid, drawing, this.spot(m, from)))
      },
      () => {
        this.keep(now, strands)
        this.choose(at)
      },
    )
  }

  /** Lets the pointer change the points. Only the path is drawn anew meanwhile: its box follows at the end. */
  private reshape(e: PointerEvent, now: Live, change: (m: PointerEvent) => Strand[], click?: () => void): Drag {
    const { s } = this
    const { id, grid, drawing } = now
    const path = () => s.canvas.el(id)?.querySelector('path')
    const kept = path()?.getAttribute('d') ?? ''
    const back = () => {
      this.live = undefined
      s.canvas.el(id)?.classList.remove('shaping')
      path()?.setAttribute('d', kept)
    }
    return {
      move: (m) => {
        if (!this.live) {
          if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) <= least(e)) return
          s.canvas.el(id)?.classList.add('shaping')
        }
        this.live = { id, grid, drawing, strands: change(m) }
        path()?.setAttribute('d', writePath(this.live.strands, digitsFor(Math.max(grid.sx, grid.sy))))
        s.draw()
      },
      end: () => {
        const strands = this.live?.strands
        back()
        if (strands) this.keep(now, strands)
        else click?.()
      },
      drop: back,
    }
  }

  /** Takes the new points into the design, as one step. */
  private keep({ id, grid, drawing }: Live, strands: Strand[], group = '') {
    const { s } = this
    if (strands.length === 0) s.change([{ op: 'remove', id }])
    else s.change(drawnOps(s, id, grid, drawing, { ...drawing, strands }), group)
    s.drawNow()
  }

  // ── Lines ──

  /** Draws a new line or arrow. */
  line(e: PointerEvent, end: boolean): Drag {
    const { s } = this
    const from = this.spot(e)
    const landing = this.landing(e)
    let to = from
    s.busy = true
    const strands = () => strandsOf({ from, to, start: false, end }, 2)
    return {
      move: (m) => {
        to = this.spot(m, from)
        this.ghost = strands()
        s.draw()
      },
      end: () => {
        this.ghost = []
        if (distance(from, to) < 3) to = { x: from.x + 100, y: from.y }
        this.create(strands(), end ? 'Arrow' : 'Line', landing)
        s.drawNow()
        s.tool.set('move')
      },
      drop: () => {
        this.ghost = []
      },
    }
  }

  private create(strands: Strand[], name: string, { parent, laid, before, home }: Landing) {
    const { s } = this
    const made = newDrawing(strands)
    const { x, y, w, h } = made.view
    // In a frame it has the colour of the letters there. The canvas itself can be light or dark.
    const colour: Style = parent === pageOf(s) ? { color: '#808080' } : {}
    const size: Style = { width: css(w), height: css(h), ...colour }
    const place: Style = laid
      ? { 'flex-shrink': '0' }
      : { position: 'absolute', left: css(x - home.x), top: css(y - home.y) }
    const text = writeDrawing(cornered(made)).text
    const id = add(s, { kind: 'svg', parent, name, text, style: { ...place, ...size } }, before)
    s.drawNow()
    s.pick([id])
  }

  // ── The pen ──

  /** Whether a place is on a point, as far as somebody can tell on the screen. */
  private hits(e: PointerEvent, knot: Knot | undefined): boolean {
    const reach = (e.pointerType === 'touch' ? 20 : 8) / this.s.canvas.view.z
    return knot !== undefined && distance(this.s.canvas.point(e), knot) <= reach
  }

  /** Puts the next point of a path. Dragging pulls its handles out. */
  pen(e: PointerEvent): Drag {
    const { s } = this
    this.ended = false
    if (!this.draft) {
      s.pick([])
      this.draft = { knots: [], landing: this.landing(e), page: pageOf(s) }
    }
    const { draft } = this
    const before = draft.knots
    const [first] = before
    const last = before.at(-1)
    const closes = before.length > 1 && this.hits(e, first)
    const ends = !closes && this.hits(e, last)
    const knot: Knot = closes && first ? { ...first } : this.spot(e, last)
    draft.next = undefined
    draft.closes = closes
    if (!closes && !ends) draft.knots = [...before, knot]
    this.say()
    s.draw()
    let pulled = false
    return {
      move: (m) => {
        if (ends || (!pulled && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) <= least(e))) return
        pulled = true
        const out = this.spot(m, knot)
        const into = across(knot, out, distance(knot, out))
        if (closes) draft.knots = [{ ...knot, in: into }, ...before.slice(1)]
        else draft.knots = [...before, { ...knot, in: into, out }]
        s.draw()
      },
      end: () => {
        if (closes || (ends && before.length > 1) || draft.knots.length >= MOST_KNOTS) {
          this.ended = true
          this.finish(closes)
        }
      },
      drop: () => {
        draft.knots = before
        draft.closes = false
        if (before.length === 0) this.draft = undefined
        this.say()
      },
    }
  }

  /** Shows where the next point would be. */
  hover(e: PointerEvent) {
    const { draft } = this
    if (!draft || e.pointerType === 'touch') return
    draft.closes = draft.knots.length > 1 && this.hits(e, draft.knots[0])
    draft.next = this.spot(e, draft.knots.at(-1))
    this.s.draw()
  }

  /** Takes back the last point. Says whether there was one. */
  back(): boolean {
    const { draft } = this
    if (!draft) return false
    draft.knots = draft.knots.slice(0, -1)
    draft.closes = false
    if (draft.knots.length === 0) this.draft = undefined
    this.say()
    this.s.draw()
    return true
  }

  /** Ends the path that the pen draws, and puts it into the design. */
  finish(closed = false) {
    const { s, draft } = this
    if (!draft) return
    this.draft = undefined
    this.say()
    if (draft.knots.length < 2) {
      s.draw()
      return
    }
    // Its frame may be gone meanwhile.
    const { landing, page } = draft
    const gone = page === pageOf(s) && landing.parent !== page && !s.canvas.el(landing.parent)
    const place = gone ? { parent: page, laid: false, before: '', home: { x: 0, y: 0 } } : landing
    this.create([{ knots: draft.knots, closed }], 'Path', place)
    if (s.tool.now === 'pen') s.tool.set('move')
  }

  // ── The points of a path ──

  /** Lets somebody change the points of a drawing. Says whether it can be: arrows and icons of many parts cannot. */
  open(id: string): boolean {
    const { s } = this
    const drawing = s.may ? drawingOf(s, id) : undefined
    if (!drawing || !canOpen(drawing)) return false
    s.tool.set('move')
    s.pick([id])
    this.points = { id }
    this.shown = undefined
    s.drawNow()
    this.say()
    return true
  }

  close() {
    if (!this.points) return
    this.points = undefined
    this.say()
    this.s.draw()
  }

  private choose(at: At | undefined) {
    if (this.points) this.points.at = at
    this.say()
    this.s.draw()
  }

  /** Changes the chosen point. */
  private change(by: (strands: Strand[], at: At) => Strand[], group = ''): boolean {
    const { now } = this
    const at = this.points?.at
    if (!now || !at || !this.knotAt(now.strands, at)) return false
    this.keep(now, by(now.strands, at), group)
    this.say()
    return true
  }

  /** Makes a corner of the chosen point, or a curve. */
  switch() {
    this.change(switched)
  }
  /** Deletes the chosen point. */
  cut() {
    const at = this.points?.at
    if (!this.change(withoutKnot) || !at) return
    this.choose(this.knotAt(this.now?.strands, at) && at)
  }

  /** What a double click does. Says whether it did something, or belongs to the pen or a point. */
  twice(e: MouseEvent, last: string): boolean {
    if (this.ended) return true
    // The point below it was changed by the second press already.
    if (this.points && (this.points.id === last || e.timeStamp - this.tapped.time < 500)) return true
    return last !== '' && this.open(last)
  }

  /** The keys for the pen and for points. Says whether one was used. */
  key(e: KeyboardEvent): boolean {
    const { s, draft, points } = this
    if ((!draft && !points) || e.ctrlKey || e.metaKey || e.altKey) return false
    const onCanvas = e.target === s.canvas.stage || e.target === document.body
    if (e.key === 'Escape' || (e.key === 'Enter' && onCanvas)) {
      if (draft) this.finish()
      else this.close()
      return true
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (draft) this.back()
      else this.cut()
      return true
    }
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    const now = this.now
    if (!way || !points?.at || !now) return false
    const [x = 0, y = 0] = way.map((n) => n * (e.shiftKey ? 10 : 1))
    return this.change((strands, at) => {
      const from = toCanvas(now.grid, now.drawing, this.knotAt(strands, at) ?? { x: 0, y: 0 })
      return withKnot(strands, at, toOwn(now.grid, now.drawing, { x: from.x + x, y: from.y + y }))
    }, 'nudge point')
  }
}

/** Whether the points of a drawing can be changed one by one. Those of an arrow head belong to its line. */
export const canOpen = (drawing: Drawing): boolean => {
  const straight = straightOf(drawing)
  return !straight?.start && !straight?.end
}

/** A drawing that is only a few pixels high or wide is hard to hit. Finds one next to the pointer. */
export const thinAt = (s: Studio, e: MouseEvent): string => {
  const { canvas } = s
  for (const [dx, dy] of [
    [0, 0],
    [0, -4],
    [0, 4],
    [-4, 0],
    [4, 0],
  ] as const) {
    const el = canvas.under(e.clientX + dx, e.clientY + dy)
    const kind = el?.dataset.kind
    // What lies exactly below the pointer comes first, unless it is only the ground.
    if (dx === 0 && dy === 0 && kind !== undefined && kind !== 'svg' && kind !== 'frame') return ''
    const box = el && kind === 'svg' ? canvas.box(el.dataset.id ?? '') : undefined
    if (box && Math.min(box.w, box.h) * canvas.view.z < 8) return el?.dataset.id ?? ''
  }
  return ''
}
