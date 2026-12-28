import { track } from '../insights'
import { download } from '../ui'
import { zip } from '../zip'
import { rgbaOf } from './color'
import { placed, px, type Screen } from './engine'
import {
  type Box,
  type Corners,
  type Crop,
  type Edge,
  type Form,
  type Ink,
  type Paint,
  type Paragraph,
  type Picture,
  PLAIN,
  pptx,
  type Run,
  type Shadow,
  type Shape,
  type Slide,
} from './pptx'
import { cased, levelOf } from './reading'
import type { Studio } from './studio'
import { split } from './styles'
import { standing } from './svg'

/** Drawings become pictures, which have to stay sharp on a large screen. */
const SHARP = 3
/** Where a gradient goes, in degrees from the top. */
const SIDES: Record<string, number> = {
  top: 0,
  'right top': 45,
  right: 90,
  'bottom right': 135,
  bottom: 180,
  'bottom left': 225,
  left: 270,
  'left top': 315,
}
const NONE: Crop = { l: 0, t: 0, r: 0, b: 0 }
const BLOCKED = 'A picture could not be loaded, so it is missing.'

type Clip = Box & { form: Form }
/** What a layer gets from those around it. */
type Around = { alpha: number; turn: number; clip: Clip }

const inkOf = (color: string, alpha = 1): Ink => {
  const [r, g, b, a] = rgbaOf(color)
  return {
    hex: [r, g, b]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase(),
    alpha: a * alpha,
  }
}
const isElement = (node: Node): node is HTMLElement => node.nodeType === Node.ELEMENT_NODE
const isPicture = (el: Element): el is HTMLImageElement => el.localName === 'img'
const isDrawing = (el: Element): el is SVGSVGElement => el.localName === 'svg'

/** Words with their looks. A layer has a class, and what is inside of a text has none. */
const isText = (el: Element) =>
  (el.textContent ?? '').trim() !== '' &&
  [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE || (isElement(node) && node.className === '')) &&
  ![...el.children].some((child) => child.classList.length > 0 || isDrawing(child))

const turnOf = (look: CSSStyleDeclaration) => {
  const [a = 1, b = 0] = (/^matrix\((.*)\)$/.exec(look.transform)?.[1] ?? '').split(',').map(Number)
  const own = look.rotate.endsWith('deg') ? Number.parseFloat(look.rotate) : 0
  return own + (look.transform.startsWith('matrix(') ? (Math.atan2(b, a) * 180) / Math.PI : 0)
}

const stopsOf = (parts: string[], alpha: number) => {
  const read = parts.map((one) => {
    const words = split(one, ' ')
    const at = words.at(-1)?.endsWith('%') ? Number.parseFloat(words.at(-1) ?? '') / 100 : undefined
    return { at, ink: inkOf(words[0] ?? '', alpha) }
  })
  const last = read.length - 1
  return read.map(({ at, ink }, i) => ({ at: at ?? (last > 0 ? i / last : 0), ink }))
}

/** A gradient as PowerPoint knows it, or nothing for one that it does not have. */
const gradientOf = (image: string, alpha: number): Paint | undefined => {
  const [, kind, inside = ''] = /^(linear|radial)-gradient\((.*)\)$/.exec(image) ?? []
  const parts = split(inside, ',')
  if (!kind || parts.length < 2) return undefined
  const [first = ''] = parts
  if (kind === 'radial')
    return {
      kind: 'radial',
      stops: stopsOf(/^(circle|ellipse|at |closest|farthest)/.test(first) ? parts.slice(1) : parts, alpha),
    }
  const to = first.startsWith('to ') ? first.slice(3).split(' ').sort().join(' ') : ''
  const angle = SIDES[to] ?? Number.parseFloat(first)
  const said = to !== '' || first.endsWith('deg')
  // CSS counts from the top, and PowerPoint from the right.
  return { kind: 'linear', angle: (said ? angle : 180) - 90, stops: stopsOf(said ? parts.slice(1) : parts, alpha) }
}

const shareOf = (value: string | undefined) => (value?.endsWith('%') ? Number.parseFloat(value) / 100 : 0.5)

/** Reads one screen from a page of its own, as the browser lays it out. */
class Reader {
  readonly shapes: Shape[] = []
  back: Paint | undefined

  constructor(
    private readonly root: DOMRect,
    private readonly pictures: PictureShelf,
    private readonly notes: Set<string>,
  ) {}

  private place(el: HTMLElement | SVGSVGElement, look: CSSStyleDeclaration, turn: number): Box {
    const r = el.getBoundingClientRect()
    if (turn === 0) return { x: r.x - this.root.x, y: r.y - this.root.y, w: r.width, h: r.height, turn }
    // The browser gives the room that something turned takes up. Its middle is right, and its size is not.
    const [w, h] = 'offsetWidth' in el ? [el.offsetWidth, el.offsetHeight] : [px(look.width), px(look.height)]
    return { x: r.x + (r.width - w) / 2 - this.root.x, y: r.y + (r.height - h) / 2 - this.root.y, w, h, turn }
  }

  async read(el: HTMLElement | SVGSVGElement, around: Around, isRoot = false): Promise<void> {
    const look = getComputedStyle(el)
    if (look.display === 'none' || look.opacity === '0') return
    const alpha = around.alpha * Number.parseFloat(look.opacity)
    const turn = around.turn + turnOf(look)
    const box = this.place(el, look, turn)
    const clip = { ...around.clip }
    if (look.filter !== 'none' || look.backdropFilter !== 'none' || look.mixBlendMode !== 'normal')
      this.notes.add('Blur, filters and blend modes are missing.')
    const name = el.classList.item(0) ?? el.localName
    const form = formOf(look, box)
    if (look.visibility === 'visible') {
      if (isDrawing(el)) await this.drawing(el, name, box, clip, alpha)
      else {
        await this.ground(look, name, box, form, clip, alpha, isRoot)
        if (isPicture(el)) await this.image(el, look, name, box, form, clip, alpha)
        else if (el.localName === 'iframe') this.notes.add('Live frames are empty.')
        else if (isText(el)) this.words(el, look, name, box, clip, alpha)
      }
    }
    if (isDrawing(el) || isPicture(el) || isText(el)) return
    if (look.overflowX !== 'visible' && turn === 0) {
      const cut = cutBy(box, clip, form)
      if (!cut) return
      Object.assign(clip, cut.box, { form: cut.form })
    }
    const laid = look.display.includes('flex') || look.display.includes('grid')
    const kids = [...el.children].filter((k): k is HTMLElement | SVGSVGElement => k.localName !== 'style')
    const all = kids.map((child) => ({ child, level: levelOf(getComputedStyle(child), laid) }))
    for (const { child } of all.sort((a, b) => a.level - b.level)) await this.read(child, { alpha, turn, clip })
  }

  private async ground(
    look: CSSStyleDeclaration,
    name: string,
    full: Box,
    form: Form,
    clip: Clip,
    alpha: number,
    isRoot: boolean,
  ) {
    // A gradient that only shows through the letters has no place of its own.
    if (look.backgroundClip === 'text') return
    const cut = cutBy(full, clip, form)
    if (!cut) return
    const { box, form: shape } = cut
    const color = inkOf(look.backgroundColor, alpha)
    const fills: Paint[] = color.alpha > 0 ? [{ kind: 'solid', ink: color }] : []
    const layers = look.backgroundImage === 'none' ? [] : split(look.backgroundImage, ',').reverse()
    const sides = ['Top', 'Right', 'Bottom', 'Left'] as const
    const edges = sides.map((side) => ({
      width: look[`border${side}Style`] === 'none' ? 0 : px(look[`border${side}Width`]),
      style: look[`border${side}Style`],
      ink: inkOf(look[`border${side}Color`], alpha),
    }))
    const [top] = edges
    const isEven = edges.every(
      (e) => e.width === top?.width && e.ink.hex === top.ink.hex && e.ink.alpha === top.ink.alpha,
    )
    const edge =
      top && isEven && top.width > 0 && top.ink.alpha > 0 && cut.whole
        ? {
            ink: top.ink,
            width: top.width,
            dash:
              top.style === 'dashed'
                ? ('dash' as const)
                : top.style === 'dotted'
                  ? ('sysDot' as const)
                  : ('solid' as const),
          }
        : undefined
    const { below: shadow, rings } = this.shadowsOf(look.boxShadow, alpha)
    for (const layer of layers) {
      if (layer.startsWith('url(')) continue
      const paint = gradientOf(layer, alpha)
      if (paint) fills.push(paint)
      else this.notes.add('Some gradients are missing.')
    }
    if (isRoot && fills.length > 0 && !edge && shape.corners.every((c) => c === 0)) this.back = fills.shift()
    const last = fills.length - 1
    fills.forEach((fill, i) => {
      this.shapes.push({ kind: 'box', name, box, form: shape, fill, shadow: i === 0 ? shadow : undefined })
      if (i === last && edge) this.outline(name, box, shape, edge)
    })
    if (fills.length === 0 && edge) this.outline(name, box, shape, edge)
    if (!edge) this.lines(name, box, edges)
    for (const { ink, width, inset } of cut.whole ? rings : []) {
      const out = inset ? 0 : width
      const around = { ...box, x: box.x - out, y: box.y - out, w: box.w + 2 * out, h: box.h + 2 * out }
      const round = {
        oval: shape.oval,
        corners: cornersOf((i) => {
          const c = shape.corners[i] ?? 0
          return c > 0 ? c + out : 0
        }),
      }
      this.outline(name, around, round, { ink, width, dash: 'solid' })
    }
    for (const layer of layers) {
      const src = /^url\(["']?(.*?)["']?\)$/.exec(layer)?.[1]
      if (!src) continue
      const known = await this.pictures.take(src)
      if (!known) {
        this.notes.add(BLOCKED)
        continue
      }
      const fit = look.backgroundSize.split(',')[0] === 'contain' ? 'contain' : 'cover'
      this.picture(name, full, form, clip, alpha, known, fit, look.backgroundPosition.split(',')[0] ?? '')
    }
  }

  /** CSS draws a border inside of the box, and PowerPoint on its rim. */
  private outline(name: string, box: Box, form: Form, edge: Edge) {
    const half = edge.width / 2
    const inner = { ...box, x: box.x + half, y: box.y + half, w: box.w - edge.width, h: box.h - edge.width }
    this.shapes.push({
      kind: 'box',
      name: `${name} border`,
      box: inner,
      form: { oval: form.oval, corners: cornersOf((i) => Math.max(0, (form.corners[i] ?? 0) - half)) },
      edge,
    })
  }

  private lines(name: string, { x, y, w, h, turn }: Box, edges: { width: number; ink: Ink }[]) {
    if (turn !== 0) return
    const [t = 0, r = 0, b = 0, l = 0] = edges.map((e) => e.width)
    const places = [
      { x, y, w, h: t },
      { x: x + w - r, y, w: r, h },
      { x, y: y + h - b, w, h: b },
      { x, y, w: l, h },
    ]
    places.forEach((place, i) => {
      const ink = edges[i]?.ink
      if (place.w <= 0 || place.h <= 0 || !ink || ink.alpha === 0) return
      const fill: Paint = { kind: 'solid', ink }
      this.shapes.push({ kind: 'box', name: `${name} line`, box: { ...place, turn: 0 }, form: PLAIN, fill })
    })
  }

  /** The shadow below a box, and the rings around it or inside of it, which are shadows without any blur. */
  private shadowsOf(value: string, alpha: number) {
    const rings: { ink: Ink; width: number; inset: boolean }[] = []
    let below: Shadow | undefined
    for (const one of value === 'none' ? [] : split(value, ',')) {
      const inset = one.endsWith(' inset')
      // The browser writes the colour first, and then the lengths.
      const [color = '', ...lengths] = split(one, ' ')
      const [x = 0, y = 0, blur = 0, spread = 0] = lengths.map(px)
      const ink = inkOf(color, alpha)
      if (ink.alpha === 0) continue
      if (x === 0 && y === 0 && blur === 0 && spread > 0) rings.push({ ink, width: spread, inset })
      else if (inset) this.notes.add('Shadows inside of a layer are missing.')
      else below ??= { ink, x, y, blur }
    }
    return { below, rings }
  }

  private async image(
    el: HTMLImageElement,
    look: CSSStyleDeclaration,
    name: string,
    box: Box,
    form: Form,
    clip: Clip,
    alpha: number,
  ) {
    const src = el.getAttribute('src') ?? ''
    if (src === '') return
    const known = await this.pictures.take(src)
    if (known) this.picture(name, box, form, clip, alpha, known, look.objectFit, look.objectPosition)
    else this.notes.add(BLOCKED)
  }

  /** Puts a picture into its box, as `fit` and `position` say, and cuts off what the design does not show. */
  private picture(
    name: string,
    box: Box,
    form: Form,
    clip: Clip,
    alpha: number,
    known: Known,
    fit: string,
    position: string,
  ) {
    const [fx, fy] = position.split(' ').map(shareOf)
    const whole = { ...box }
    if (fit !== 'fill' && known.w > 0 && known.h > 0) {
      const ks = [box.w / known.w, box.h / known.h]
      const k = fit === 'cover' ? Math.max(...ks) : fit === 'none' ? 1 : Math.min(...ks)
      whole.w = known.w * k
      whole.h = known.h * k
      whole.x = box.x + (box.w - whole.w) * (fx ?? 0.5)
      whole.y = box.y + (box.h - whole.h) * (fy ?? 0.5)
    }
    const inside = cutBy(whole, { ...box, form }, PLAIN)
    const cut = inside && cutBy(inside.box, clip, inside.form)
    if (!cut) return
    const crop = cropOf(whole, cut.box)
    this.shapes.push({ kind: 'picture', name, box: cut.box, form: cut.form, alpha, picture: known.at, crop })
  }

  private async drawing(el: SVGSVGElement, name: string, box: Box, clip: Clip, alpha: number) {
    const cut = cutBy(box, clip, PLAIN)
    if (!cut || box.w === 0 || box.h === 0) return
    const known = await this.pictures.draw(standing(el), box.w, box.h)
    if (!known) return void this.notes.add('A drawing could not be made into a picture.')
    this.shapes.push({
      kind: 'picture',
      name,
      box: cut.box,
      form: cut.form,
      alpha,
      picture: known.at,
      crop: cropOf(box, cut.box),
    })
  }

  private words(
    el: HTMLElement | SVGSVGElement,
    look: CSSStyleDeclaration,
    name: string,
    box: Box,
    clip: Clip,
    alpha: number,
  ) {
    const range = el.ownerDocument.createRange()
    range.selectNodeContents(el)
    const room = range.getBoundingClientRect()
    const at = { ...box }
    const [left, right] = [
      px(look.paddingLeft) + px(look.borderLeftWidth),
      px(look.paddingRight) + px(look.borderRightWidth),
    ]
    at.x += left
    at.w = Math.max(1, at.w - left - right)
    if (box.turn === 0) {
      at.y = room.y - this.root.y
      at.h = room.height
      if (!cutBy({ ...at, x: room.x - this.root.x, w: room.width }, clip, PLAIN)) return
    } else {
      const top = px(look.paddingTop) + px(look.borderTopWidth)
      at.y += top
      at.h = Math.max(1, at.h - top - px(look.paddingBottom) - px(look.borderBottomWidth))
    }
    const paragraphs = paragraphsOf(el, look, alpha)
    let lines = 0
    let low = Number.NEGATIVE_INFINITY
    for (const r of range.getClientRects()) {
      const middle = r.y + r.height / 2
      if (r.width > 0 && middle > low) {
        lines++
        low = r.bottom
      }
    }
    const wraps = lines > paragraphs.length
    // Letters are not as wide everywhere to the last bit, and a word must not go to the next line for that.
    if (wraps) {
      const more = at.w * 0.015
      const { align } = paragraphs[0] ?? {}
      if (align === 'ctr' || align === 'r') at.x -= align === 'r' ? more : more / 2
      at.w += more
    }
    this.shapes.push({ kind: 'text', name, box: at, wraps, paragraphs })
  }
}

const cornersOf = (each: (i: number) => number): Corners => [each(0), each(1), each(2), each(3)]

const formOf = (look: CSSStyleDeclaration, { w, h }: Box): Form => {
  const said = [
    look.borderTopLeftRadius,
    look.borderTopRightRadius,
    look.borderBottomRightRadius,
    look.borderBottomLeftRadius,
  ].map((one) => (one.includes('%') ? (Number.parseFloat(one) / 100) * Math.min(w, h) : px(one)))
  const [tl = 0, tr = 0, br = 0, bl = 0] = said
  // Corners that would overlap get smaller together.
  const k = Math.min(1, w / (tl + tr || 1), w / (bl + br || 1), h / (tl + bl || 1), h / (tr + br || 1))
  const half = Math.min(w, h) / 2 - 0.01
  const isRound = half > 0 && said.every((c) => c * k >= half)
  const oval = isRound && (Math.abs(w - h) < 1 || look.borderTopLeftRadius.includes('%'))
  return { corners: cornersOf((i) => (said[i] ?? 0) * k), oval }
}

/** What is left of a box inside of a clip, and which corners are still round. Something turned stays whole. */
const cutBy = (box: Box, clip: Clip, own: Form) => {
  if (box.turn !== 0) return { box, whole: true, form: own }
  const [x, y] = [Math.max(box.x, clip.x), Math.max(box.y, clip.y)]
  const [w, h] = [Math.min(box.x + box.w, clip.x + clip.w) - x, Math.min(box.y + box.h, clip.y + clip.h) - y]
  if (w <= 0 || h <= 0) return undefined
  const cut = { x, y, w, h, turn: 0 }
  const keeps = (from: Box, i: number) => {
    const isRight = i === 1 || i === 2
    const isLow = i > 1
    const [dx, dy] = [isRight ? from.x + from.w - x - w : x - from.x, isLow ? from.y + from.h - y - h : y - from.y]
    return Math.abs(dx) < 1 && Math.abs(dy) < 1
  }
  const kept = (from: Box, form: Form, i: number) => (keeps(from, i) ? (form.corners[i] ?? 0) : 0)
  const all = (from: Box) => [0, 1, 2, 3].every((i) => keeps(from, i))
  const oval = (own.oval && all(box)) || (clip.form.oval && all(clip))
  const corners = cornersOf((i) => Math.max(kept(box, own, i), kept(clip, clip.form, i)))
  return { box: cut, whole: box.w - w < 0.5 && box.h - h < 0.5, form: { corners, oval } }
}

const cropOf = (whole: Box, shown: Box): Crop =>
  whole.turn !== 0
    ? NONE
    : {
        l: (shown.x - whole.x) / whole.w,
        t: (shown.y - whole.y) / whole.h,
        r: (whole.x + whole.w - shown.x - shown.w) / whole.w,
        b: (whole.y + whole.h - shown.y - shown.h) / whole.h,
      }

const alignOf = (look: CSSStyleDeclaration): Paragraph['align'] => {
  const flex = look.display.includes('flex') ? look.justifyContent : ''
  if (flex.includes('center')) return 'ctr'
  if (flex.includes('end')) return 'r'
  const isBack = look.direction === 'rtl'
  if (look.textAlign === 'center') return 'ctr'
  if (look.textAlign === 'justify') return 'just'
  if (look.textAlign === 'right' || look.textAlign === (isBack ? 'start' : 'end')) return 'r'
  return 'l'
}

/** The words of a text with their looks, with a paragraph for each line that somebody began. */
const paragraphsOf = (el: Element, look: CSSStyleDeclaration, alpha: number): Paragraph[] => {
  const size = px(look.fontSize)
  const fresh = (): Paragraph => ({ align: alignOf(look), size, line: px(look.lineHeight) || size * 1.2, runs: [] })
  let now = fresh()
  const out = [now]
  const next = () => {
    now = fresh()
    out.push(now)
  }
  const add = (text: string, from: Element) => {
    const own = getComputedStyle(from)
    const isKept = own.whiteSpace.startsWith('pre') || own.whiteSpace === 'break-spaces'
    const parts = isKept ? text.split('\n') : [text.replaceAll(/[\t\n\r ]+/g, ' ')]
    parts.forEach((part, i) => {
      if (i > 0) next()
      const before = now.runs.at(-1)?.text
      const words = !isKept && (before === undefined || before.endsWith(' ')) ? part.replace(/^ /, '') : part
      if (words !== '') now.runs.push(runOf(cased(words, own.textTransform), from, el, own, alpha))
    })
  }
  const walk = (node: Element) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) add(child.textContent ?? '', node)
      else if (isElement(child)) {
        if (child.localName === 'br') next()
        else walk(child)
      }
    }
  }
  walk(el)
  for (const p of out) {
    const last = p.runs.at(-1)
    if (last && !look.whiteSpace.startsWith('pre')) last.text = last.text.trimEnd()
  }
  // A line break at the end begins no line in a browser.
  if (out.length > 1 && now.runs.length === 0) out.pop()
  return out
}

const runOf = (text: string, from: Element, root: Element, look: CSSStyleDeclaration, alpha: number): Run => {
  const shine =
    look.backgroundClip === 'text' ? gradientOf(split(look.backgroundImage, ',')[0] ?? '', alpha) : undefined
  const mark = from === root ? undefined : inkOf(look.backgroundColor, alpha)
  // The lines of links and marked words are said by an element around the letters.
  const lines: string[] = []
  let link = ''
  for (let one: Element | null = from; one; one = one === root ? null : one.parentElement) {
    lines.push(getComputedStyle(one).textDecorationLine)
    const href = one.getAttribute('href') ?? ''
    if (link === '' && /^(https:|mailto:)/.test(href)) link = href
  }
  return {
    text,
    ink:
      shine && 'stops' in shine && shine.stops[0]
        ? shine.stops[0].ink
        : inkOf(look.webkitTextFillColor || look.color, alpha),
    mark: mark && mark.alpha > 0 ? mark : undefined,
    font: split(look.fontFamily, ',')[0]?.replaceAll(/['"]/g, '') ?? 'Inter',
    size: px(look.fontSize),
    bold: Number(look.fontWeight) >= 600,
    italic: look.fontStyle !== 'normal',
    underline: lines.some((l) => l.includes('underline')),
    strike: lines.some((l) => l.includes('line-through')),
    rise: look.verticalAlign === 'super' ? 0.3 : look.verticalAlign === 'sub' ? -0.25 : 0,
    spacing: px(look.letterSpacing),
    link,
  }
}

type Known = { at: number; w: number; h: number }

const kindOf = (b: Uint8Array): Picture['kind'] | undefined =>
  b[0] === 0x89 && b[1] === 0x50
    ? 'png'
    : b[0] === 0xff && b[1] === 0xd8
      ? 'jpeg'
      : b[0] === 0x47 && b[1] === 0x49
        ? 'gif'
        : undefined

/** The page may not ask for a picture that stands in the design itself, but it can read it. */
const fileOf = async (src: string) => {
  const [, type = '', isCoded, data = ''] = /^data:([^;,]*)[^,]*?(;base64)?,(.*)$/s.exec(src) ?? []
  if (type !== '')
    return new Blob([isCoded ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : decodeURIComponent(data)], {
      type,
    })
  const answer = await fetch(src)
  return answer.ok ? answer.blob() : undefined
}

/** The pictures of all slides, each of them once. */
class PictureShelf {
  readonly all: Picture[] = []
  private readonly known = new Map<string, Promise<Known | undefined>>()

  take(src: string) {
    return this.once(src, async () => {
      const file = await fileOf(src)
      if (!file) return undefined
      const bytes = new Uint8Array(await file.arrayBuffer())
      const image = await load(URL.createObjectURL(file))
      const kind = kindOf(bytes)
      const size = { w: image.naturalWidth, h: image.naturalHeight }
      // PowerPoint does not open every kind that a browser does.
      return this.keep(kind ? { kind, bytes } : await pngOf(image, size.w, size.h), size.w, size.h)
    })
  }

  draw(svg: string, w: number, h: number) {
    return this.once(svg, async () => {
      const image = await load(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })))
      return this.keep(await pngOf(image, Math.ceil(w * SHARP), Math.ceil(h * SHARP)), w, h)
    })
  }

  private once(key: string, make: () => Promise<Known | undefined>) {
    const had = this.known.get(key)
    if (had) return had
    const made = make().catch(() => undefined)
    this.known.set(key, made)
    return made
  }

  private keep(picture: Picture, w: number, h: number): Known {
    return { at: this.all.push(picture) - 1, w, h }
  }
}

const load = async (src: string) => {
  const image = new Image()
  image.src = src
  try {
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(src)
  }
}

const pngOf = async (image: HTMLImageElement, w: number, h: number): Promise<Picture> => {
  const sheet = document.createElement('canvas')
  sheet.width = Math.max(1, w)
  sheet.height = Math.max(1, h)
  sheet.getContext('2d')?.drawImage(image, 0, 0, sheet.width, sheet.height)
  const file = await new Promise<Blob | null>((done) => sheet.toBlob(done, 'image/png'))
  if (!file) throw new Error('The picture is too large.')
  return { kind: 'png', bytes: new Uint8Array(await file.arrayBuffer()) }
}

/** Lays out one screen where nobody sees it, with the fonts and pictures that it needs, and reads it. */
const slideOf = async (s: Studio, screen: Screen, pictures: PictureShelf, notes: Set<string>): Promise<Slide> => {
  const frame = document.createElement('iframe')
  // It has no scripts.
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = `position:fixed;left:-99999px;top:0;border:0;width:${Math.ceil(screen.w)}px;height:${Math.ceil(screen.h) || 900}px`
  const theme = s.dark.now ? 'dark' : ''
  const loaded = new Promise((done) => frame.addEventListener('load', done, { once: true }))
  frame.srcdoc = placed(s.engine('html', { ids: [screen.id], title: screen.title, theme, use: 'picture' }))
  document.body.append(frame)
  try {
    await loaded
    const page = frame.contentDocument
    const root = page?.querySelector<HTMLElement>('.dy > *')
    if (!page || !root) throw new Error(`${screen.title} could not be read.`)
    await page.fonts.ready
    const { x, y, width: w, height: h } = root.getBoundingClientRect()
    const reader = new Reader(new DOMRect(x, y, w, h), pictures, notes)
    await reader.read(root, { alpha: 1, turn: 0, clip: { x: 0, y: 0, w, h, turn: 0, form: PLAIN } }, true)
    return { name: screen.title, w: Math.round(w), h: Math.round(h), back: reader.back, shapes: reader.shapes }
  } finally {
    frame.remove()
  }
}

/** Saves screens as the slides of one PowerPoint file, and gives what it shows in another way. */
export const saveSlides = async (s: Studio, screens: Screen[], name: string, tellStep: (i: number) => void) => {
  const pictures = new PictureShelf()
  const notes = new Set<string>()
  const slides: Slide[] = []
  for (const [i, screen] of screens.entries()) {
    tellStep(i)
    slides.push(await slideOf(s, screen, pictures, notes))
  }
  const type = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  download(`${name}.pptx`, new Blob([zip(pptx(slides, pictures.all))], { type }))
  track('export', { format: 'pptx', frames: screens.length })
  return [...notes]
}
