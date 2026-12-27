import type { Box, Point } from './canvas'
import { add, isLoose, placeStyle } from './commands'
import { type Op, px, round, type Style } from './engine'
import {
  type Drawing,
  fitted,
  mapped,
  newDrawing,
  readDrawing,
  resized,
  type Spot,
  type Straight,
  type Strand,
  steady,
  straightOf,
  strandsOf,
  withAttr,
  writeDrawing,
  writePath,
} from './path'
import { type Studio, setOp } from './studio'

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

/** What lies over a drawing while somebody makes or changes it, and what the pointer does there. */
export class Shapes {
  private readonly marks = document.createElement('div')
  private readonly lines: SVGSVGElement
  private readonly spine: SVGPathElement
  private readonly pool: HTMLElement[] = []
  /** What is picked, read again only after a change. */
  private shown: Shown | undefined
  /** The points of a drawing while they are moved, and where the drawing was at the start. */
  private live: { id: string; grid: Grid; drawing: Drawing; strands: Strand[] } | undefined
  /** A new one that is not in the design yet, in places of the canvas. */
  private ghost: Strand[] = []

  constructor(
    private readonly s: Studio,
    private readonly landing: (e: PointerEvent) => Landing,
  ) {
    const name = 'http://www.w3.org/2000/svg'
    this.marks.className = 'knots'
    this.lines = document.createElementNS(name, 'svg')
    this.spine = document.createElementNS(name, 'path')
    this.spine.classList.add('spine')
    this.lines.append(this.spine)
    this.marks.append(this.lines)
    s.canvas.over.append(this.marks)
  }

  /** Reads what is picked. Says whether it has marks of its own here, instead of a box with handles. */
  look(): boolean {
    const { s } = this
    if (this.live) return true
    const [id = '', ...more] = s.picked.now
    if (!s.may || s.busy || id === '' || more.length > 0) {
      this.shown = undefined
      return false
    }
    if (this.shown?.id !== id || this.shown.beat !== s.beat.now) {
      const el = s.canvas.el(id)
      const drawing = drawingOf(s, id)
      const rim = drawing && el ? rimOf(el) : { left: 0, top: 0, right: 0, bottom: 0 }
      this.shown = { id, beat: s.beat.now, drawing, straight: drawing && straightOf(drawing), rim }
    }
    return this.shown.straight !== undefined
  }

  /** The drawing with marks, and how it lies on the canvas. */
  private get now() {
    if (this.live) return this.live
    const { id = '', drawing, rim } = this.shown ?? {}
    const box = id ? this.s.canvas.box(id) : undefined
    if (!drawing || !rim || !box || box.w === 0) return undefined
    return { id, drawing, grid: gridOf(box, rim, drawing), strands: drawing.strands }
  }

  draw() {
    const { x, y, z } = this.s.canvas.view
    const onScreen = (p: Spot): Spot => ({ x: p.x * z + x, y: p.y * z + y })
    const now = this.look() ? this.now : undefined
    const strands = now
      ? mapped(now.strands, (p) => onScreen(toCanvas(now.grid, now.drawing, p)))
      : mapped(this.ghost, onScreen)
    this.marks.style.display = strands.length > 0 ? '' : 'none'
    if (strands.length === 0) return
    // A line that is there shows itself, in its own colour.
    this.spine.setAttribute('d', now ? '' : writePath(strands, 1))
    let count = 0
    const mark = (kind: string, at: Spot, name: string) => {
      const el = this.pool[count] ?? document.createElement('div')
      if (!el.isConnected) this.marks.append(el)
      this.pool[count] = el
      count += 1
      el.className = kind
      el.dataset.mark = name
      el.style.cssText = `transform:translate(${round(at.x, 10)}px, ${round(at.y, 10)}px)`
    }
    const [from, to] = strands[0]?.knots ?? []
    if (now && from && to) {
      mark('knot', from, 'from')
      mark('knot', to, 'to')
    }
    for (const el of this.pool.slice(count)) el.style.display = 'none'
  }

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
    const name =
      e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('[data-mark]')?.dataset.mark : undefined
    const now = this.now
    const straight = this.shown?.straight
    if (!now || !straight || (name !== 'from' && name !== 'to')) return undefined
    const { grid, drawing } = now
    const other = toCanvas(grid, drawing, straight[name === 'from' ? 'to' : 'from'])
    return this.reshape(e, now, (m) =>
      strandsOf({ ...straight, [name]: toOwn(grid, drawing, this.spot(m, other)) }, drawing.width),
    )
  }

  /** Lets the pointer change the points. Only the path is drawn anew meanwhile: its box follows at the end. */
  private reshape(
    e: PointerEvent,
    now: { id: string; grid: Grid; drawing: Drawing },
    change: (m: PointerEvent) => Strand[],
  ): Drag {
    const { s } = this
    const { id, grid, drawing } = now
    const least = e.pointerType === 'touch' ? 8 : 3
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
          if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) <= least) return
          s.canvas.el(id)?.classList.add('shaping')
        }
        this.live = { id, grid, drawing, strands: change(m) }
        path()?.setAttribute('d', writePath(this.live.strands))
        s.draw()
      },
      end: () => {
        const strands = this.live?.strands
        back()
        if (!strands) return
        s.change(drawnOps(s, id, grid, drawing, { ...drawing, strands }))
        s.drawNow()
      },
      drop: back,
    }
  }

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
        if (Math.hypot(to.x - from.x, to.y - from.y) < 3) to = { x: from.x + 100, y: from.y }
        this.create(strands(), end ? 'Arrow' : 'Line', landing)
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
    const size: Style = { width: css(w), height: css(h) }
    const place: Style = laid
      ? { 'flex-shrink': '0' }
      : { position: 'absolute', left: css(x - home.x), top: css(y - home.y) }
    const id = add(
      s,
      { kind: 'svg', parent, name, text: writeDrawing(cornered(made)).text, style: { ...place, ...size } },
      before,
    )
    s.drawNow()
    s.pick([id])
    s.tool.set('move')
  }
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
