import { type Picture, post, Refused } from '../api'
import { track } from '../insights'
import { code, type FigmaPage, type FigmaTaken } from './engine'
import type { Ask } from './figma-worker'
import { fonts, moreFonts } from './fonts'
import type { Studio } from './studio'

const known = new Set([
  ...fonts,
  ...moreFonts,
  'Arial',
  'Helvetica',
  'Georgia',
  'Times New Roman',
  'Courier New',
  'Verdana',
])
/** Where the pictures of Figma files are that this visit kept, by workspace. The clipboard has only their names. */
const keptBefore = new Map<string, Map<string, string>>()
/** What somebody said about fonts during this visit: whether Google may be asked for them. */
const answered = new Map<string, boolean>()

/** A Figma file that is open in a worker. It answers one question at a time. */
export class FigmaFile {
  private readonly worker = new Worker(new URL('./figma-worker.ts', import.meta.url), { type: 'module' })
  private last: Promise<unknown> = Promise.resolve()
  pages: FigmaPage[] = []

  static async open(data: Blob): Promise<FigmaFile> {
    const file = new FigmaFile()
    try {
      file.pages = (await file.ask<FigmaPage[]>({ open: data, code: await code })) ?? []
      if (file.pages.length === 0) throw new Error('This file has no layers.')
      return file
    } catch (error) {
      file.close()
      throw error
    }
  }

  private ask<T>(ask: Ask): Promise<T | null> {
    const next = this.last.then(
      () =>
        new Promise<T | null>((done, fail) => {
          this.worker.onmessage = ({ data }) => (data?.error ? fail(new Error(data.error)) : done(data))
          this.worker.onerror = () => fail(new Error('This file could not be read.'))
          this.worker.postMessage(ask)
        }),
    )
    this.last = next.catch(() => undefined)
    return next
  }

  async take(id: string): Promise<FigmaTaken> {
    const taken = await this.ask<FigmaTaken>({ method: 'figma', id })
    if (!taken) throw new Error('This page could not be read.')
    return taken
  }

  picture(id: string) {
    return this.ask<{ name: string; data: string }>({ method: 'figma_picture', id })
  }

  close() {
    this.worker.terminate()
  }
}

/** The fonts of these pages that neither we nor the workspace have, and that nobody was asked about yet. */
export const strangeFonts = (s: Studio, taken: FigmaTaken[]) =>
  [...new Set(taken.flatMap((page) => page.fonts))]
    .filter((name) => !known.has(name) && !answered.has(name) && !s.fonts.now.some((font) => font.family === name))
    .sort()
export const answerFonts = (names: string[], google: boolean) => {
  for (const name of names) answered.set(name, google)
}

const nowhere = { parent: '', before: '', flows: false }

/** Has the engine put what was taken into the design. */
export const placed = (s: Studio, taken: FigmaTaken[], place: typeof nowhere & { group: string }) => {
  const mine = new Set(s.fonts.now.map((font) => font.family))
  const done = s.engine('place_figma', {
    taken,
    pictures: Object.fromEntries(keptBefore.get(s.opened.card.workspace) ?? []),
    fonts: Object.fromEntries([...answered].filter(([name]) => !mine.has(name))),
    ...place,
  })
  s.changed()
  return done
}

/** Keeps a picture. A file may have more of them than the server takes at once, so this waits when it is asked to. */
const keep = async (workspace: string, picture: { name: string; data: string }, stopped: () => boolean) => {
  for (;;) {
    try {
      return `/assets/${(await post<Picture>(`/workspaces/${workspace}/pictures`, picture)).id}`
    } catch (error) {
      if (!(error instanceof Refused) || error.status !== 429 || stopped()) throw error
      await new Promise((done) => setTimeout(done, 2000))
    }
  }
}

type Watch = { said: (text: string) => void; stopped: () => boolean }

/** Keeps the pictures in the workspace, four at a time. Gives why some are missing, when there is no room for them. */
const keepAll = async (s: Studio, file: FigmaFile, names: string[], { said, stopped }: Watch) => {
  const { workspace } = s.opened.card
  const kept = keptBefore.get(workspace) ?? new Map<string, string>()
  keptBefore.set(workspace, kept)
  const left = names.filter((name) => !kept.has(name))
  let done = names.length - left.length
  let full = ''
  const work = async () => {
    for (let name = left.pop(); name && !stopped() && !full; name = left.pop()) {
      const picture = await file.picture(name)
      try {
        if (picture) kept.set(name, await keep(workspace, picture, stopped))
      } catch (error) {
        if (!(error instanceof Refused) || error.status !== 422) throw error
        full = error.message
      }
      done += 1
      said(`Picture ${done} of ${names.length}`)
    }
  }
  await Promise.all([work(), work(), work(), work()])
  return full
}

/** Puts pages of a Figma file into the design, in one step, and says what looks different here. */
export const bringIn = async (s: Studio, file: FigmaFile, taken: FigmaTaken[], watch: Watch) => {
  const full = await keepAll(s, file, [...new Set(taken.flatMap((page) => page.pictures))], watch)
  if (watch.stopped()) return []
  const { ids, notes, trouble } = placed(s, taken, { ...nowhere, group: `figma ${s.fresh()}` })
  if (trouble) throw new Error(`${trouble} Choose fewer pages.`)
  s.turnTo(ids[0] ?? '')
  track('import figma', { pages: ids.length })
  return full ? [full, ...notes] : notes
}

/** Reads the layers that Figma put on the clipboard. */
export const readCopied = async (html: string): Promise<FigmaTaken> => {
  const file = await FigmaFile.open(new Blob([html]))
  try {
    return await file.take(file.pages[0]?.id ?? '')
  } finally {
    file.close()
  }
}
