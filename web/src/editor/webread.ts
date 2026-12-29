import { keepPicture, Refused } from '../api'
import { at } from '../route'
import type { Screen, WebFile, WebPage } from '../webfile'
import { pageOf } from './commands'
import type { Op } from './engine'
import { inside } from './files'
import { fonts, moreFonts } from './fonts'
import type { Studio } from './studio'

/** What a page shows when it runs, as HTML with the styles that its author wrote. */
type Read = { frames: string[]; values: string; pictures: Blob[]; fonts: string[]; left: string[] }
type Placed = Screen & { id: string; w: number }

const WIDE = 1440
const HIGH = 900
/** How far apart screens stand that do not say where they are. */
const APART = 80
const PATIENCE = 8000
const MOST_TIME = 45_000
const MOST_HTML = 20_000_000
const MOST_PICTURES = 500
const USUAL = [
  'Inter',
  'Arial',
  'Helvetica',
  'Helvetica Neue',
  'Georgia',
  'Times',
  'Times New Roman',
  'Courier',
  'Courier New',
  'Verdana',
  'Menlo',
  'Monaco',
  'Consolas',
  'Segoe UI',
  'SF Mono',
  'SFMono-Regular',
  'Tahoma',
]

const texts = (value: unknown) =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : []
/** The page that ran is a stranger, so this takes only what has the right form. */
const readFrom = (said: unknown): Read | undefined => {
  if (typeof said !== 'object' || said === null || !('read' in said)) return undefined
  const { read } = said
  if (typeof read !== 'object' || read === null || !('frames' in read)) return undefined
  const frames = texts(read.frames)
  if (frames.length === 0) return undefined
  const values = 'values' in read && typeof read.values === 'string' ? read.values : ''
  if (frames.reduce((n, one) => n + one.length, values.length) > MOST_HTML) return undefined
  const pictures = 'pictures' in read && Array.isArray(read.pictures) ? read.pictures : []
  return {
    frames,
    values,
    pictures: pictures.filter((one): one is Blob => one instanceof Blob).slice(0, MOST_PICTURES),
    fonts: 'fonts' in read ? texts(read.fonts).slice(0, 40) : [],
    left: 'left' in read ? texts(read.left).slice(0, 40) : [],
  }
}

/** Runs a page in a closed frame, as live frames do, and hears what it shows. */
const runPage = (args: { pick: Placed[]; [name: string]: unknown }, stopped: AbortSignal): Promise<Read> =>
  new Promise((done, fail) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('aria-hidden', 'true')
    frame.inert = true
    // A browser lets a frame rest that nobody can see, so it lies behind the page and not beside it.
    const [first] = args.pick
    frame.style.cssText = `border:0;width:${first?.w ?? WIDE}px;height:${first?.h ?? HIGH}px`
    const home = document.createElement('div')
    home.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:-1;opacity:0;pointer-events:none'
    const end = () => {
      clearTimeout(timer)
      removeEventListener('message', hear)
      stopped.removeEventListener('abort', leave)
      home.remove()
    }
    const lose = (words: string) => {
      end()
      fail(new Error(words))
    }
    const leave = () => lose('The import was stopped.')
    const timer = setTimeout(() => lose('The page did not come to an end.'), MOST_TIME)
    const hear = ({ source, data }: MessageEvent<unknown>) => {
      if (source !== frame.contentWindow) return
      if (data === 'blooddesign:ready') return frame.contentWindow?.postMessage(args, '*')
      const read = readFrom(data)
      if (read) {
        end()
        done(read)
      } else if (typeof data === 'object' && data !== null && 'trouble' in data) lose('The page could not be read.')
    }
    addEventListener('message', hear)
    stopped.addEventListener('abort', leave)
    frame.src = at('/read.html')
    home.append(frame)
    document.body.append(home)
  })

/** A picture as the server takes it. What it does not know is drawn anew, and so is what is too large. */
const fitting = async (picture: Blob, most: number): Promise<File> => {
  const known = /^image\/(png|jpeg|webp|gif)$/.test(picture.type)
  if (known && picture.size <= most) return new File([picture], 'Picture', { type: picture.type })
  const img = new Image()
  img.src = URL.createObjectURL(picture)
  try {
    await img.decode()
    const { naturalWidth: w, naturalHeight: h } = img
    for (const side of [picture.type === 'image/svg+xml' ? 1600 : Math.max(w, h), 2000, 1200, 600]) {
      const k = Math.min(picture.type === 'image/svg+xml' ? 4 : 1, side / Math.max(w, h, 1))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round((w || 300) * k))
      canvas.height = Math.max(1, Math.round((h || 150) * k))
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
      const drawn = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.86))
      if (drawn && drawn.size <= most) return new File([drawn], 'Picture', { type: drawn.type })
    }
  } finally {
    URL.revokeObjectURL(img.src)
  }
  throw new Error('This picture is too large.')
}

const pause = (time: number) => new Promise((done) => setTimeout(done, time))

/** The web pages of a file, on their way into a design. */
export class WebBring {
  private readonly reads: Read[] = []
  private readonly kept = new Map<string, string>()
  private readonly left = new Map<string, number>()
  private readonly stop = new AbortController()
  private readonly mark = `web${Math.random().toString(36).slice(2, 10)}`
  private readonly placed: Placed[]
  fonts: string[] = []

  constructor(
    private readonly s: Studio,
    private readonly file: WebFile,
    screens: Screen[],
  ) {
    this.placed = screens.map((one) => ({ ...one, id: s.fresh(), w: one.w ?? WIDE }))
  }

  close() {
    this.stop.abort()
  }

  /** Counts what is left out. Some of it comes counted: "a video (2 times)". */
  private note(said: string) {
    const [, what = said, times = '1'] = /^(.*) \((\d+) times\)$/.exec(said) ?? []
    this.left.set(what, (this.left.get(what) ?? 0) + Number(times))
  }

  /** Runs each page once and keeps what it shows. */
  async read(said: (text: string) => void) {
    const own = this.s.fonts.now.map((font) => font.family)
    const links = Object.fromEntries(this.placed.toReversed().map(({ path, id }) => [path, id]))
    const paths = [...new Set(this.placed.map(({ path }) => path))]
    for (const [i, path] of paths.entries()) {
      const pick = this.placed.filter((one) => one.path === path)
      said(paths.length > 1 ? `Reading page ${i + 1} of ${paths.length}` : 'Reading the page')
      const page = await this.file.open(path)
      const args = { ...page, path, pick, links, known: [...fonts, ...moreFonts, ...USUAL, ...own], patience: PATIENCE }
      const read = await runPage({ ...args, mark: `${this.mark}${i}` }, this.stop.signal).catch((error) => {
        if (this.stop.signal.aborted) throw error
        return this.still(page, pick)
      })
      for (const one of read.left) this.note(one)
      this.reads.push(read)
      this.fonts = [...new Set([...this.fonts, ...read.fonts])]
    }
  }

  /** A page that does not run comes in as its file has it. */
  private still({ html }: WebPage, [first]: Placed[]): Read {
    this.note(`what the scripts of “${first?.name}” add, because it did not run`)
    const page = new DOMParser().parseFromString(html, 'text/html')
    const look = [...page.querySelectorAll('style')].map((one) => one.outerHTML).join('')
    const frame = document.createElement('div')
    frame.dataset.id = first?.id
    frame.dataset.name = first?.name
    frame.style.cssText = `position:relative;width:${first?.w ?? WIDE}px;overflow:hidden;background-color:#ffffff`
    frame.innerHTML = page.body.innerHTML
    return { frames: [look + frame.outerHTML], values: '', pictures: [], fonts: [], left: [] }
  }

  private async keep(picture: Blob): Promise<string> {
    const { s } = this
    if (!s.stays) return inside(await fitting(picture, 140_000))
    const file = await fitting(picture, 15_000_000)
    for (let tries = 0; ; tries++) {
      try {
        return await keepPicture(s.opened.card.workspace, file)
      } catch (error) {
        if (!(error instanceof Refused && error.status === 429 && tries < 30)) throw error
        await pause(3000)
      }
    }
  }

  /** Sends the pictures that the pages show. Without one, its place stays empty. */
  async pictures(said: (text: string) => void) {
    const all = this.reads.flatMap((read, i) =>
      read.pictures.map((picture, n) => ({ name: `${this.mark}${i}-file-${n}`, picture })),
    )
    let done = 0
    const line = async () => {
      for (let next = all.shift(); next && !this.stop.signal.aborted; next = all.shift()) {
        said(`Sending picture ${++done} of ${done + all.length}`)
        try {
          this.kept.set(next.name, await this.keep(next.picture))
        } catch (error) {
          this.note(error instanceof Refused ? `a picture: ${error.message}` : 'a picture that could not be read')
        }
      }
    }
    await Promise.all([line(), line(), line()])
    if (this.stop.signal.aborted) throw new Error('The import was stopped.')
  }

  /** Puts the screens beside what is on the page, all as one step, and says what a design cannot hold. */
  place(google: boolean): { ids: string[]; notes: string[] } {
    const { s } = this
    const group = `web ${s.fresh()}`
    const there = s.canvas.boxesSeen()
    const left = there.length > 0 ? Math.max(...there.map((box) => box.x + box.w)) + APART * 2 : 0
    const top = there.length > 0 ? Math.min(...there.map((box) => box.y)) : 0
    const given = this.placed.filter(({ x, y }) => x !== undefined && y !== undefined)
    const from = { x: Math.min(...given.map(({ x = 0 }) => x)), y: Math.min(...given.map(({ y = 0 }) => y)) }
    let next = given.length > 0 ? Math.max(...given.map(({ x = 0, w }) => x - from.x + w)) + APART : 0
    const spots = new Map<string, { x: number; y: number }>()
    for (const { id, x, y, w } of this.placed) {
      if (x !== undefined && y !== undefined) spots.set(id, { x: left + x - from.x, y: top + y - from.y })
      else {
        spots.set(id, { x: left + next, y: top })
        next += w + APART
      }
    }
    const ids: string[] = []
    for (const [i, read] of this.reads.entries()) {
      const filled = `${read.values ? `<style>${read.values}</style>` : ''}${read.frames.join('')}`
        .replace(new RegExp(`${this.mark}${i}-file-\\d+`, 'g'), (name) => this.kept.get(name) ?? '')
        .replace(new RegExp(`${this.mark}${i}-font-(\\d+)`, 'g'), (_, n) => (google && read.fonts[n]) || 'Inter')
      const made = s.engine('import', { html: filled, parent: pageOf(s), before: '', instead: '', group })
      ids.push(...made.ids)
      for (const one of made.left_out) this.note(one)
    }
    // A page may answer with layers that nobody asked for. They get a place as well, so that they are seen.
    for (const id of ids) {
      if (spots.has(id)) continue
      spots.set(id, { x: left + next, y: top })
      next += WIDE + APART
    }
    s.change(
      ids.flatMap((id): Op[] => {
        const { x = 0, y = 0 } = spots.get(id) ?? {}
        return [
          { op: 'set', id, key: 'style.position', value: 'absolute' },
          { op: 'set', id, key: 'style.left', value: `${Math.round(x)}px` },
          { op: 'set', id, key: 'style.top', value: `${Math.round(y)}px` },
        ]
      }),
      group,
    )
    s.changed()
    s.drawNow()
    return { ids, notes: [...this.left].map(([what, n]) => (n > 1 ? `${what} (${n} times)` : what)) }
  }
}
