import { type Picture, post, Refused } from '../api'
import { at } from '../route'
import { type FigmaPage, type FigmaSent, heard } from './engine'
import type { Ask } from './figma-worker'
import { fonts, moreFonts } from './fonts'
import type { Studio } from './studio'

/** What the engine knows for the whole visit, for the next design that opens. Only the engine looks into it. */
let memory = ''

/** What reads Figma files is WebAssembly of its own, and comes when somebody needs it. */
let reader: Promise<WebAssembly.Module> | undefined
const getReader = () => {
  reader ??= WebAssembly.compileStreaming(fetch(at('/figma.wasm'))).catch(() => {
    reader = undefined
    throw new Error('The part that reads Figma files did not load. Look at your connection and try again.')
  })
  return reader
}

/** A Figma file that is open in a worker. It answers one question at a time. */
export class FigmaFile {
  private readonly worker = new Worker(new URL('./figma-worker.ts', import.meta.url), { type: 'module' })
  private last: Promise<unknown> = Promise.resolve()
  pages: FigmaPage[] = []

  static async open(data: Blob): Promise<FigmaFile> {
    const file = new FigmaFile()
    try {
      file.pages = heard(await file.ask({ open: data, code: await getReader() }))
      return file
    } catch (error) {
      file.close()
      throw error
    }
  }

  private ask(ask: Ask): Promise<Uint8Array<ArrayBuffer>> {
    const next = this.last.then(
      () =>
        new Promise<Uint8Array<ArrayBuffer>>((done, fail) => {
          const lost = () => fail(new Error('This file is too large to open here.'))
          this.worker.onmessage = ({ data }) => (data ? done(data) : lost())
          this.worker.onerror = lost
          this.worker.postMessage(ask)
        }),
    )
    this.last = next.catch(() => undefined)
    return next
  }

  /** Gives the layers of these pages to the engine of the design, which says what to ask about fonts. */
  async take(s: Studio, ids: string[]) {
    const layers = await this.ask({ method: 'figma', args: { ids } })
    const own = s.fonts.now.map((font) => font.family)
    s.engine('figma_start', { workspace: s.opened.card.workspace, fonts: [...fonts, ...moreFonts, ...own], memory })
    const held = s.engine('figma_hold', layers)
    if (held.trouble) throw new Error(held.trouble)
    return held
  }

  /** Sends one picture of the file to the workspace. */
  private async send(s: Studio, name: string): Promise<FigmaSent> {
    const picture = await this.ask({ method: 'figma_picture', args: { id: name } })
    if (picture.length === 0) return { name, status: 204 }
    try {
      return {
        name,
        status: 200,
        id: (await post<Picture>(`/workspaces/${s.opened.card.workspace}/pictures`, new Blob([picture]))).id,
      }
    } catch (error) {
      return error instanceof Refused
        ? { name, status: error.status, said: error.message }
        : { name, said: String(error) }
    }
  }

  /** Sends the pictures. The engine says which, how many at once, and when to wait. */
  async pictures(s: Studio, { turn, lines }: Held, said: (text: string) => void, stopped: () => boolean) {
    const line = async () => {
      let sent: FigmaSent = {}
      while (!stopped()) {
        const next = s.engine('figma_next', { turn, ...sent })
        if (!next.name) break
        said(next.said)
        if (next.wait) await new Promise((done) => setTimeout(done, next.wait))
        sent = await this.send(s, next.name)
      }
    }
    await Promise.all(Array.from({ length: lines }, line))
    memory = s.engine('figma_memory', null)
  }

  close() {
    this.worker.terminate()
  }
}
export type Held = Awaited<ReturnType<FigmaFile['take']>>

export const answerFonts = (s: Studio, { turn }: Held, google: boolean) => {
  s.engine('figma_fonts', { turn, google })
  memory = s.engine('figma_memory', null)
}

/** Has the engine put the layers into the design. */
export const placeLayers = (
  s: Studio,
  { turn }: Held,
  at: { parent?: string; before?: string; flows?: boolean } = {},
) => {
  const group = `figma ${s.fresh()}`
  const done = s.engine('figma_place', { turn, group, ...at })
  if (done.trouble) throw new Error(done.trouble)
  s.changed()
  return { ...done, group }
}

/** Reads the layers that Figma put on the clipboard. */
export const readCopied = async (s: Studio, html: string): Promise<Held> => {
  const file = await FigmaFile.open(new Blob([html]))
  try {
    return await file.take(
      s,
      file.pages.slice(0, 1).map((page) => page.id),
    )
  } finally {
    file.close()
  }
}
