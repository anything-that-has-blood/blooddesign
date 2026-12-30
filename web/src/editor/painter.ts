import { at } from '../route'
import { loadCode } from './load'
import { cased, levelOf } from './reading'
import { begin, finish } from './trace'

/**
 * The hands of the painter. `painter/` decides, in Blood, what is drawn and where; this part reads from the browser where things
 * are and how they look, and does what the painter asks of the graphics card.
 */
type Wasm = {
  memory: WebAssembly.Memory
  blood_alloc: (size: number, align: number) => number
  blood_free: (at: number, size: number) => void
  __wasm_call_ctors: () => void
  pt_new: () => bigint
  pt_styles: (scene: bigint, text: number, size: number) => void
  pt_screen: (scene: bigint, at: number, numbers: number, count: number) => void
  pt_keep: (scene: bigint, count: number) => void
  pt_forget: (scene: bigint) => void
  pt_picture: (scene: bigint, what: number, w: number, h: number) => void
  pt_build: (scene: bigint) => void
  pt_move: (scene: bigint, screen: number, item: number, x: number, y: number) => number
  pt_changed: (scene: bigint) => number
  pt_sharpen: (scene: bigint, scale: number, left: number, top: number, right: number, bottom: number) => number
  pt_frame: (scene: bigint, left: number, top: number, right: number, bottom: number) => void
  pt_at: (scene: bigint, x: number, y: number) => void
  pt_count: (scene: bigint, list: number) => number
  pt_out: (scene: bigint, list: number, out: number, count: number) => void
  pt_text: (scene: bigint, which: number, out: number, size: number) => number
}
const isWasm = (it: WebAssembly.Exports): it is WebAssembly.Exports & Wasm =>
  it.memory instanceof WebAssembly.Memory && 'pt_new' in it && 'blood_alloc' in it

/** The lists of `pt_count` and `pt_out`. */
const QUADS = 0
const JOBS = 1
const CALLS = 2
const HITS = 3
const CHANGED = 6
const STOPS = 7
const STEPS = 8
const PAGE = 2048
const ROW = 40
/** How many numbers a call of a frame and a step of a filter have, see `scene.blood` and `effects.blood`. */
const CALL = 8
const STEP = 24
/** The kinds of a call. */
const BEGIN = 1
const END = 2
/** How many numbers say what to paint for a stamp. */
const JOB = 10

/** The fields of a look, in the order in which `painter/style.blood` reads them. */
const LOOK = [
  'background-color',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-shadow',
  'opacity',
  'overflow-x',
  'transform',
  'rotate',
  'filter',
  'object-fit',
  'color',
  'background-image',
  'mix-blend-mode',
  'clip-path',
  'text-decoration-line',
  'border-top-style',
  'outline-style',
  'outline-width',
  'outline-color',
  'outline-offset',
  'font-feature-settings',
  'object-position',
  'text-shadow',
  'background-size',
  'background-position',
  'background-repeat',
  'background-clip',
  'backdrop-filter',
]
/** `even` is for digits that are all as wide. A canvas cannot do that, so they are placed one by one. */
type Letters = { font: string; space: string; even: boolean; rise: number }

/** What was read of an element. It holds until the element, or one that holds it, changes. Asking the browser for it takes most of
 *  the time, and asking where things are takes little. */
type Kept = {
  style: number
  hidden: boolean
  laid: boolean
  level: number
  turned: boolean
  cased: string
  ends?: Ends
  inline: boolean
}
/** Texts that end in "…": where their line is full, or in this line at the latest. */
type Ends = { line: number }
/** An element whose texts end in "…". `lines` are those that it has, from above. */
type Cut = {
  limit: number
  dots: number
  /** It holds for blocks in the element too. */
  deep: boolean
  lines: { y: number; high: number; full: boolean; done: boolean; end: number }[]
  tails: [number, number, number, number][]
}

type Reading = {
  numbers: number[]
  items: Element[]
  /** Looks that the painter does not know yet. */
  fresh: string[]
  toDesign: (r: DOMRect) => [number, number, number, number]
  /** Without it, all of the page is read anew. */
  changed: Set<Element> | undefined
  cut: Cut | undefined
}

type Arrived = { what: number; src: string; less: number; bits?: ImageBitmap }
/** A picture: where it lies in the design, its own size, and which copy is asked for and which the card has. `less` says how
 *  often the sides were halved. */
type Known = {
  what: number
  src: string
  box: [number, number, number, number]
  own: [number, number]
  asked?: { src: string; less: number }
  has?: { src: string; less: number; bytes: number }
  texture?: WebGLTexture
}
type View = { x: number; y: number; z: number }
/** A sheet beside the canvas. */
type Beside = { texture: WebGLTexture; frame: WebGLFramebuffer; w: number; h: number }
/** Pixels of the card: left, below, how wide and how high. */
type Region = [number, number, number, number]

/** Browsers of phones end a page that takes too much memory. There, only pictures near the view are kept, as large as they show. */
export const SMALL = matchMedia('(pointer: coarse)').matches
const MOST_BYTES = 64_000_000
/** How many pictures are decoded or wait for the card at one time. */
const MOST_FLYING = SMALL ? 6 : Number.POSITIVE_INFINITY

/** Whether the processor draws in place of a graphics card. Chrome can say that this is fast, so the name decides. */
const inSoftware = (gl: WebGL2RenderingContext) => {
  const names = gl.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(
    String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
  )
}

export class Painter {
  private readonly scene: bigint
  private readonly looks = new Map<string, number>()
  private readonly letters: Letters[] = []
  private readonly words: string[] = []
  private readonly wordAt = new Map<string, number>()
  private readonly drawings: { svg: string; image?: HTMLImageElement }[] = []
  private readonly drawingAt = new Map<string, number>()
  private readonly pictures = new Map<HTMLImageElement, Known>()
  private readonly textures: (WebGLTexture | undefined)[] = []
  /** The elements of each screen, by the number of the item. */
  private items: Element[][] = []
  private roots: Element[] = []
  private kept = new WeakMap<Element, Kept>()
  private readonly buffer: WebGLBuffer
  private readonly view: WebGLUniformLocation | null
  private readonly size: WebGLUniformLocation | null
  private readonly base: WebGLTexture
  private readonly sharp: WebGLTexture
  private readonly empty: WebGLTexture
  private readonly stops: WebGLTexture
  private readonly main: WebGLProgram
  private readonly room = [0, 0]
  private readonly pens = document.createElement('canvas')

  /** `gone` hears when the browser takes the graphics card away. */
  static async open(redraw: () => void, gone: () => void): Promise<Painter> {
    const sheet = document.createElement('canvas')
    const gl = sheet.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      // Without a graphics card, the browser itself is faster.
      failIfMajorPerformanceCaveat: true,
    })
    if (!gl || inSoftware(gl)) throw new Error('This browser has no fast WebGL 2.')
    const { exports } = await WebAssembly.instantiate(
      await loadCode(at('/painter.wasm'), 'The WebGL painter did not load'),
    )
    if (!isWasm(exports)) throw new Error('The painter does not fit this page.')
    return new Painter(exports, sheet, gl, redraw, gone)
  }

  private constructor(
    private readonly wasm: Wasm,
    readonly sheet: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    private readonly redraw: () => void,
    private readonly gone: () => void,
  ) {
    wasm.__wasm_call_ctors()
    this.scene = wasm.pt_new()
    this.sheet.className = 'paint'
    for (const eye of this.eyes) eye.onmessage = this.came
    this.sheet.addEventListener('webglcontextlost', gone)
    begin()
    const program = this.program(0, 1)
    this.main = program
    gl.useProgram(program)
    this.view = gl.getUniformLocation(program, 'view')
    this.size = gl.getUniformLocation(program, 'size')
    for (const [i, name] of ['photo', 'base', 'sharp', 'stops', 'under'].entries())
      gl.uniform1i(gl.getUniformLocation(program, name), i)
    this.buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    for (let i = 0; i < ROW / 4; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribDivisor(i, 1)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    // The worker has put the colours right.
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
    this.base = gl.createTexture()
    this.sharp = gl.createTexture()
    this.pens.width = this.pens.height = PAGE
    this.stops = gl.createTexture()
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, this.stops)
    // Numbers as they are: they are never mixed.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.activeTexture(gl.TEXTURE0)
    // What stands for a picture until it comes: nothing to see.
    this.empty = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.empty)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  }

  private program(vertex: number, fragment: number): WebGLProgram {
    const { gl } = this
    const program = gl.createProgram()
    for (const [kind, which] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(kind)
      if (!shader) throw new Error('The graphics card gives nothing.')
      gl.shaderSource(shader, this.text(which))
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    return program
  }

  end() {
    cancelAnimationFrame(this.asked)
    for (const eye of this.eyes) eye.terminate()
    this.sheet.removeEventListener('webglcontextlost', this.gone)
    finish()
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.sheet.remove()
  }

  // ── To and from Blood ──

  private text(which: number): string {
    const long = this.wasm.pt_text(this.scene, which, this.wasm.blood_alloc(1, 16), 1)
    const out = this.wasm.blood_alloc(long || 1, 16) >>> 0
    this.wasm.pt_text(this.scene, which, out, long)
    const text = new TextDecoder().decode(new Uint8Array(this.wasm.memory.buffer, out, long).slice())
    this.wasm.blood_free(out, long || 1)
    return text
  }

  /** What the painter cannot draw yet in this design. */
  missing = ''

  /** If all pictures and drawings are on the card. */
  get settled() {
    if (this.wants.length + this.flying + this.arrived.length > 0) return false
    if (this.drawings.some(({ image }) => image && !image.complete)) return false
    return [...this.pictures].every(([el, known]) => el.complete && (!el.naturalWidth || known.has?.src === known.src))
  }

  private list(which: number): Float32Array {
    const count = this.wasm.pt_count(this.scene, which) >>> 0
    if (count === 0) return new Float32Array()
    const out = this.wasm.blood_alloc(count * 4, 16) >>> 0
    this.wasm.pt_out(this.scene, which, out, count)
    const list = new Float32Array(this.wasm.memory.buffer, out, count).slice()
    this.wasm.blood_free(out, count * 4)
    return list
  }

  private readonly widths = new Map<string, number>()

  /** If the words of the page look different with these typefaces. The page itself loads some that are not for the design. */
  uses(faces: readonly FontFace[]) {
    const names = faces.map((face) => face.family.replace(/["']/g, '').toLowerCase())
    const pen = this.pens.getContext('2d')
    if (!pen || !this.letters.some(({ font }) => names.some((name) => font.toLowerCase().includes(name)))) return false
    let last = ''
    for (const [key, width] of this.widths) {
      const [style, what] = key.split(' ')
      const letters = this.letters[Number(style)]
      if (!letters) continue
      if (style !== last) {
        pen.font = letters.font
        pen.letterSpacing = letters.space === 'normal' ? '0px' : letters.space
        last = style ?? ''
      }
      if (Math.abs(pen.measureText(this.words[Number(what)] ?? '').width - width) > 0.01) return true
    }
    return false
  }

  /** A typeface has come, so the words look different now. */
  forget() {
    this.wasm.pt_forget(this.scene)
    this.painted[0] = []
    this.painted[1] = []
    this.rises.clear()
    this.widths.clear()
    this.coloured = 0
    this.looks.clear()
    this.kept = new WeakMap()
    this.letters.length = 0
  }

  /** Another page of the design: what the last one had on the card goes. */
  private leave() {
    this.forget()
    this.room[0] = this.room[1] = 0
  }

  // ── Reading the page ──

  /** Reads all of the world, or only the screens that hold one of these elements. */
  read(
    world: HTMLElement,
    changed: Iterable<Element> | undefined,
    toDesign: (r: DOMRect) => [number, number, number, number],
  ) {
    const roots = [...world.children]
    if (SMALL && this.roots.length > 0 && !roots.some((el) => this.roots.includes(el))) this.leave()
    const same = roots.length === this.roots.length && roots.every((el, i) => el === this.roots[i])
    const which = same && changed ? new Set<Element>() : undefined
    for (const el of which && changed ? changed : []) {
      let up = el
      while (up.parentElement && up.parentElement !== world) up = up.parentElement
      which?.add(up)
    }
    const fresh: string[] = []
    roots.forEach((root, i) => {
      if (which && !which.has(root)) return
      const numbers: number[] = []
      const items: Element[] = []
      const reading = {
        numbers,
        items,
        fresh,
        toDesign,
        changed: changed ? new Set(changed) : undefined,
        cut: undefined,
      }
      const anew = !reading.changed || reading.changed.has(root)
      this.readInto(root, -1, anew, this.look(root, anew, false, fresh), reading)
      this.items[i] = items
      const at = this.wasm.blood_alloc(numbers.length * 4 || 1, 16) >>> 0
      new Float32Array(this.wasm.memory.buffer, at, numbers.length).set(numbers)
      if (fresh.length > 0) this.give(fresh.splice(0))
      this.wasm.pt_screen(this.scene, i, at, numbers.length)
      this.wasm.blood_free(at, numbers.length * 4 || 1)
    })
    this.roots = roots
    this.items.length = roots.length
    this.wasm.pt_keep(this.scene, roots.length)
    this.loadPictures(world)
    this.build()
  }

  private give(looks: string[]) {
    const text = new TextEncoder().encode(looks.join('\n'))
    const at = this.wasm.blood_alloc(text.length || 1, 16) >>> 0
    new Uint8Array(this.wasm.memory.buffer).set(text, at)
    this.wasm.pt_styles(this.scene, at, text.length)
    this.wasm.blood_free(at, text.length || 1)
    this.missing = this.text(4)
    this.steps = undefined
  }

  /** The look of an element: what was read before, or, when it may be another one now, what the browser says. */
  private look(el: Element, anew: boolean, laid: boolean, fresh: string[]): Kept {
    const had = anew ? undefined : this.kept.get(el)
    if (had) return had
    const look = getComputedStyle(el)
    const kept: Kept = {
      style: 0,
      hidden: look.display === 'none' || el instanceof HTMLStyleElement,
      laid: look.display.includes('flex') || look.display.includes('grid'),
      level: levelOf(look, laid),
      turned: !/^(none|matrix\(1, 0, 0, 1, .*)$/.test(look.transform) || look.rotate !== 'none',
      cased: look.textTransform,
      ends: endsOf(el, look),
      inline: look.display === 'inline',
    }
    this.kept.set(el, kept)
    if (kept.hidden) return kept
    const font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`
    const even = look.fontVariantNumeric.includes('tabular') || look.fontFeatureSettings.includes('tnum')
    const letters = { font, space: look.letterSpacing, even, rise: this.rise(font) }
    const line = LOOK.map((name) =>
      // Where a move puts it is in its place already.
      name === 'transform'
        ? look.transform
            .replace(/^(matrix\([^,]+,[^,]+,[^,]+,[^,]+),.*/, '$1, 0, 0)')
            .replace('matrix(1, 0, 0, 1, 0, 0)', 'none')
        : name === 'clip-path'
          ? clipOf(el, look)
          : look.getPropertyValue(name) ||
            // Safari had it under this name for long.
            (name === 'backdrop-filter' ? look.getPropertyValue('-webkit-backdrop-filter') || 'none' : ''),
    ).join('\t')
    const lacks = lacksOf(el, look)
    const key = `${line}\n${font}\n${letters.space}\n${even}\n${lacks}`
    let style = this.looks.get(key)
    if (style === undefined) {
      style = this.looks.size
      this.looks.set(key, style)
      this.letters.push(letters)
      fresh.push(`${line}\t${letters.rise}\t${look.fontSize}\t${lacks}`)
    }
    kept.style = style
    return kept
  }

  /** `anew` says that the look of what is in it may be another one too. */
  private readInto(el: Element, parent: number, anew: boolean, kept: Kept, to: Reading) {
    const { style, turned } = kept
    if (kept.hidden) return
    const { numbers, items } = to
    const [x, y, w, h] = to.toDesign(el.getBoundingClientRect())
    const isSvg = el instanceof SVGSVGElement
    const look = turned || isSvg ? getComputedStyle(el) : undefined
    // What the browser measures in a small view is not exact, and a drawing of another size is painted again.
    const size = look ? [Number.parseFloat(look.width), Number.parseFloat(look.height)] : [w, h]
    const over = isSvg && look ? overOf(el, look, size) : 0
    const at = items.length
    const isImage = el instanceof HTMLImageElement
    const what = isSvg && look ? this.drawing(el, look, size, over) : isImage ? this.picture(el, [x, y, w, h]) : 0
    numbers.push(
      isSvg ? 3 : isImage ? 2 : 0,
      parent,
      style,
      what,
      x,
      y,
      (size[0] ?? 0) + 2 * over,
      (size[1] ?? 0) + 2 * over,
    )
    items.push(el)
    if (isSvg || isImage || el.classList.contains('typing')) return
    const all = [...el.childNodes].map((child) => {
      const fresh = anew || (child instanceof Element && to.changed?.has(child) === true)
      const own = child instanceof Element ? this.look(child, fresh, kept.laid, to.fresh) : undefined
      return { child, fresh, own, level: own?.level ?? 0 }
    })
    if (all.some((one) => one.level !== 0)) all.sort((a, b) => a.level - b.level)
    const around = to.cut
    const cut = kept.ends && !kept.laid ? this.cutOf(el, kept.ends, style, to) : undefined
    if (cut || (to.cut && !to.cut.deep && !kept.inline)) to.cut = cut
    for (const { child, fresh, own } of all) {
      if (child instanceof Element && own) this.readInto(child, at, fresh, own, to)
      else if (child instanceof Text) this.readWords(child, el, kept.cased, at, style, to)
    }
    to.cut = around
    if (!cut) return
    for (const line of cut.lines)
      if (line.full && !line.done && Number.isFinite(line.end))
        cut.tails.push([line.end + cut.dots / 2, line.y, cut.dots, line.high])
    for (const place of cut.tails) {
      numbers.push(1, at, style, this.word('…'), ...place)
      items.push(el)
    }
  }

  /** Which lines of an element are too long, and so end in "…". The browser says only where all of the text is. */
  private cutOf(el: Element, { line: most }: Ends, style: number, to: Reading): Cut | undefined {
    const range = document.createRange()
    const boxes: DOMRect[] = []
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      let up = text.parentElement
      while (most === 0 && up && up !== el && getComputedStyle(up).display === 'inline') up = up.parentElement
      if (most === 0 && up !== el) continue
      range.selectNodeContents(text)
      boxes.push(...range.getClientRects())
    }
    const lines: Cut['lines'] = []
    const look = getComputedStyle(el)
    const [x, , w] = to.toDesign(el.getBoundingClientRect())
    const limit = x + w / 2 - Number.parseFloat(look.borderRightWidth) - Number.parseFloat(look.paddingRight)
    for (const box of boxes) {
      if (box.width === 0) continue
      const [bx, y, bw, high] = to.toDesign(box)
      const full = bx + bw / 2 > limit + 0.5
      const line = lines.find((one) => Math.abs(one.y - y) < Math.max(one.high, high) / 2)
      if (line) line.full ||= full
      else lines.push({ y, high, full, done: false, end: Number.NaN })
    }
    lines.sort((a, b) => a.y - b.y)
    const last = most > 0 && lines.length > most ? lines[most - 1] : undefined
    if (last) last.full = true
    if (!lines.some((one) => one.full)) return
    const pen = this.pens.getContext('2d')
    const letters = this.letters[style]
    if (!pen || !letters) return
    pen.font = letters.font
    pen.letterSpacing = '0px'
    return { limit, dots: pen.measureText('…').width, deep: most > 0, lines, tails: [] }
  }

  /** How many letters of a part of a text stay on a line that ends in "…". All of them where the line does not. */
  private stay(cut: Cut, text: Text, from: number, long: number, [x, y, w]: number[], to: Reading): number {
    const line = cut.lines.find((one) => Math.abs(one.y - (y ?? 0)) < one.high / 2)
    if (!line) return long
    if (line.done) return 0
    const [left, right] = [(x ?? 0) - (w ?? 0) / 2, (x ?? 0) + (w ?? 0) / 2]
    const room = cut.limit - cut.dots + 0.01
    if (!line.full || right <= room) {
      line.end = right
      return long
    }
    const range = document.createRange()
    range.setStart(text, from)
    let stays = 0
    let end = left <= room || Number.isNaN(line.end) ? left : line.end
    for (let n = 1; n <= long; n++) {
      range.setEnd(text, from + n)
      const [bx, , bw] = to.toDesign(range.getBoundingClientRect())
      if (bx + bw / 2 > room) break
      stays = n
      end = bx + bw / 2
    }
    line.done = true
    cut.tails.push([end + cut.dots / 2, line.y, cut.dots, line.high])
    return stays
  }

  private readWords(text: Text, el: Element, how: string, parent: number, style: number, to: Reading) {
    const range = document.createRange()
    for (const found of text.data.matchAll(/\S+/g)) {
      range.setStart(text, found.index)
      range.setEnd(text, found.index + found[0].length)
      const boxes = range.getClientRects()
      // A word that the line breaks in two is written letter by letter.
      const even = this.letters[style]?.even && /\d/.test(found[0])
      const parts =
        boxes.length < 2 && !even ? [found[0]] : boxes.length < 2 ? (found[0].match(/\d|\D+/g) ?? []) : [...found[0]]
      let from = found.index
      for (const part of parts) {
        if (parts.length > 1) {
          range.setStart(text, from)
          range.setEnd(text, from + part.length)
        }
        const start = from
        from += part.length
        const box = parts.length > 1 ? range.getBoundingClientRect() : boxes[0]
        if (!box || box.width === 0) continue
        let [x, y, w, h] = to.toDesign(box)
        const stays = to.cut ? this.stay(to.cut, text, start, part.length, [x, y, w], to) : part.length
        if (stays === 0) continue
        if (stays < part.length) {
          range.setStart(text, start)
          range.setEnd(text, start + stays)
          ;[x, y, w, h] = to.toDesign(range.getBoundingClientRect())
        }
        to.numbers.push(1, parent, style, this.word(cased(part.slice(0, stays), how)), x, y, w, h)
        to.items.push(el)
      }
    }
  }

  /** The texts that a screen shows, one for each text layer, in the order in which they are painted. */
  texts(root: Element): string[] {
    const at = this.roots.indexOf(root)
    const layers = new Set<Element>()
    for (const el of this.items[at] ?? []) {
      const layer = el.closest('[data-id]')
      if (layer && [...el.childNodes].some((child) => child instanceof Text)) layers.add(layer)
    }
    return [...layers].map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()).filter((text) => text !== '')
  }

  /** Moves an element with all that is in it, as far as a drag took it since the last time, without reading it again.
   *  False if the painter has to read its screen instead. */
  move(el: Element, x: number, y: number): boolean {
    let root = el
    while (root.parentElement && !this.roots.includes(root)) root = root.parentElement
    const screen = this.roots.indexOf(root)
    const item = this.items[screen]?.indexOf(el) ?? -1
    if (item < 0 || !this.wasm.pt_move(this.scene, screen, item, x, y)) return false
    if (SMALL)
      for (const [img, known] of this.pictures) {
        if (!el.contains(img)) continue
        known.box[0] += x
        known.box[1] += y
      }
    return true
  }

  /** How far the line of the letters lies below the top of a word. Browsers take whole pixels. */
  private rise(font: string): number {
    let rise = this.rises.get(font)
    if (rise === undefined) {
      const pen = this.pens.getContext('2d')
      if (pen) pen.font = font
      rise = Math.round(pen?.measureText('x').fontBoundingBoxAscent ?? 0)
      this.rises.set(font, rise)
    }
    return rise
  }
  private readonly rises = new Map<string, number>()

  private word(text: string): number {
    let at = this.wordAt.get(text)
    if (at === undefined) {
      at = this.words.push(text) - 1
      this.wordAt.set(text, at)
    }
    return at
  }

  private drawing(el: SVGSVGElement, look: CSSStyleDeclaration, [w = 0, h = 0]: number[], over: number): number {
    const copy = el.cloneNode(true) as SVGSVGElement
    copy.setAttribute('width', String(w))
    copy.setAttribute('height', String(h))
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    copy.setAttribute(
      'style',
      `color:${look.color};fill:${look.fill};stroke:${look.stroke};stroke-width:${look.strokeWidth};overflow:visible`,
    )
    // Values of the design are only known in the page.
    const own = copy.outerHTML.replace(
      /var\((--[\w-]+)(?:,[^)]*)?\)/g,
      (_, name) => look.getPropertyValue(name) || 'none',
    )
    // A picture ends at its edge, so a line that reaches over that of the drawing needs space around it.
    const svg = over
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 2 * over}" height="${h + 2 * over}">${own.replace('<svg', `<svg x="${over}" y="${over}"`)}</svg>`
      : own
    let at = this.drawingAt.get(svg)
    if (at === undefined) {
      at = this.drawings.push({ svg }) - 1
      this.drawingAt.set(svg, at)
    }
    return at
  }

  private picture(el: HTMLImageElement, box: Known['box']): number {
    let known = this.pictures.get(el)
    if (!known) {
      known = { what: this.textures.length, src: '', box, own: [0, 0] }
      this.textures.push(undefined)
      this.pictures.set(el, known)
    }
    known.box = box
    return known.what
  }

  // ── Textures ──

  /** Looks which pictures have come, or have come in another copy. They are decoded beside the page.
   *  True when the size of one is new, so that the quads have to be made again. */
  loadPictures(world: HTMLElement): boolean {
    let sized = false
    for (const [el, known] of this.pictures) {
      if (!el.isConnected && !world.contains(el)) {
        this.drop(known)
        this.pictures.delete(el)
        continue
      }
      const src = el.currentSrc
      if (!el.complete || !el.naturalWidth || known.src === src) continue
      if (!known.src) {
        sized = true
        this.wasm.pt_picture(this.scene, known.what, el.naturalWidth, el.naturalHeight)
      }
      known.src = src
      known.own = [el.naturalWidth, el.naturalHeight]
    }
    return sized
  }

  private drop(known: Known) {
    if (known.texture) this.gl.deleteTexture(known.texture)
    known.texture = known.has = undefined
    this.textures[known.what] = undefined
  }

  /** Decides which pictures the card should have for this view, and asks for those that it lacks. */
  private choose({ x, y, z }: View, width: number, height: number) {
    this.chosen = performance.now()
    const near: { known: Known; less: number; far: number }[] = []
    for (const known of this.pictures.values()) {
      if (!known.src) continue
      if (!SMALL) {
        near.push({ known, less: 0, far: 0 })
        continue
      }
      const [cx, cy, w, h] = known.box
      const beside = Math.max(0, Math.abs(cx * z + x - width / 2) - (w * z + width) / 2) / width
      const above = Math.max(0, Math.abs(cy * z + y - height / 2) - (h * z + height) / 2) / height
      const far = Math.max(beside, above)
      if (far > 1) this.drop(known)
      if (far > 0.5) continue
      const dots = z * Math.min(2, devicePixelRatio)
      const spare = Math.min(known.own[0] / (w * dots), known.own[1] / (h * dots))
      near.push({ known, far, less: Math.max(0, Math.min(8, Math.floor(Math.log2(spare)))) || 0 })
    }
    near.sort((a, b) => a.far - b.far)
    const bytes = () => near.reduce((n, { known, less }) => n + (known.own[0] * known.own[1] * 16) / 3 / 4 ** less, 0)
    // Many pictures over each other can still be too much. Then all of them are less sharp.
    for (let i = 0; SMALL && i < 8 && bytes() > MOST_BYTES; i++) for (const one of near) one.less++
    this.wants = near.filter(({ known, less }) => {
      const has = known.asked ?? known.has
      return has?.src !== known.src || less < has.less || less > has.less + 1
    })
    this.fetchMore()
  }
  private chosen = 0
  private wants: { known: Known; less: number }[] = []
  private flying = 0

  private fetchMore() {
    while (this.flying < MOST_FLYING) {
      const one = this.wants.shift()
      if (!one) return
      const { known, less } = one
      known.asked = { src: known.src, less }
      this.flying++
      this.eyes[this.turn++ % this.eyes.length]?.postMessage({ what: known.what, src: known.src, less })
    }
  }
  private turn = 0
  private readonly eyes = Array.from(
    { length: SMALL ? 2 : Math.min(4, Math.max(1, navigator.hardwareConcurrency - 2)) },
    () => new Worker(new URL('./decode.ts', import.meta.url), { type: 'module' }),
  )
  private readonly arrived: Arrived[] = []
  private readonly came = ({ data }: MessageEvent<Arrived>) => {
    this.arrived.push(data)
    this.askForMore()
  }
  private asked = 0

  /** Gives the card what has been decoded, a few pictures in each frame, so that nothing halts. */
  private askForMore() {
    if (this.asked || this.arrived.length === 0) return
    this.asked = requestAnimationFrame(() => {
      this.asked = 0
      const from = performance.now()
      let one = this.arrived.shift()
      let dots = 0
      while (one) {
        const { what, src, less, bits } = one
        const known = [...this.pictures.values()].find((it) => it.what === what && it.src === src)
        this.flying--
        if (known) {
          // One that cannot be read counts as here, so that it is not asked for again and again.
          known.has = { src, less, bytes: bits ? (bits.width * bits.height * 16) / 3 : 0 }
          known.asked = undefined
        }
        if (known && bits) {
          dots += bits.width * bits.height
          this.take(known, bits)
        }
        bits?.close()
        if (performance.now() - from > 3 || dots > 3_000_000) break
        one = this.arrived.shift()
      }
      this.fetchMore()
      this.redraw()
      this.askForMore()
    })
  }

  private take(known: Known, bits: ImageBitmap) {
    const { gl } = this
    known.texture ??= gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, known.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bits)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    this.textures[known.what] = known.texture
  }

  build() {
    this.wasm.pt_build(this.scene)
    void this.stamp(this.base, 4, 0, 1)
  }

  /** Gives the card the quads that are new to it. */
  private upload() {
    const { gl } = this
    const from = this.wasm.pt_changed(this.scene) >>> 0
    const all = this.wasm.pt_count(this.scene, QUADS) >>> 0
    if (all !== this.sent) gl.bufferData(gl.ARRAY_BUFFER, this.list(QUADS), gl.DYNAMIC_DRAW)
    else if (this.wasm.pt_count(this.scene, CHANGED) > 0)
      gl.bufferSubData(gl.ARRAY_BUFFER, from * ROW * 4, this.list(CHANGED))
    this.sent = all
    const colours = this.wasm.pt_count(this.scene, STOPS) >>> 0
    if (colours !== this.coloured && colours > 0) {
      gl.activeTexture(gl.TEXTURE3)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 64, colours / 256, 0, gl.RGBA, gl.FLOAT, this.list(STOPS))
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    }
    this.coloured = colours
  }
  /** How many numbers of gradients the card has. */
  private coloured = 0
  /** How many numbers the card has. */
  private sent = -1

  /** Paints the stamps that the painter asks for, and gives their pages to the card. */
  private async stamp(texture: WebGLTexture, pagesOf: number, unit: number, scale: number) {
    const jobs = this.list(JOBS)
    const { gl } = this
    const pages = this.wasm.pt_count(this.scene, pagesOf) >>> 0
    gl.activeTexture(gl.TEXTURE1 + unit)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
    const levels = unit === 0 ? 4 : 1
    if (pages > (this.room[unit] ?? 0)) {
      // A texture cannot grow, so there is room for some more. What it had is painted again.
      const room = SMALL ? pages : pages + 1
      this.room[unit] = room
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, PAGE, PAGE, room, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, levels - 1)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, unit === 0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      const old = this.painted[unit] ?? []
      this.painted[unit] = []
      for (const list of old) this.paint(list, unit)
    }
    if (scale !== this.scales[unit]) this.painted[unit] = []
    this.scales[unit] = scale
    if (jobs.length > 0) this.paint(jobs, unit)
    if (unit === 0) gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  }
  private readonly painted: Float32Array[][] = [[], []]
  private readonly scales = [1, 0]

  private paint(jobs: Float32Array, unit: number) {
    const { gl } = this
    this.painted[unit]?.push(jobs)
    const pen = this.pens.getContext('2d')
    if (!pen) return
    const byPage = new Map<number, number[]>()
    for (let i = 0; i < jobs.length; i += JOB)
      byPage.set(jobs[i + 5] ?? 0, [...(byPage.get(jobs[i + 5] ?? 0) ?? []), i])
    for (const [page, all] of byPage) {
      pen.setTransform(1, 0, 0, 1, 0, 0)
      pen.clearRect(0, 0, PAGE, PAGE)
      let top = PAGE
      let low = 0
      let last = -1
      for (const i of all) {
        const [kind = 0, what = 0, style = 0, x = 0, y = 0, , scale = 1, w = 0, h = 0, blur = 0] = jobs.subarray(
          i,
          i + JOB,
        )
        const more = Math.ceil(blur * scale * 1.5)
        top = Math.min(top, Math.floor(y) - 6 - more)
        low = Math.max(low, Math.ceil(y + h * scale) + 7 + more)
        pen.setTransform(scale, 0, 0, scale, x, y)
        if (kind === 3) {
          pen.shadowColor = 'transparent'
          this.draw(pen, what, w, h, () => this.again(unit))
          last = -1
          continue
        }
        const letters = this.letters[style]
        if (style !== last && letters) {
          pen.font = letters.font
          pen.letterSpacing = letters.space === 'normal' ? '0px' : letters.space
          pen.fillStyle = '#fff'
          pen.textRendering = 'geometricPrecision'
          last = style
        }
        const word = this.words[what] ?? ''
        if (unit === 0) this.widths.set(`${style} ${what}`, pen.measureText(word).width)
        const inset = letters?.even && /^\d$/.test(word) ? (w - pen.measureText(word).width) / 2 : 0
        // Safari has no filters here, but shadows. The word itself stands beside the page.
        pen.shadowColor = blur > 0 ? '#fff' : 'transparent'
        pen.shadowBlur = blur * scale
        pen.shadowOffsetX = blur > 0 ? 2 * PAGE : 0
        pen.fillText(
          word,
          inset - (blur > 0 ? (2 * PAGE) / scale : 0),
          Math.round((letters?.rise ?? 0) * scale) / scale,
        )
      }
      top = Math.max(0, top)
      low = Math.min(PAGE, low)
      const part = pen.getImageData(0, top, PAGE, low - top)
      gl.activeTexture(gl.TEXTURE1 + unit)
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, top, page, PAGE, low - top, 1, gl.RGBA, gl.UNSIGNED_BYTE, part)
    }
  }

  private draw(pen: CanvasRenderingContext2D, what: number, w: number, h: number, later: () => void) {
    const one = this.drawings[what]
    if (!one) return
    if (one.image) {
      if (one.image.complete && one.image.naturalWidth) pen.drawImage(one.image, 0, 0, w, h)
      return
    }
    one.image = new Image()
    one.image.onload = later
    one.image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(one.svg)}`
  }

  /** Paints the pages again when drawings have come, all of them together. */
  private again(unit: number) {
    clearTimeout(this.waits)
    this.waits = window.setTimeout(() => {
      for (const one of [0, 1]) {
        const old = this.painted[one] ?? []
        this.painted[one] = []
        const all = new Float32Array(old.reduce((n, list) => n + list.length, 0))
        let at = 0
        for (const list of old) {
          all.set(list, at)
          at += list.length
        }
        if (all.length > 0) this.paint(all, one)
        this.gl.activeTexture(this.gl.TEXTURE1)
        if (one === 0) this.gl.generateMipmap(this.gl.TEXTURE_2D_ARRAY)
      }
      this.redraw()
    }, 60 + unit)
  }
  private waits = 0

  // ── Each frame ──

  /** Makes what is in view sharp. For when nothing moves. */
  sharpen(view: View, width: number, height: number) {
    this.choose(view, width, height)
    const scale = view.z * devicePixelRatio
    const { x, y, z } = view
    const part = [-width / 4, -height / 4, width * 1.25, height * 1.25]
    const [l = 0, t = 0, r = 0, b = 0] = part
    if (!this.wasm.pt_sharpen(this.scene, scale, (l - x) / z, (t - y) / z, (r - x) / z, (b - y) / z)) return
    void this.stamp(this.sharp, 5, 1, scale)
  }

  frame(view: View, width: number, height: number) {
    const from = performance.now()
    if (SMALL && from - this.chosen > 250) this.choose(view, width, height)
    const { gl, sheet } = this
    const dots = devicePixelRatio
    const w = Math.round(width * dots)
    const h = Math.round(height * dots)
    if (sheet.width !== w || sheet.height !== h) {
      sheet.width = w
      sheet.height = h
    }
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform4f(this.view, Math.round(view.x * dots), Math.round(view.y * dots), view.z * dots, 1 / (view.z * dots))
    gl.uniform2f(this.size, w, h)
    const { x, y, z } = view
    this.wasm.pt_frame(this.scene, -x / z, -y / z, (width - x) / z, (height - y) / z)
    const calls = this.list(CALLS)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    this.upload()
    gl.activeTexture(gl.TEXTURE0)
    const quads = (first: number, count: number) => {
      for (let k = 0; k < ROW / 4; k++) gl.vertexAttribPointer(k, 4, gl.FLOAT, false, ROW * 4, first * ROW * 4 + k * 16)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    }
    /** What is drawn beside the canvas now, the innermost last. */
    const open: Beside[] = []
    for (let i = 0; i < calls.length; i += CALL) {
      const [kind = 0, first = 0, count = 0, picture = 0, ...place] = calls.subarray(i, i + CALL)
      if (kind === 0) {
        if (picture > 0) gl.bindTexture(gl.TEXTURE_2D, this.textures[picture - 1] ?? this.empty)
        quads(first, count)
        continue
      }
      if (kind === BEGIN) {
        open.push(this.beside(w, h))
        continue
      }
      const scale = view.z * dots
      const [l = 0, t = 0, r = 0, b = 0] = place
      const left = Math.max(0, Math.floor((l - 2) * scale + view.x * dots))
      const right = Math.min(w, Math.ceil((r + 2) * scale + view.x * dots))
      const top = Math.max(0, Math.floor((t - 2) * scale + view.y * dots))
      const low = Math.min(h, Math.ceil((b + 2) * scale + view.y * dots))
      const region: Region = [left, h - low, Math.max(0, right - left), Math.max(0, low - top)]
      const done = kind === END ? open.pop() : this.copied(w, h, undefined)
      const below = open.at(-1)?.frame ?? null
      if (!done) continue
      const shown = this.filtered(done, this.stepsOf(kind === END ? count : -1 - count), region, scale, w, h)
      // What lies below it, for a blend mode.
      gl.bindFramebuffer(gl.FRAMEBUFFER, below)
      const under = kind === END ? this.copied(w, h, region) : undefined
      gl.useProgram(this.main)
      if (under) {
        gl.activeTexture(gl.TEXTURE4)
        gl.bindTexture(gl.TEXTURE_2D, under.texture)
        gl.activeTexture(gl.TEXTURE0)
      }
      gl.bindTexture(gl.TEXTURE_2D, shown.texture)
      quads(first, 1)
      // The card refuses to draw to what it could read at the same time.
      gl.bindTexture(gl.TEXTURE_2D, this.empty)
      if (under) {
        gl.activeTexture(gl.TEXTURE4)
        gl.bindTexture(gl.TEXTURE_2D, this.empty)
        gl.activeTexture(gl.TEXTURE0)
        this.spare.push(under)
      }
      this.spare.push(shown)
    }
  }

  // ── Beside the canvas ──

  private spare: Beside[] = []

  /** A clear sheet as large as the canvas, which is drawn on from now on. */
  private beside(w: number, h: number): Beside {
    const { gl } = this
    let one = this.spare.pop()
    while (one && (one.w !== w || one.h !== h)) {
      gl.deleteTexture(one.texture)
      gl.deleteFramebuffer(one.frame)
      one = this.spare.pop()
    }
    if (!one) {
      one = { texture: gl.createTexture(), frame: gl.createFramebuffer(), w, h }
      gl.bindTexture(gl.TEXTURE_2D, one.texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, one.texture, 0)
      gl.bindTexture(gl.TEXTURE_2D, this.empty)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return one
  }

  /** What has been drawn until now where it is drawn. */
  private copied(w: number, h: number, region: Region | undefined): Beside {
    const { gl } = this
    const from = gl.getParameter(gl.FRAMEBUFFER_BINDING)
    const one = this.beside(w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, from)
    gl.bindTexture(gl.TEXTURE_2D, one.texture)
    const [x, y, wide, high] = region ?? [0, 0, w, h]
    if (wide > 0 && high > 0) gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, x, y, wide, high)
    gl.bindTexture(gl.TEXTURE_2D, this.empty)
    return one
  }

  private steps: Map<number, Float32Array[]> | undefined
  private stepsOf(look: number): Float32Array[] {
    if (!this.steps) {
      this.steps = new Map()
      const all = this.list(STEPS)
      for (let i = 0; i < all.length; i += STEP) {
        const of = all[i] ?? 0
        this.steps.set(of, [...(this.steps.get(of) ?? []), all.subarray(i + 1, i + STEP)])
      }
    }
    return this.steps.get(look) ?? []
  }

  private effect: { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null } | undefined

  /** Does the steps of a filter, each from one sheet to the next. */
  private filtered(start: Beside, steps: Float32Array[], region: Region, scale: number, w: number, h: number): Beside {
    if (steps.length === 0) return start
    const { gl } = this
    if (!this.effect) {
      const program = this.program(2, 3)
      this.effect = { program, at: (name) => gl.getUniformLocation(program, name) }
    }
    const { program, at } = this.effect
    gl.useProgram(program)
    gl.uniform1i(at('from'), 0)
    gl.uniform1i(at('soft'), 4)
    gl.disable(gl.BLEND)
    const pass = (from: Beside, kind: number, give?: () => void): Beside => {
      const to = this.beside(w, h)
      gl.bindTexture(gl.TEXTURE_2D, from.texture)
      gl.uniform1i(at('kind'), kind)
      give?.()
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(...region)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disable(gl.SCISSOR_TEST)
      gl.bindTexture(gl.TEXTURE_2D, this.empty)
      return to
    }
    const blur = (from: Beside, sigma: number, x: number, y: number): Beside => {
      const along = (dx: number, dy: number, sx: number, sy: number) => () => {
        gl.uniform1f(at('sigma'), sigma * scale)
        gl.uniform2f(at('along'), dx, dy)
        gl.uniform2f(at('shift'), sx, sy)
      }
      const half = pass(from, 1, along(1, 0, -x * scale, y * scale))
      const all = pass(half, 1, along(0, 1, 0, 0))
      this.spare.push(half)
      return all
    }
    let now = start
    for (const [kind = 0, ...n] of steps) {
      let next: Beside
      if (kind === 0)
        next = pass(now, 0, () => {
          // Each line is four parts and what is added.
          const lines = [0, 5, 10, 15].flatMap((k) => n.slice(k, k + 4))
          gl.uniformMatrix4fv(at('colours'), false, lines)
          gl.uniform4f(at('add'), n[4] ?? 0, n[9] ?? 0, n[14] ?? 0, n[19] ?? 0)
        })
      else if (kind === 1) next = blur(now, n[0] ?? 0, 0, 0)
      else {
        const [x = 0, y = 0, sigma = 0, r = 0, g = 0, b = 0, a = 0] = n
        const soft = blur(now, sigma, x, y)
        next = pass(now, 2, () => {
          gl.activeTexture(gl.TEXTURE4)
          gl.bindTexture(gl.TEXTURE_2D, soft.texture)
          gl.activeTexture(gl.TEXTURE0)
          gl.uniform4f(at('add'), r, g, b, a)
        })
        gl.activeTexture(gl.TEXTURE4)
        gl.bindTexture(gl.TEXTURE_2D, this.empty)
        gl.activeTexture(gl.TEXTURE0)
        this.spare.push(soft)
      }
      this.spare.push(now)
      now = next
    }
    gl.enable(gl.BLEND)
    return now
  }

  /** The elements at a place of the design, the uppermost first. */
  at(x: number, y: number): Element[] {
    this.wasm.pt_at(this.scene, x, y)
    const hits = this.list(HITS)
    const out: Element[] = []
    for (let i = 0; i < hits.length; i += 2) {
      const el = this.items[hits[i] ?? 0]?.[hits[i + 1] ?? 0]
      if (el) out.push(el)
    }
    return out
  }
}

/** How far a drawing reaches over its edge: its shapes, and the half of a line around them. */
const overOf = (el: SVGSVGElement, look: CSSStyleDeclaration, [w = 0, h = 0]: number[]) => {
  if (look.overflowX !== 'visible') return 0
  const text = el.outerHTML
  const lines = [...text.matchAll(/stroke-width(?:="|:\s*)([\d.]+)/g)].map((m) => Number(m[1]))
  const line = lines.length > 0 || text.includes('stroke=') ? Math.max(1, ...lines) / 2 : 0
  const { x, y, width, height } = el.viewBox.baseVal ?? { x: 0, y: 0, width: w, height: h }
  const [wide, high] = [width || w, height || h]
  const shapes = el.getBBox()
  const out = Math.max(
    x - shapes.x,
    y - shapes.y,
    shapes.x + shapes.width - x - wide,
    shapes.y + shapes.height - y - high,
  )
  const reach = (out + line) * Math.max(w / wide, h / high)
  return reach > 0.05 ? Math.min(200, Math.ceil(reach) + 1) : 0
}

/** Only elements whose own style says so are asked. */
const endsOf = (el: Element, look: CSSStyleDeclaration): Ends | undefined => {
  if (!/text-overflow|line-clamp/.test(el.getAttribute('style') ?? '')) return
  const line = Number.parseInt(look.getPropertyValue('-webkit-line-clamp'), 10) || 0
  if (line > 0 && look.overflowY !== 'visible') return { line }
  if (look.textOverflow === 'ellipsis' && look.overflowX !== 'visible') return { line: 0 }
}

/** The page itself cuts off the elements of a design, so what the design says stands in their own style. */
const clipOf = (el: Element, look: CSSStyleDeclaration) =>
  el instanceof HTMLElement && el.classList.contains('n') ? el.style.clipPath || 'none' : look.clipPath

/** Rare properties that the painter does not know, with what they are when nobody set them. */
const PLAIN: [string, string[]][] = [
  ['mask-image', ['none']],
  ['-webkit-text-stroke-width', ['0px']],
  ['scale', ['none', '1']],
  ['perspective', ['none']],
  ['writing-mode', ['horizontal-tb']],
  ['border-image-source', ['none']],
  ['image-rendering', ['auto']],
]
/** Asking the browser costs time, so only elements are asked whose own styles name one of these. */
const RARE = /mask|-webkit-text|scale|perspective|writing-mode|image|object-|opacity|filter|border/
const SIDES = ['top', 'right', 'bottom', 'left']

/** What the painter cannot draw of this element, beyond what `Style.read` sees in the fields of a look. */
const lacksOf = (el: Element, look: CSSStyleDeclaration): string => {
  const out: string[] = []
  if (el.matches('input, textarea, select, video, canvas, progress, meter')) out.push('form field')
  if (el instanceof HTMLImageElement && /[1-9]/.test(look.padding)) out.push('padding of a picture')
  if (!RARE.test(el.getAttribute('style') ?? '')) return out.join()
  for (const [name, plain] of PLAIN) {
    const value = look.getPropertyValue(name)
    if (value && !plain.includes(value)) out.push(name)
  }
  const ink = look.getPropertyValue('-webkit-text-fill-color')
  if (ink && ink !== look.color) out.push('text-fill')
  const isImage = el instanceof HTMLImageElement
  if (isImage && ['none', 'scale-down'].includes(look.objectFit)) out.push('object-fit')
  const edges = SIDES.filter((side) => Number.parseFloat(look.getPropertyValue(`border-${side}-width`)) > 0)
  const kinds = edges.map((side) => look.getPropertyValue(`border-${side}-style`))
  // The painter goes by the style of the upper edge.
  if (
    kinds.some((kind) => kind !== (kind === 'solid' && look.borderTopStyle === 'none' ? 'solid' : look.borderTopStyle))
  )
    out.push('border-style')
  // Opacity and a filter are for an element with all that is in it. Where it is only one part, the painter need not draw it apart.
  const alone = isImage || el instanceof SVGSVGElement
  const seen =
    edges.length > 0 || look.boxShadow !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(look.backgroundColor)
  if (Number(look.opacity) < 1 && !alone && (el.childElementCount > 0 || (seen && el.childNodes.length > 0)))
    out.push('whole')
  else if (look.filter !== 'none' && (alone || edges.length > 0 || el.childNodes.length > 0)) out.push('whole')
  return out.join()
}
