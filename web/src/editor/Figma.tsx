import { createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js'
import { why } from '../api'
import { track } from '../insights'
import { Sheet, tell } from '../ui'
import { figmaName } from '../waiting'
import { showAll } from './commands'
import type { FigmaPage } from './engine'
import { answerFonts, FigmaFile, type Held, placeLayers } from './figfile'
import type { Studio } from './studio'

/** Asks what to do about fonts that nobody here has. */
export function AskFonts(props: { fonts: string[]; done: (google: boolean) => void }) {
  const one = () => props.fonts.length === 1
  return (
    <div class="stack">
      <p>
        {one() ? 'This font is' : 'These fonts are'} not in your workspace: <strong>{props.fonts.join(', ')}</strong>
      </p>
      <p class="hint">
        Google Fonts may have {one() ? 'it' : 'them'}. The browser of everyone who opens the design then asks Google by
        name. You can also add the font files later.
      </p>
      <div class="row">
        <button type="button" class="btn plain push" onClick={() => props.done(false)}>
          Use Inter instead
        </button>
        <button type="button" class="btn main" onClick={() => props.done(true)}>
          Ask Google Fonts
        </button>
      </div>
    </div>
  )
}

/** The same question for layers that somebody pasted. Without an answer nothing is pasted. */
export function FontsSheet(props: { s: Studio }) {
  return (
    <Show when={props.s.strange.see()}>
      {(asked) => (
        <Sheet title="Paste from Figma" close={() => props.s.strange.set(undefined)}>
          <AskFonts
            fonts={asked().fonts}
            done={(google) => {
              const { go } = asked()
              props.s.strange.set(undefined)
              go(google)
            }}
          />
        </Sheet>
      )}
    </Show>
  )
}

/** Imports pages of a Figma file: which ones, what to do about unknown fonts, and what looks different. */
export function FigmaSheet(props: { s: Studio; file: File; close: () => void }) {
  const { s, file: source } = props
  const [pages, setPages] = createSignal<FigmaPage[]>()
  const [chosen, setChosen] = createSignal<string[]>([])
  const [doing, setDoing] = createSignal('Reading the file')
  const [trouble, setTrouble] = createSignal('')
  const [strange, setStrange] = createSignal<Held>()
  const [notes, setNotes] = createSignal<string[]>([])
  let file: FigmaFile | undefined
  let gone = false
  const stopped = () => gone
  onCleanup(() => {
    gone = true
    file?.close()
  })

  /** Does one part of the import. When it fails, it says why. */
  const work = async (what: string, run: () => Promise<void>) => {
    setTrouble('')
    setDoing(what)
    await run().catch((error) => setTrouble(why(error)))
    setDoing('')
  }

  work('Reading the file', async () => {
    const open = await FigmaFile.open(source)
    if (gone) return open.close()
    file = open
    setChosen(open.pages.filter((page) => page.on).map((page) => page.id))
    setPages(open.pages)
  })

  const bring = (open: FigmaFile, held: Held) =>
    work('Placing the layers', async () => {
      await open.pictures(s, held, setDoing, stopped)
      if (gone) return
      const { ids, notes } = placeLayers(s, held)
      s.turnTo(ids[0] ?? '')
      track('import figma', { pages: ids.length })
      showAll(s)
      if (notes.length > 0) return void setNotes(notes)
      tell('Imported.')
      props.close()
    })
  const take = (e: SubmitEvent) => {
    e.preventDefault()
    const open = file
    if (!open) return
    work('Reading the layers', async () => {
      const ids = open.pages.map((page) => page.id).filter((id) => chosen().includes(id))
      const held = await open.take(s, ids)
      if (held.fonts.length > 0) setStrange(held)
      else await bring(open, held)
    })
  }
  const answered = (held: Held, google: boolean) => {
    answerFonts(s, held, google)
    setStrange(undefined)
    if (file) bring(file, held)
  }

  return (
    <Sheet title={`Import ${figmaName(source)}`} close={props.close}>
      <Switch>
        <Match when={trouble() && !pages()}>
          <p role="alert">{trouble()}</p>
        </Match>
        <Match when={doing()}>
          <p class="hint" role="status">
            {doing()}
          </p>
        </Match>
        <Match when={notes().length > 0}>
          <div class="stack">
            <p>The import is done. This looks different from Figma:</p>
            <ul class="differs">
              <For each={notes()}>{(note) => <li>{note}</li>}</For>
            </ul>
            <div class="row">
              <button type="button" class="btn main push" onClick={props.close}>
                Done
              </button>
            </div>
          </div>
        </Match>
        <Match when={strange()}>
          {(held) => <AskFonts fonts={held().fonts} done={(google) => answered(held(), google)} />}
        </Match>
        <Match when={pages()}>
          {(all) => (
            <form class="stack" onSubmit={take}>
              <p class="hint">
                Each page becomes a page of this design. Components stay components, and their copies stay linked to
                them.
              </p>
              <div class="screens">
                <div class="stack">
                  <For each={all()}>
                    {(page) => (
                      <label class="row">
                        <input
                          type="checkbox"
                          checked={chosen().includes(page.id)}
                          onChange={(e) => {
                            const on = e.currentTarget.checked
                            setChosen((ids) => (on ? [...ids, page.id] : ids.filter((id) => id !== page.id)))
                          }}
                        />
                        <span>{page.name}</span>
                        <span class="hint">
                          {page.layers.toLocaleString()} {page.layers === 1 ? 'layer' : 'layers'}
                        </span>
                      </label>
                    )}
                  </For>
                </div>
              </div>
              <Show when={trouble()}>
                <p class="trouble" role="alert">
                  {trouble()}
                </p>
              </Show>
              <div class="row">
                <button type="submit" class="btn main push" disabled={chosen().length === 0}>
                  Import
                </button>
              </div>
            </form>
          )}
        </Match>
      </Switch>
    </Sheet>
  )
}
