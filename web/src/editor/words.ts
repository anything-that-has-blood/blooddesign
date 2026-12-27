import { cell } from './cell'
import {
  type Base,
  baseOf,
  cut,
  type Key,
  lifted,
  placeOf,
  put,
  type Run,
  rangeOf,
  read,
  shown,
  sizeOf,
  turned,
} from './letters'
import type { Studio } from './studio'

export const MIXED = 'Mixed'
/** The selected words: their values, whether they are only a part of the text, and where the bar for them goes. */
export type Chosen = { look: Record<Key, string>; base: Base; part: boolean; x: number; y: number; below: boolean }
/** Whether all of the words are bold, or italic, and so on. */
export const isOn = (chosen: Chosen | undefined, key: Key): boolean => {
  const value = chosen?.look[key] ?? ''
  return value !== MIXED && (key === 'weight' ? Number.parseFloat(value) >= 600 : value !== '')
}
type Step = { html: string; from: number; to: number }

const keys: Key[] = ['href', 'color', 'weight', 'slope', 'under', 'strike']
const formats: Record<string, Key> = {
  formatBold: 'weight',
  formatItalic: 'slope',
  formatUnderline: 'under',
  formatStrikeThrough: 'strike',
}
/** Typing goes on in the same step until somebody rests for so long. */
const REST_MS = 900
/** The bar with its distance to the words, and half of its width. */
const BAR = { high: 52, half: 128 }

/**
 * A text while somebody writes in it: which words are selected, how they look, and its own steps back.
 * It lasts until the focus goes somewhere else than the text, the bar for the words, or the controls marked `data-words`.
 */
export class Words {
  /** Nothing without a selection, and while the pointer still draws it. */
  readonly chosen = cell<Chosen | undefined>(undefined)
  /** Whether the bar asks for an address. */
  readonly asking = cell(false)
  private from = 0
  private to = 0
  private readonly back: Step[] = []
  private readonly ahead: Step[] = []
  private kind = ''
  private when = 0
  private pressed = false
  /** A control outside of the text that had the focus, and whether it has done its work. */
  private field: Element | undefined
  private worked = false
  private readonly over = new AbortController()

  constructor(
    private readonly s: Studio,
    private readonly el: HTMLElement,
    private readonly done: () => void,
  ) {
    const { signal } = this.over
    const on = (where: EventTarget, type: string, run: (e: Event) => void) =>
      where.addEventListener(type, run, { signal, capture: true })
    on(document, 'selectionchange', () => this.follow())
    on(el, 'beforeinput', (e) => e instanceof InputEvent && this.before(e))
    on(document, 'mousedown', (e) => {
      // A button that does not take the focus leaves the selection where it is.
      if (this.keeps(e.target) && !(e.target instanceof Element && e.target.closest('input, select')))
        e.preventDefault()
    })
    on(document, 'pointerdown', (e) => {
      this.pressed = e.target instanceof Node && el.contains(e.target)
      this.later()
    })
    for (const type of ['pointerup', 'pointercancel'])
      on(document, type, () => {
        this.pressed = false
        this.show()
      })
    on(window, 'keydown', (e) => e instanceof KeyboardEvent && e.key === 'Escape' && this.later())
    on(document, 'focusin', (e) => {
      if (this.isIn(e.target)) this.field = undefined
      else if (this.keeps(e.target)) this.field = e.target instanceof Element ? e.target : undefined
      else this.end()
    })
    on(document, 'focusout', (e) => {
      if (!(e instanceof FocusEvent) || !(this.isIn(e.target) || this.keeps(e.target))) return
      if (this.isIn(e.relatedTarget) || this.keeps(e.relatedTarget)) this.paint()
      else if (e.relatedTarget || this.isIn(e.target)) this.end()
      else this.later()
    })
  }

  private isIn(it: EventTarget | null) {
    return it instanceof Node && this.el.contains(it)
  }

  /** Whether something works on the selected words. The panel does so for a part, and otherwise for the whole text. */
  private keeps(it: EventTarget | null) {
    if (!(it instanceof Element)) return false
    return (
      it.closest('.word-bar, .pop') !== null || (this.chosen.now?.part === true && it.closest('[data-words]') !== null)
    )
  }

  /** Looks where the focus is after a control was closed or has done its work. */
  private later() {
    setTimeout(() => {
      if (this.over.signal.aborted) return
      const now = document.activeElement
      if (this.isIn(now) || this.keeps(now)) return
      if (this.worked || (this.field && !this.field.isConnected)) this.focus()
      else this.end()
    })
  }

  end() {
    if (this.over.signal.aborted) return
    this.over.abort()
    CSS.highlights?.delete('words')
    this.s.words.set(undefined)
    this.done()
  }

  // ── The selection ──

  private follow() {
    const now = getSelection()
    if (!now?.anchorNode || !now.focusNode || !this.isIn(now.anchorNode) || !this.isIn(now.focusNode)) return
    const runs = read(this.el)
    const a = placeOf(runs, now.anchorNode, now.anchorOffset)
    const b = placeOf(runs, now.focusNode, now.focusOffset)
    this.from = Math.min(a, b)
    this.to = Math.max(a, b)
    this.show(runs)
  }

  /** Back into the text, with the same words selected. */
  focus() {
    this.field = undefined
    this.worked = false
    this.asking.set(false)
    this.el.focus({ preventScroll: true })
    CSS.highlights?.delete('words')
    const { startContainer, startOffset, endContainer, endOffset } = rangeOf(this.el, read(this.el), this.from, this.to)
    getSelection()?.setBaseAndExtent(startContainer, startOffset, endContainer, endOffset)
  }

  /** Shows which words are meant while the focus is in a field, where the browser does not. */
  private paint() {
    CSS.highlights?.set('words', new Highlight(rangeOf(this.el, read(this.el), this.from, this.to)))
  }

  show(runs = read(this.el)) {
    if (this.over.signal.aborted) return
    const { inside } = cut(runs, this.from, this.to)
    if (inside.length === 0 || this.pressed) {
      this.chosen.set(undefined)
      this.asking.set(false)
      return
    }
    const base = baseOf(this.el)
    const words = inside.filter((run) => !run.br)
    const one = (key: Key) => {
      const all = new Set((words.length > 0 ? words : inside).map((run) => shown(run.look, key, base)))
      return all.size === 1 ? ([...all][0] ?? '') : MIXED
    }
    const look = { href: '', color: '', weight: '', slope: '', under: '', strike: '' }
    for (const key of keys) look[key] = one(key)
    const at = rangeOf(this.el, runs, this.from, this.to).getBoundingClientRect()
    const { left, top, width, height } = this.s.canvas.size
    const middle = Math.max(left + BAR.half + 8, Math.min(at.left + at.width / 2, left + width - BAR.half - 8))
    // On a phone the menu of the system comes above the words.
    const room = !matchMedia('(pointer: coarse)').matches && at.top - top > BAR.high
    const below = !room && at.bottom + BAR.high < top + height
    const line = below ? at.bottom : room ? at.top : top + BAR.high
    this.chosen.set({
      look,
      base,
      part: this.from > 0 || this.to < runs.reduce((all, run) => all + sizeOf(run), 0),
      ...this.s.canvas.point({ clientX: middle, clientY: line }),
      below,
    })
  }

  /** Without a selection the word is meant that holds the caret, or for an address the whole link. */
  private reach(key: Key): boolean {
    if (this.from < this.to) return true
    const runs = read(this.el)
    const text = runs.map((run) => (run.br ? '\n' : run.text)).join('')
    const links = runs.flatMap((run) => Array<string>(sizeOf(run)).fill(run.look.href))
    const href = links[this.from] || links[this.from - 1] || ''
    const holds = (i: number) =>
      key === 'href' && href ? links[i] === href : /[\p{L}\p{N}\p{M}_'’-]/u.test(text[i] ?? '')
    let { from, to } = this
    while (from > 0 && holds(from - 1)) from -= 1
    while (to < text.length && holds(to)) to += 1
    // At the edge of a word somebody is about to write the next one.
    if (from === to || (!(key === 'href' && href) && (from === this.from || to === this.to))) return false
    this.from = from
    this.to = to
    this.focus()
    this.show()
    return true
  }

  // ── Changes ──

  /** Keeps how the text is now. Changes of the same kind one after the other are one step. */
  remember(kind = '') {
    const now = Date.now()
    if (kind === '' || kind !== this.kind || now - this.when > REST_MS) {
      this.back.push({ html: this.el.innerHTML, from: this.from, to: this.to })
      if (this.back.length > 200) this.back.shift()
    }
    this.kind = kind
    this.when = now
    this.ahead.length = 0
  }

  private step(from: Step[], to: Step[]) {
    const step = from.pop()
    if (!step) return
    to.push({ html: this.el.innerHTML, from: this.from, to: this.to })
    this.el.innerHTML = step.html
    this.from = step.from
    this.to = step.to
    this.kind = ''
    this.focus()
    this.show()
  }

  private before(e: InputEvent) {
    const type = e.inputType
    if (type === 'historyUndo') this.step(this.back, this.ahead)
    else if (type === 'historyRedo') this.step(this.ahead, this.back)
    else if (type.startsWith('format')) {
      const key = formats[type]
      if (key) this.toggle(key)
    } else {
      this.remember(type)
      return
    }
    e.preventDefault()
  }

  /** Whether a key was for the words. */
  key(e: KeyboardEvent): boolean {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false
    // The browser tells of a new selection only a moment later.
    this.follow()
    const key = e.key.toLowerCase()
    if (key === 'z') e.shiftKey ? this.step(this.ahead, this.back) : this.step(this.back, this.ahead)
    else if (key === 'y') this.step(this.ahead, this.back)
    else if (key === 'x' && e.shiftKey) this.toggle('strike')
    else if (e.shiftKey) return false
    else if (key === 'b') this.toggle('weight')
    else if (key === 'i') this.toggle('slope')
    else if (key === 'u') this.toggle('under')
    else if (key === 'k') this.ask()
    else return false
    return true
  }

  ask() {
    if (this.reach('href')) this.asking.set(true)
  }

  /** Bold, italic or a line for the words, or not any more when all of them have it. */
  toggle(key: Key) {
    if (!this.reach(key)) return
    const { chosen } = this
    const heavy = (chosen.now?.base.weight ?? 400) >= 600
    const on = isOn(chosen.now, key)
    if (key === 'weight') this.set(key, on ? (heavy ? '400' : '') : heavy ? '' : '700')
    else this.set(key, on ? '' : ({ slope: 'italic', under: 'underline', strike: 'line-through' }[String(key)] ?? ''))
  }

  /** Gives the selected words a value, or with an empty one that of the text. Those with the same `group` are one step. */
  set(key: Key, value: string, group = '') {
    this.change((run, base) => {
      const to = turned(run, key, key === 'weight' && value === '' ? String(base.weight) : value, base)
      // Links look like the words around them, so a line shows where one is.
      return key === 'href' && to !== run ? turned(to, 'under', value ? 'underline' : '', base) : to
    }, group && `${group} ${key}`)
  }

  /** One line or none, as the panel has it. */
  setLines(to: string) {
    this.change((run, base) => {
      const under = turned(run, 'under', to === 'underline' ? to : '', base)
      return turned(under, 'strike', to === 'line-through' ? to : '', base)
    })
  }

  /** Takes all away but the link. */
  clear() {
    this.change((run) => ({ ...run, look: { ...run.look, color: '', weight: '', slope: '', under: '', strike: '' } }))
  }

  private change(turn: (run: Run, base: Base) => Run, kind = '') {
    if (this.from === this.to) return
    const { before, inside, after } = cut(read(this.el), this.from, this.to)
    const base = baseOf(this.el)
    this.remember(kind)
    put(this.el, [...before, ...inside.map((run) => turn(run, base)), ...after])
    const at = document.activeElement
    if (this.isIn(at)) this.focus()
    else {
      this.paint()
      // A field gives the focus back when it has done its work. One in a window of its own may have more to do.
      this.worked = true
      if (at instanceof HTMLSelectElement) setTimeout(() => !this.over.signal.aborted && this.focus())
    }
    this.show()
  }

  /** The text for the design, and the styles that all of its words have in common. */
  written(): { html: string; style: [string, string][] } {
    const { runs, style } = lifted(read(this.el), baseOf(this.el))
    while (runs.at(-1)?.br) runs.pop()
    put(this.el, runs)
    return { html: this.el.innerHTML, style }
  }
}
