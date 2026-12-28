import { at } from '../route'
import { crashed, lost, step } from './trace'

/**
 * The hands of the painter. `painter/` decides, in Blood, what is drawn and where; this part reads from the browser where things
 * are and how they look, and does what the painter asks of the graphics card. A trial: `?painter=webgl` turns it on.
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
const PAGE = 2048
const ROW = 40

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
]
/** `even` is for digits that are all as wide. A canvas cannot do that, so they are placed one by one. */
type Letters = { font: string; space: string; even: boolean; rise: number }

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

/** Browsers of phones end a page that takes too much memory. There, only pictures near the view are kept, as large as they show. */
const SMALL = matchMedia('(pointer: coarse)').matches
const MOST_BYTES = 64_000_000
/** How many pictures are decoded or wait for the card at one time. */
const MOST_FLYING = SMALL ? 6 : Number.POSITIVE_INFINITY

export const wanted = () => {
  const asked = new URLSearchParams(location.search).get('painter')
  if (asked) sessionStorage.setItem('painter', asked)
  return !crashed && (sessionStorage.getItem('painter') ?? import.meta.env.VITE_PAINTER) === 'webgl'
}

export class Painter {
  readonly sheet = document.createElement('canvas')
  private readonly gl: WebGL2RenderingContext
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
  private readonly buffer: WebGLBuffer
  private readonly view: WebGLUniformLocation | null
  private readonly size: WebGLUniformLocation | null
  private readonly base: WebGLTexture
  private readonly sharp: WebGLTexture
  private readonly empty: WebGLTexture
  private readonly room = [0, 0]
  private readonly pens = document.createElement('canvas')
  /** How long the last steps took, for the trial. */
  readonly took: Record<string, number> = {}

  static async open(redraw: () => void): Promise<Painter> {
    const { instance } = await WebAssembly.instantiateStreaming(fetch(at('/painter.wasm')))
    if (!isWasm(instance.exports)) throw new Error('The painter does not fit this page.')
    return new Painter(instance.exports, redraw)
  }

  private constructor(
    private readonly wasm: Wasm,
    private readonly redraw: () => void,
  ) {
    wasm.__wasm_call_ctors()
    this.scene = wasm.pt_new()
    this.sheet.className = 'paint'
    for (const eye of this.eyes) eye.onmessage = this.came
    const gl = this.sheet.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true })
    if (!gl) throw new Error('This browser has no WebGL 2.')
    this.gl = gl
    this.sheet.addEventListener('webglcontextlost', lost)
    const program = gl.createProgram()
    for (const [kind, which] of [
      [gl.VERTEX_SHADER, 0],
      [gl.FRAGMENT_SHADER, 1],
    ] as const) {
      const shader = gl.createShader(kind)
      if (!shader) throw new Error('The graphics card gives nothing.')
      gl.shaderSource(shader, this.text(which))
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    this.view = gl.getUniformLocation(program, 'view')
    this.size = gl.getUniformLocation(program, 'size')
    for (const [i, name] of ['photo', 'base', 'sharp'].entries()) gl.uniform1i(gl.getUniformLocation(program, name), i)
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
    // What stands for a picture until it comes: nothing to see.
    this.empty = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.empty)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  }

  end() {
    cancelAnimationFrame(this.asked)
    for (const eye of this.eyes) eye.terminate()
    this.sheet.removeEventListener('webglcontextlost', lost)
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
  get missing() {
    return this.text(2)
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
    this.looks.clear()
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
    const from = performance.now()
    const roots = [...world.children]
    if (SMALL && this.roots.length > 0 && !roots.some((el) => this.roots.includes(el))) this.leave()
    if (!changed) step(`reading ${world.querySelectorAll('*').length} elements`)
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
      this.readInto(root, getComputedStyle(root), -1, numbers, items, fresh, toDesign)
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
    this.took.read = performance.now() - from
    this.loadPictures(world)
    this.build()
  }

  private give(looks: string[]) {
    const text = new TextEncoder().encode(looks.join('\n'))
    const at = this.wasm.blood_alloc(text.length || 1, 16) >>> 0
    new Uint8Array(this.wasm.memory.buffer).set(text, at)
    this.wasm.pt_styles(this.scene, at, text.length)
    this.wasm.blood_free(at, text.length || 1)
  }

  private readInto(
    el: Element,
    look: CSSStyleDeclaration,
    parent: number,
    numbers: number[],
    items: Element[],
    fresh: string[],
    toDesign: (r: DOMRect) => [number, number, number, number],
  ) {
    if (look.display === 'none' || el instanceof HTMLStyleElement) return
    const box = el.getBoundingClientRect()
    const [x, y, w, h] = toDesign(box)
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
          : look.getPropertyValue(name),
    ).join('\t')
    const key = `${line}\n${font}\n${letters.space}\n${even}`
    let style = this.looks.get(key)
    if (style === undefined) {
      style = this.looks.size
      this.looks.set(key, style)
      this.letters.push(letters)
      fresh.push(`${line}\t${letters.rise}\t${look.fontSize}`)
    }
    const turned = !/^(none|matrix\(1, 0, 0, 1, .*)$/.test(look.transform) || look.rotate !== 'none'
    const isSvg = el instanceof SVGSVGElement
    // What the browser measures in a small view is not exact, and a drawing of another size is painted again.
    const size = turned || isSvg ? [Number.parseFloat(look.width), Number.parseFloat(look.height)] : [w, h]
    const at = items.length
    const isImage = el instanceof HTMLImageElement
    const what = isSvg ? this.drawing(el, look, size) : isImage ? this.picture(el, [x, y, w, h]) : 0
    numbers.push(isSvg ? 3 : isImage ? 2 : 0, parent, style, what, x, y, size[0] ?? 0, size[1] ?? 0)
    items.push(el)
    if (isSvg || isImage || el.classList.contains('typing')) return
    const laid = look.display.includes('flex') || look.display.includes('grid')
    const all = [...el.childNodes].map((child) => {
      const own = child instanceof Element ? getComputedStyle(child) : undefined
      return { child, own, level: own ? levelOf(own, laid) : 0 }
    })
    if (all.some((one) => one.level !== 0)) all.sort((a, b) => a.level - b.level)
    for (const { child, own } of all) {
      if (child instanceof Element && own) this.readInto(child, own, at, numbers, items, fresh, toDesign)
      else if (child instanceof Text) this.readWords(child, el, look, at, style, numbers, items, toDesign)
    }
  }

  private readWords(
    text: Text,
    el: Element,
    look: CSSStyleDeclaration,
    parent: number,
    style: number,
    numbers: number[],
    items: Element[],
    toDesign: (r: DOMRect) => [number, number, number, number],
  ) {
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
        from += part.length
        const box = parts.length > 1 ? range.getBoundingClientRect() : boxes[0]
        if (!box || box.width === 0) continue
        const [x, y, w, h] = toDesign(box)
        numbers.push(1, parent, style, this.word(cased(part, look.textTransform)), x, y, w, h)
        items.push(el)
      }
    }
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

  private drawing(el: SVGSVGElement, look: CSSStyleDeclaration, [w = 0, h = 0]: number[]): number {
    const copy = el.cloneNode(true) as SVGSVGElement
    copy.setAttribute('width', String(w))
    copy.setAttribute('height', String(h))
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    copy.setAttribute(
      'style',
      `color:${look.color};fill:${look.fill};stroke:${look.stroke};stroke-width:${look.strokeWidth};overflow:visible`,
    )
    // Values of the design are only known in the page.
    const svg = copy.outerHTML.replace(
      /var\((--[\w-]+)(?:,[^)]*)?\)/g,
      (_, name) => look.getPropertyValue(name) || 'none',
    )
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
      const bytes = [...this.pictures.values()].reduce((n, it) => n + (it.has?.bytes ?? 0), 0)
      this.fetchMore()
      step(`pictures: ${Math.round(bytes / 1e6)} MB on the card, ${this.wants.length + this.flying} to come`)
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
    const from = performance.now()
    this.wasm.pt_build(this.scene)
    this.took.build = performance.now() - from
    void this.stamp(this.base, 4, 0, 1)
    this.upload()
  }

  private upload() {
    const { gl } = this
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, this.list(QUADS), gl.DYNAMIC_DRAW)
  }

  /** Paints the stamps that the painter asks for, and gives their pages to the card. */
  private async stamp(texture: WebGLTexture, pagesOf: number, unit: number, scale: number) {
    const from = performance.now()
    const jobs = this.list(JOBS)
    const { gl } = this
    const pages = this.wasm.pt_count(this.scene, pagesOf) >>> 0
    gl.activeTexture(gl.TEXTURE1 + unit)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
    const levels = unit === 0 ? 4 : 1
    if (pages > (this.room[unit] ?? 0)) {
      step(`${unit === 0 ? 'words' : 'sharp words'}: room for ${SMALL ? pages : pages + 1} pages`)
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
    this.took[unit === 0 ? 'stamps' : 'sharp'] = performance.now() - from
    if (jobs.length > 0) step(`${unit === 0 ? 'words' : 'sharp words'}: ${jobs.length / 9} painted`)
  }
  private readonly painted: Float32Array[][] = [[], []]
  private readonly scales = [1, 0]

  private paint(jobs: Float32Array, unit: number) {
    const { gl } = this
    this.painted[unit]?.push(jobs)
    const pen = this.pens.getContext('2d')
    if (!pen) return
    const byPage = new Map<number, number[]>()
    for (let i = 0; i < jobs.length; i += 9) byPage.set(jobs[i + 5] ?? 0, [...(byPage.get(jobs[i + 5] ?? 0) ?? []), i])
    for (const [page, all] of byPage) {
      pen.setTransform(1, 0, 0, 1, 0, 0)
      pen.clearRect(0, 0, PAGE, PAGE)
      let top = PAGE
      let low = 0
      let last = -1
      for (const i of all) {
        const [kind = 0, what = 0, style = 0, x = 0, y = 0, , scale = 1, w = 0, h = 0] = jobs.subarray(i, i + 9)
        top = Math.min(top, Math.floor(y) - 6)
        low = Math.max(low, Math.ceil(y + h * scale) + 7)
        pen.setTransform(scale, 0, 0, scale, x, y)
        if (kind === 3) {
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
        pen.fillText(word, inset, Math.round((letters?.rise ?? 0) * scale) / scale)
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
    this.upload()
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
    gl.activeTexture(gl.TEXTURE0)
    for (let i = 0; i < calls.length; i += 3) {
      const [first = 0, count = 0, picture = 0] = calls.subarray(i, i + 3)
      if (picture > 0) gl.bindTexture(gl.TEXTURE_2D, this.textures[picture - 1] ?? this.empty)
      for (let k = 0; k < ROW / 4; k++) gl.vertexAttribPointer(k, 4, gl.FLOAT, false, ROW * 4, first * ROW * 4 + k * 16)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    }
    this.took.frame = performance.now() - from
    this.took.calls = calls.length / 3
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

/** The page itself cuts off the elements of a design, so what the design says stands in their own style. */
const clipOf = (el: Element, look: CSSStyleDeclaration) =>
  el instanceof HTMLElement && el.classList.contains('n') ? el.style.clipPath || 'none' : look.clipPath

/** What lies above what among siblings: below all, in the flow, placed, and then by `z-index`. */
const levelOf = (look: CSSStyleDeclaration, laid: boolean) => {
  const placed = look.position !== 'static'
  const z = placed || laid ? Number.parseInt(look.zIndex, 10) || 0 : 0
  if (z !== 0) return z > 0 ? z + 1 : z
  return placed || look.opacity !== '1' || look.transform !== 'none' || look.rotate !== 'none' || look.filter !== 'none'
    ? 1
    : 0
}

const cased = (text: string, how: string) =>
  how === 'uppercase'
    ? text.toUpperCase()
    : how === 'lowercase'
      ? text.toLowerCase()
      : how === 'capitalize'
        ? text.charAt(0).toUpperCase() + text.slice(1)
        : text
