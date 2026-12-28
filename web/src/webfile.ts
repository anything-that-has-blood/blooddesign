import { type Packed, unpack, unzip } from './zip'

/** One screen that a web page shows, and where it lies when the file says so. */
export type Screen = {
  name: string
  /** The page that shows it. Several slides come from one page. */
  path: string
  on: boolean
  w?: number
  h?: number
  x?: number
  y?: number
  /** A part of the page, for slides: the one with this number among those that fit the selector. */
  part?: { selector: string; index: number }
}
export type WebFile = { screens: Screen[]; open: (path: string) => Promise<WebPage> }
/** What a page needs to run: its own text, the files beside it, and what a packed page calls its files. */
export type WebPage = { html: string; files: [string, Blob][]; named: Record<string, string> }

const KINDS: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
}
const endOf = (name: string) => /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() ?? ''
const isPage = (name: string) => /^html?$/.test(endOf(name))
const isTheirs = (name: string) => !/(^|\/)(__MACOSX|_runtime|node_modules|\.[^/]*)(\/|$)/.test(name)
const titleOf = (name: string) =>
  name
    .replace(/^.*\//, '')
    .replace(/(\.dc)?\.html?$/i, '')
    .trim()

const MOST_SCREENS = 200
const NO_PAGE = 'There is no web page in this file.'

/** What a value that nobody checked has under a name. */
const field = (from: unknown, name: string): unknown =>
  typeof from === 'object' && from !== null ? Object.getOwnPropertyDescriptor(from, name)?.value : undefined
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const number = (value: unknown) => (typeof value === 'number' && Math.abs(value) < 100_000 ? value : undefined)
const side = (value: unknown) => {
  const n = Number(value)
  return n >= 1 && n <= 10_000 ? n : undefined
}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const parsed = (json: string): unknown => {
  try {
    return JSON.parse(json)
  } catch {
    return undefined
  }
}

/** Slides that Claude Design saved as one page. */
const slidesOf = (html: string, path: string): Screen[] => {
  if (!html.includes('hz:slide-selector')) return []
  const page = new DOMParser().parseFromString(html, 'text/html')
  const about = (name: string) => page.querySelector<HTMLMetaElement>(`meta[name="hz:${name}"]`)?.content ?? ''
  const selector = about('slide-selector')
  const all = [...page.querySelectorAll(selector || 'none')]
  return all.map((el, index) => ({
    name: el.closest('[data-label]')?.getAttribute('data-label') || `Slide ${index + 1}`,
    path,
    on: true,
    w: side(about('canvas-width')) ?? 1920,
    h: side(about('canvas-height')) ?? 1080,
    part: { selector, index },
  }))
}

/** The size that a page of Claude Design says it is made for. */
const sizeIn = (html: string) => {
  const [, w, h] = /"\$preview"\s*:\s*\{\s*"width"\s*:\s*(\d+)\s*,\s*"height"\s*:\s*(\d+)/.exec(html) ?? []
  return { w: side(w), h: side(h) }
}

const packedPart = (html: string, name: string): unknown => {
  const mark = `<script type="__bundler/${name}">`
  const from = html.indexOf(mark)
  if (from < 0) return undefined
  return parsed(html.slice(from + mark.length, html.indexOf('</script>', from)))
}

/** The files that a packed page has in itself. */
const packedFiles = async (html: string): Promise<[string, Blob][]> => {
  const manifest = packedPart(html, 'manifest')
  if (typeof manifest !== 'object' || manifest === null) return []
  return Promise.all(
    Object.entries(manifest).map(async ([id, one]: [string, unknown]): Promise<[string, Blob]> => {
      const raw = new Blob([Uint8Array.from(atob(text(field(one, 'data'))), (c) => c.charCodeAt(0))])
      const file = field(one, 'compressed') === true ? await unpack(raw, 'gzip') : raw
      return [id, new Blob([file], { type: text(field(one, 'mime')) })]
    }),
  )
}

const packedPage = async (html: string): Promise<WebPage> => {
  const named = list(packedPart(html, 'ext_resources')).map((one) => [text(field(one, 'id')), text(field(one, 'uuid'))])
  return { html: text(packedPart(html, 'template')), files: await packedFiles(html), named: Object.fromEntries(named) }
}

/** A page alone, or one that has other pages and files packed into it. */
const openPage = async (html: string, name: string): Promise<WebFile> => {
  const template = text(packedPart(html, 'template'))
  if (!template) {
    const slides = slidesOf(html, name)
    const screens = slides.length > 0 ? slides : [{ name: titleOf(name), path: name, on: true, ...sizeIn(html) }]
    return { screens, open: async () => ({ html, files: [], named: {} }) }
  }
  const inner = list(packedPart(html, 'page_order')).map(text)
  if (inner.length === 0) {
    const screens = [{ name: titleOf(name), path: name, on: true, ...sizeIn(template) }]
    return { screens, open: () => packedPage(html) }
  }
  const boards = [...new DOMParser().parseFromString(template, 'text/html').querySelectorAll('iframe')]
  const files = new Map(await packedFiles(html))
  const screens = inner.map((id, i) => {
    const board = boards.find((one) => one.getAttribute('src')?.endsWith(`#${id}`))
    return {
      name: board?.title || `Page ${i + 1}`,
      path: id,
      on: true,
      w: side(board?.getAttribute('width')),
      h: side(board?.getAttribute('height')),
    }
  })
  const open = async (path: string) => {
    const page = (await files.get(path)?.text()) ?? ''
    return packedPart(page, 'template') ? packedPage(page) : { html: page, files: [], named: {} }
  }
  return { screens, open }
}

const openZip = async (all: Packed[]): Promise<WebFile> => {
  const pages = all.filter(({ name }) => isPage(name) && isTheirs(name)).slice(0, MOST_SCREENS)
  const [only] = pages
  if (!only) throw new Error(NO_PAGE)
  const read = async (path: string) => (await all.find(({ name }) => name === path)?.open())?.text() ?? ''
  if (pages.length === 1) {
    const one = await openPage(await read(only.name), only.name)
    if (one.screens.length > 1) return one
  }
  const canvas = all
    .filter(({ name }) => /(^|\/)canvas\.json$/.test(name) && isTheirs(name))
    .toSorted((a, b) => a.name.length - b.name.length)[0]
  const home = canvas?.name.replace(/canvas\.json$/, '') ?? ''
  const boards = canvas ? list(field(parsed(await read(canvas.name)), 'artboards')) : []
  const placed = boards.slice(0, MOST_SCREENS).flatMap((board): Screen[] => {
    const path = home + text(field(board, 'file'))
    if (!pages.some(({ name }) => name === path)) return []
    return [
      {
        name: text(field(board, 'title')) || titleOf(path),
        path,
        on: true,
        w: side(field(board, 'w')),
        h: side(field(board, 'h')),
        x: number(field(board, 'x')),
        y: number(field(board, 'y')),
      },
    ]
  })
  const others = pages.filter(({ name }) => !placed.some(({ path }) => path === name))
  const loose = await Promise.all(
    others.map(async ({ name }) => ({
      name: titleOf(name),
      path: name,
      on: placed.length === 0,
      ...sizeIn(await read(name)),
    })),
  )
  const open = async (path: string): Promise<WebPage> => {
    const html = await read(path)
    if (packedPart(html, 'template')) return packedPage(html)
    const files = all
      .filter(({ name }) => name !== path && !/(^|\/)(__MACOSX|node_modules|\.git)\//.test(name))
      .map(async ({ name, open }): Promise<[string, Blob]> => {
        return [name, new Blob([await open()], { type: KINDS[endOf(name)] ?? '' })]
      })
    return { html, files: await Promise.all(files), named: {} }
  }
  return { screens: [...placed, ...loose], open }
}

const isZip = async (file: Blob) => (await file.slice(0, 2).text()) === 'PK'

export const openWeb = async (file: File): Promise<WebFile> => {
  if (await isZip(file)) return openZip(await unzip(file))
  if (file.size > 100_000_000) throw new Error('This file is too large to open here.')
  const html = await file.text()
  if (!/<[a-z!][^>]*>/i.test(html)) throw new Error(NO_PAGE)
  return openPage(html, file.name)
}

/** Whose file it is. A Figma file is a ZIP too, so what is in it tells which. */
export const sourceOf = async (file: File): Promise<'figma' | 'web' | undefined> => {
  if ((await file.slice(0, 4).text()) === 'fig-') return 'figma'
  if (await isZip(file)) {
    const all = await unzip(file)
    if (all.some(({ name }) => /(^|\/)canvas\.fig$|\.fig$/i.test(name))) return 'figma'
    if (all.some(({ name }) => isPage(name) && isTheirs(name))) return 'web'
    return /\.fig(\.zip)?$/i.test(file.name) ? 'figma' : undefined
  }
  return isPage(file.name) || file.type === 'text/html' ? 'web' : undefined
}
export const webName = (file: File) => file.name.replace(/(\.dc)?\.html?$|(-project)?\.zip$/i, '') || 'From the web'
