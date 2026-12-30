import { get, post, why } from '../api'
import { cell } from './cell'
import { type Finding, placed } from './engine'
import { measure } from './measure'
import type { Studio } from './studio'

/** How long a design rests before it is checked again: soon while somebody looks at the list, and later in the background. */
const REST = { open: 900, closed: 3000 }
/** More screens than this are only checked when somebody asks. */
const MOST_BY_ITSELF = 40
const PATIENCE_MS = 12_000
/** What has no width of its own is as wide as its words, as on the canvas. */
const FIT = '<style>:where(.dy > *){width:fit-content}</style>'

type Measured = { screen: string; dark: boolean; parts: unknown[] }
export type Checked = { page: string; findings: Finding[]; failed: number; screens: number }

/** Checks the screens of the page that is open. It measures only those that changed since the last time. */
export class Checker {
  readonly result = cell<Checked | undefined>(undefined)
  readonly running = cell<{ done: number; all: number } | undefined>(undefined)
  /** Why the check itself did not work. */
  readonly lost = cell('')
  readonly ignored = cell<string[]>([])
  private readonly known = new Map<string, { html: string; measured: Measured }>()
  private frame: HTMLIFrameElement | undefined
  private turn = 0
  private timer = 0

  constructor(private readonly s: Studio) {
    if (s.stays) get<string[]>(`/files/${s.file}/ignored`).then(this.ignored.set, () => undefined)
  }

  /** What people did not choose to ignore. */
  left(): Finding[] {
    const ignored = new Set(this.ignored.see())
    return (this.result.see()?.findings ?? []).filter((f) => !ignored.has(f.key))
  }

  /** Checks when the design rests. In the background it leaves out large pages, and phones. */
  soon(isOpen: boolean) {
    clearTimeout(this.timer)
    // What is measured now is old already.
    this.turn += 1
    this.running.set(undefined)
    if (!isOpen && matchMedia('(pointer: coarse)').matches) return
    this.timer = window.setTimeout(
      () => {
        const { page } = this.s.about.now
        if (!isOpen && this.s.engine('screens_on', { id: page }).length > MOST_BY_ITSELF) return
        this.run()
      },
      isOpen && !this.result.now ? 0 : isOpen ? REST.open : REST.closed,
    )
  }

  async run(again = false) {
    const { s } = this
    clearTimeout(this.timer)
    this.turn += 1
    const { turn } = this
    const { page } = s.about.now
    if (again) this.known.clear()
    this.lost.set('')
    const looks = s.engine('has_dark', null) ? [false, true] : [false]
    const ids = s.engine('screens_on', { id: page })
    const all: Measured[] = []
    let failed = 0
    this.running.set({ done: 0, all: ids.length })
    try {
      for (const [i, id] of ids.entries()) {
        let isWhole = true
        for (const dark of looks) {
          const measured = await this.one(id, dark).catch(() => undefined)
          if (turn !== this.turn) return
          if (measured) all.push(measured)
          else isWhole = false
        }
        if (!isWhole) failed += 1
        this.running.set({ done: i + 1, all: ids.length })
      }
      this.result.set({ page, findings: s.engine('findings', all), failed, screens: ids.length })
    } catch (error) {
      this.lost.set(why(error))
    }
    this.running.set(undefined)
  }

  /** Changes the layers of a finding, as one step that undo takes back. */
  repair(one: Finding) {
    const { s } = this
    if (s.may && s.engine('repair', one)) s.changed()
  }

  async ignore(key: string, on: boolean) {
    const { s, ignored } = this
    if (s.stays) ignored.set(await post<string[]>(`/files/${s.file}/ignored`, { key, on }))
    else ignored.set(on ? [...ignored.now, key] : ignored.now.filter((k) => key !== '' && k !== key))
  }

  end() {
    clearTimeout(this.timer)
    this.turn += 1
    this.frame?.remove()
    this.frame = undefined
  }

  private async one(id: string, dark: boolean): Promise<Measured> {
    const html = this.s.engine('html', { ids: [id], title: '', theme: dark ? 'dark' : '', use: 'marked' })
    const key = `${id} ${dark}`
    const had = this.known.get(key)
    if (had?.html === html) return had.measured
    const page = await this.show(html)
    const root = page.querySelector<HTMLElement>('.dy > *')
    if (!root) throw new Error('This screen is empty.')
    const measured = { screen: id, dark, parts: await measure(root) }
    this.known.set(key, { html, measured })
    return measured
  }

  /** Lays out a screen where nobody sees it. The frame has no scripts. */
  private async show(html: string): Promise<Document> {
    this.frame?.remove()
    const frame = document.createElement('iframe')
    this.frame = frame
    frame.setAttribute('sandbox', 'allow-same-origin')
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.style.cssText = 'position:fixed;left:-99999px;top:0;border:0;width:1440px;height:900px;visibility:hidden'
    const loaded = new Promise<void>((done, fail) => {
      frame.addEventListener('load', () => done(), { once: true })
      setTimeout(() => fail(new Error('This screen took too long.')), PATIENCE_MS)
    })
    frame.srcdoc = placed(html).replace('<head>', `<head>${FIT}`)
    document.body.append(frame)
    await loaded
    const page = frame.contentDocument
    if (!page) throw new Error('This screen could not be read.')
    await page.fonts.ready
    return page
  }
}
