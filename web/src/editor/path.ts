/**
 * The paths that people draw: how they are read from the SVG of a drawing, changed, and written again. It knows nothing
 * of the page, so that the tests can run it alone. What it cannot write again without a loss it does not read.
 */
export type Spot = { x: number; y: number }
/** A point of a path. `in` and `out` are the ends of its handles, for the curves that come and go. */
export type Knot = Spot & { in?: Spot; out?: Spot }
export type Strand = { knots: Knot[]; closed: boolean }
type Attr = [name: string, raw: string]
type View = { x: number; y: number; w: number; h: number }
export type Drawing = {
  /** The attributes as they were written, so that those that nobody knows here stay as they are. */
  svg: Attr[]
  path: Attr[]
  strands: Strand[]
  view: View
  /** Whether it fills its box in both directions, instead of keeping its proportions. */
  fills: boolean
  /** The thickness of its line, or 0 without one. */
  width: number
  /** Whether its box ends where the drawing ends. An icon has room around it, and keeps that. */
  tight: boolean
}
export type Heads = { start: boolean; end: boolean }
export type Straight = Heads & { from: Spot; to: Spot }

/** More points than this are no drawing by hand, and would make the canvas slow. */
export const MOST_KNOTS = 400

// ── Reading ──

const ATTRS = '((?:\\s+[\\w:-]+="[^"<>]*")*)\\s*'
const SHAPE = new RegExp(`^<svg${ATTRS}><path${ATTRS}/></svg>$`)
const attrsOf = (text = ''): Attr[] => [...text.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1] ?? '', m[2] ?? ''])
const rawOf = (attrs: Attr[], name: string) => attrs.find(([k]) => k === name)?.[1]
const withValue = (attrs: Attr[], name: string, raw: string): Attr[] =>
  attrs.some(([k]) => k === name) ? attrs.map((a) => (a[0] === name ? [name, raw] : a)) : [...attrs, [name, raw]]
const written = (attrs: Attr[]) => attrs.map(([k, v]) => ` ${k}="${v}"`).join('')
const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i
/** How many numbers each command takes. Arcs are not here: they cannot become curves without a loss. */
const TAKES: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, z: 0 }

type Step = { name: string; args: number[] }

/** The commands of a path, each with just the numbers that it takes. */
const stepsOf = (d: string): Step[] | undefined => {
  const out: Step[] = []
  let rest = d.trim()
  let name = ''
  while (rest !== '') {
    const letter = /^[a-z]/i.exec(rest)?.[0]
    if (letter) {
      name = letter
      rest = rest.slice(1).trimStart()
    } else if (name === '' || name.toLowerCase() === 'z') return undefined
    const takes = TAKES[name.toLowerCase()]
    if (takes === undefined) return undefined
    const args: number[] = []
    while (args.length < takes) {
      const found = NUMBER.exec(rest)?.[0]
      if (found === undefined) return undefined
      args.push(Number(found))
      rest = rest.slice(found.length).replace(/^\s*,?\s*/, '')
    }
    if (args.some((n) => !Number.isFinite(n)) || out.length > 4 * MOST_KNOTS) return undefined
    out.push({ name, args })
    // What follows the first pair of a move is a line.
    if (name === 'm') name = 'l'
    if (name === 'M') name = 'L'
  }
  return out
}

const near = (a: Spot, b: Spot, by = 1e-6) => Math.abs(a.x - b.x) <= by && Math.abs(a.y - b.y) <= by
const mix = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

/** The points of a path, or nothing if some of it has no place in them. */
export const readPath = (d: string): Strand[] | undefined => {
  const steps = stepsOf(d)
  if (steps?.[0]?.name.toLowerCase() !== 'm') return undefined
  const strands: Strand[] = []
  let at: Spot = { x: 0, y: 0 }
  /** The last handle, for the commands that mirror it, and which kind of curve it was of. */
  let last: { of: string; at: Spot } | undefined
  for (const { name, args } of steps) {
    const kind = name.toLowerCase()
    const from = name === kind ? at : { x: 0, y: 0 }
    const spot = (i: number): Spot => ({ x: from.x + (args[i] ?? 0), y: from.y + (args[i + 1] ?? 0) })
    const strand = strands.at(-1)
    if (kind === 'm') {
      at = spot(0)
      strands.push({ knots: [{ ...at }], closed: false })
      last = undefined
      continue
    }
    const before = strand?.knots.at(-1)
    // After the end of a closed one, only a move begins the next.
    if (!strand || !before || strand.closed) return undefined
    if (kind === 'z') {
      strand.closed = true
      const [first] = strand.knots
      if (first && before !== first && near(first, before)) {
        strand.knots.pop()
        if (before.in) first.in = before.in
      }
      if (first) at = { x: first.x, y: first.y }
      last = undefined
      continue
    }
    const mirrored = (of: string): Spot =>
      last?.of === of ? { x: 2 * at.x - last.at.x, y: 2 * at.y - last.at.y } : { ...at }
    let to: Spot
    let handles: [Spot, Spot] | undefined
    if (kind === 'h') to = { x: from.x + (args[0] ?? 0), y: at.y }
    else if (kind === 'v') to = { x: at.x, y: from.y + (args[0] ?? 0) }
    else if (kind === 'l') to = spot(0)
    else if (kind === 'c') {
      handles = [spot(0), spot(2)]
      to = spot(4)
    } else if (kind === 's') {
      handles = [mirrored('c'), spot(0)]
      to = spot(2)
    } else {
      const middle = kind === 'q' ? spot(0) : mirrored('q')
      to = kind === 'q' ? spot(2) : spot(0)
      handles = [mix(at, middle, 2 / 3), mix(to, middle, 2 / 3)]
      last = { of: 'q', at: middle }
    }
    if (kind === 'c' || kind === 's') last = { of: 'c', at: handles?.[1] ?? to }
    else if (!handles) last = undefined
    const knot: Knot = { ...to }
    if (handles && !near(handles[0], at)) before.out = handles[0]
    if (handles && !near(handles[1], to)) knot.in = handles[1]
    strand.knots.push(knot)
    at = to
  }
  return strands.reduce((n, s) => n + s.knots.length, 0) > MOST_KNOTS ? undefined : strands
}

/** The drawing in the SVG of a node, if it is one path that can be written again without a loss. */
export const readDrawing = (text: string): Drawing | undefined => {
  const found = SHAPE.exec(text.trim())
  if (!found) return undefined
  const svg = attrsOf(found[1])
  const path = attrsOf(found[2])
  const all = [...svg, ...path]
  if (all.some(([k]) => k === 'transform') || new Set(path.map(([k]) => k)).size < path.length) return undefined
  const box = (rawOf(svg, 'viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const [x = 0, y = 0, w = 0, h = 0] = box
  if (box.length !== 4 || !box.every(Number.isFinite) || w <= 0 || h <= 0) return undefined
  const keeps = rawOf(svg, 'preserveAspectRatio') ?? 'xMidYMid meet'
  if (keeps !== 'none' && !/^xMidYMid( meet)?$/.test(keeps)) return undefined
  const strands = readPath(rawOf(path, 'd') ?? '')
  if (!strands) return undefined
  const known = (name: string) => rawOf(path, name) ?? rawOf(svg, name)
  const thick = Number(known('stroke-width') ?? '1')
  if (!Number.isFinite(thick) || thick < 0) return undefined
  const width = (known('stroke') ?? 'none') === 'none' ? 0 : thick
  const drawing = { svg, path, strands, view: { x, y, w, h }, fills: keeps === 'none', width, tight: false }
  const own = viewOf(drawing)
  const by = Math.min(0.05, Math.max(w, h) * 0.005)
  drawing.tight =
    known('stroke-dasharray') === undefined &&
    [own.x - x, own.y - y, own.w - w, own.h - h].every((n) => Math.abs(n) <= by)
  return drawing
}

// ── Writing ──

const number = (n: number, digits: number) => String(Number(n.toFixed(digits)) || 0)

export const writePath = (strands: Strand[], digits = 3): string => {
  const at = (p: Spot) => `${number(p.x, digits)} ${number(p.y, digits)}`
  const same = (a: Spot, b: Spot) => at(a) === at(b)
  return strands
    .map(({ knots, closed }) => {
      const part = (a: Knot, b: Knot, closes = false) => {
        const out = a.out && !same(a.out, a) ? a.out : undefined
        const into = b.in && !same(b.in, b) ? b.in : undefined
        if (!out && !into) return closes ? '' : `L${at(b)}`
        return `C${at(out ?? a)} ${at(into ?? b)} ${at(b)}`
      }
      const [first] = knots
      const last = knots.at(-1)
      if (!first || !last) return ''
      const lines = knots.slice(1).map((knot, i) => part(knots[i] ?? first, knot))
      return `M${at(first)}${lines.join('')}${closed ? `${part(last, first, true)}Z` : ''}`
    })
    .join('')
}

/** The same drawing with these points, in a box that holds them. The scale says how large one unit is shown. */
export const writeDrawing = (drawing: Drawing, scale = 1): { text: string; view: View } => {
  const digits = Math.min(8, Math.max(3, Math.ceil(Math.log10(Math.max(scale, 1e-6))) + 3))
  const { view } = drawing
  const n = (at: number) => number(at, digits)
  const svg = withValue(drawing.svg, 'viewBox', `${n(view.x)} ${n(view.y)} ${n(view.w)} ${n(view.h)}`)
  const path = withValue(drawing.path, 'd', writePath(drawing.strands, digits))
  return { text: `<svg${written(svg)}><path${written(path)}/></svg>`, view }
}

/** Sets an attribute where it is written already: at the path, or at the whole drawing. */
export const withAttr = (drawing: Drawing, name: string, value: string): Drawing => {
  const at = rawOf(drawing.path, name) === undefined && rawOf(drawing.svg, name) !== undefined ? 'svg' : 'path'
  return { ...drawing, [at]: withValue(drawing[at], name, escaped(value)) }
}
export const attrOf = (drawing: Drawing, name: string): string =>
  (rawOf(drawing.path, name) ?? rawOf(drawing.svg, name) ?? '')
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

// ── Measures ──

/** The two points and the handles of each part of a path. */
export const partsOf = ({ knots, closed }: Strand): [Knot, Spot, Spot, Knot][] =>
  knots.flatMap((a, i): [Knot, Spot, Spot, Knot][] => {
    const b = knots[i + 1] ?? (closed ? knots[0] : undefined)
    return b && b !== a ? [[a, a.out ?? a, b.in ?? b, b]] : b && a.out && a.in ? [[a, a.out, a.in, a]] : []
  })

const curveAt = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
}

/** Where a curve turns back in one direction: there it is widest. */
const turns = (a: number, b: number, c: number, d: number): number[] => {
  const i = 3 * (-a + 3 * b - 3 * c + d)
  const j = 6 * (a - 2 * b + c)
  const k = 3 * (b - a)
  if (Math.abs(i) < 1e-9) return Math.abs(j) < 1e-9 ? [] : [-k / j]
  const root = Math.sqrt(j * j - 4 * i * k)
  return Number.isNaN(root) ? [] : [(-j + root) / (2 * i), (-j - root) / (2 * i)]
}

/** The box around the points and curves, without the thickness of the line. */
export const boundsOf = (strands: Strand[]): View => {
  const xs = strands.flatMap((s) => s.knots.map((k) => k.x))
  const ys = strands.flatMap((s) => s.knots.map((k) => k.y))
  for (const [a, b, c, d] of strands.flatMap(partsOf)) {
    const inside = (t: number) => t > 0 && t < 1
    for (const t of turns(a.x, b.x, c.x, d.x).filter(inside)) xs.push(curveAt(a.x, b.x, c.x, d.x, t))
    for (const t of turns(a.y, b.y, c.y, d.y).filter(inside)) ys.push(curveAt(a.y, b.y, c.y, d.y, t))
  }
  if (xs.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** How far the line reaches beyond its points. The tip of a sharp corner may reach further. */
const edgeOf = (d: { svg: Attr[]; path: Attr[]; width: number }) => {
  const round = (rawOf(d.path, 'stroke-linejoin') ?? rawOf(d.svg, 'stroke-linejoin')) === 'round'
  return (d.width / 2) * (round ? 1 : 4)
}

type Sized = { svg: Attr[]; path: Attr[]; width: number; strands: Strand[] }
/** The box that a drawing needs. */
const viewOf = (drawing: Sized): View => {
  const { x, y, w, h } = boundsOf(drawing.strands)
  const edge = edgeOf(drawing)
  // A box without a size could not be seen or picked.
  return { x: x - edge, y: y - edge, w: Math.max(w + 2 * edge, 0.1), h: Math.max(h + 2 * edge, 0.1) }
}

/** Gives a drawing the box that its points need now. One that had room around it before keeps that. */
export const fitted = (drawing: Drawing, before = drawing): Drawing => {
  const own = viewOf(drawing)
  if (drawing.tight) return { ...drawing, view: own }
  const was = drawing.view
  // The points of an icon may reach over its edge already. Only what grows beyond both makes the box larger.
  const old = viewOf(before)
  const low = (now: number, then: number, edge: number) => (now < Math.min(then, edge) - 1e-6 ? now : edge)
  const high = (now: number, then: number, edge: number) => (now > Math.max(then, edge) + 1e-6 ? now : edge)
  const x = low(own.x, old.x, was.x)
  const y = low(own.y, old.y, was.y)
  const w = high(own.x + own.w, old.x + old.w, was.x + was.w) - x
  const h = high(own.y + own.h, old.y + old.h, was.y + was.h) - y
  return { ...drawing, view: { x, y, w, h } }
}

const moved = (p: Spot, by: (p: Spot) => Spot): Spot => by({ x: p.x, y: p.y })
/** All points and handles, each put somewhere else. */
export const mapped = (strands: Strand[], by: (p: Spot) => Spot): Strand[] =>
  strands.map(({ knots, closed }) => ({
    closed,
    knots: knots.map((k) => ({
      ...moved(k, by),
      ...(k.in ? { in: moved(k.in, by) } : {}),
      ...(k.out ? { out: moved(k.out, by) } : {}),
    })),
  }))

/** The drawing in another size, with a line that is as thick as before. */
export const resized = (drawing: Drawing, w: number, h: number): Drawing => {
  const straight = straightOf(drawing)
  const { view } = drawing
  const edge = edgeOf(drawing)
  const side = (at: number, start: number, was: number, now: number) => {
    const room = was - 2 * edge
    return room > 0.01 ? edge + ((at - start - edge) * Math.max(0, now - 2 * edge)) / room : now / 2
  }
  const into =
    (wide: number, high: number) =>
    (p: Spot): Spot => ({ x: side(p.x, view.x, view.w, wide), y: side(p.y, view.y, view.h, high) })
  if (!straight) return { ...drawing, strands: mapped(drawing.strands, into(w, h)), view: { x: 0, y: 0, w, h } }
  // The heads keep their size, and may reach beyond the ends: then the line itself is a bit shorter.
  let [wide, high] = [w, h]
  let next = drawing
  for (let i = 0; i < 4; i++) {
    const to = into(wide, high)
    next = lined(drawing, { ...straight, from: to(straight.from), to: to(straight.to) })
    wide += w - next.view.w
    high += h - next.view.h
  }
  return next
}

// ── Lines and arrows ──

/** The two sides of an arrow head at `tip`. */
const wings = (tip: Spot, from: Spot, width: number): [Spot, Spot] => {
  const long = Math.hypot(tip.x - from.x, tip.y - from.y)
  const size = Math.min(6 + 3 * width, Math.max(long, 1))
  const way = Math.atan2(from.y - tip.y, from.x - tip.x)
  const side = (turn: number) => ({ x: tip.x + size * Math.cos(way + turn), y: tip.y + size * Math.sin(way + turn) })
  return [side(Math.PI / 5), side(-Math.PI / 5)]
}

/** A line, and its heads as lines of their own: one path, because markers are not kept. */
export const strandsOf = ({ from, to, start, end }: Straight, width: number): Strand[] => {
  const head = (tip: Spot, other: Spot): Strand => {
    const [a, b] = wings(tip, other, width)
    return { knots: [a, { ...tip }, b], closed: false }
  }
  return [
    { knots: [{ ...from }, { ...to }], closed: false },
    ...(start ? [head(from, to)] : []),
    ...(end ? [head(to, from)] : []),
  ]
}

/** The ends of a drawing that is a straight line, with or without heads. */
export const straightOf = (drawing: Drawing): Straight | undefined => {
  const [line, ...heads] = drawing.strands
  const [from, to, ...more] = line?.knots ?? []
  if (!drawing.tight || !line || line.closed || !from || !to || more.length > 0 || heads.length > 2) return undefined
  if (from.out || to.in || drawing.width === 0) return undefined
  const by = 0.02 + drawing.width * 0.01
  for (const [start, end] of [
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ] as const) {
    const made = { from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, start, end }
    const own = strandsOf(made, drawing.width)
    const fits =
      own.length === drawing.strands.length &&
      own.every((strand, i) => {
        const { knots, closed } = drawing.strands[i] ?? { knots: [], closed: true }
        return !closed && strand.knots.every((k, j) => near(k, knots[j] ?? { x: Number.NaN, y: 0 }, by))
      })
    if (fits) return made
  }
  return undefined
}

/** The drawing with this line in it, in a box that fits. */
export const lined = (drawing: Drawing, straight: Straight): Drawing =>
  fitted({ ...drawing, strands: strandsOf(straight, drawing.width) })

/** Another thickness. The heads of an arrow grow with it. */
export const thickened = (drawing: Drawing, width: number): Drawing => {
  const straight = straightOf(drawing)
  const next = { ...withAttr(drawing, 'stroke-width', number(width, 3)), width }
  return straight ? lined(next, straight) : fitted(next, drawing)
}

/** The nearest place in a direction of 45, 90, 135 degrees and so on, a whole number of steps away in both directions. */
export const steady = (from: Spot, to: Spot, steps = 1): Spot => {
  const eighth = Math.PI / 4
  const way = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / eighth) * eighth
  const long = Math.max(0, (to.x - from.x) * Math.cos(way) + (to.y - from.y) * Math.sin(way))
  const whole = (n: number) => (Math.sign(n) * Math.round(Math.abs(n) * steps)) / steps
  return { x: from.x + whole(long * Math.cos(way)), y: from.y + whole(long * Math.sin(way)) }
}

/** A new drawing. Its line has the colour of the node, so that values and themes work for it. */
export const newDrawing = (strands: Strand[], width = 2): Drawing =>
  fitted({
    svg: [
      ['viewBox', ''],
      ['preserveAspectRatio', 'none'],
    ],
    path: [
      ['d', ''],
      ['fill', 'none'],
      ['stroke', 'currentColor'],
      ['stroke-width', String(width)],
      ['stroke-linecap', 'round'],
      ['stroke-linejoin', 'round'],
    ],
    strands,
    view: { x: 0, y: 0, w: 1, h: 1 },
    fills: true,
    width,
    tight: true,
  })
