import { createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js'
import { why } from '../api'
import { Sheet, tell } from '../ui'
import { figmaName } from '../waiting'
import { showAll } from './commands'
import type { FigmaPage, FigmaTaken } from './engine'
import { answerFonts, bringIn, FigmaFile, strangeFonts } from './figfile'
import type { Studio } from './studio'

/** What a design holds, roughly: pages beyond this are not chosen at first. */
const MANY = 15_000

/** Asks what to do about fonts that nobody here has. */
function AskFonts(props: { fonts: string[]; done: () => void }) {
  const one = () => props.fonts.length === 1
  const answer = (google: boolean) => {
    answerFonts(props.fonts, google)
    props.done()
  }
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
        <button type="button" class="btn plain push" onClick={() => answer(false)}>
          Use Inter instead
        </button>
        <button type="button" class="btn main" onClick={() => answer(true)}>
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
            done={() => {
              const { go } = asked()
              props.s.strange.set(undefined)
              go()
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
  const [strange, setStrange] = createSignal<string[]>([])
  const [notes, setNotes] = createSignal<string[]>([])
  let file: FigmaFile | undefined
  let taken: FigmaTaken[] = []
  let gone = false
  const stopped = () => gone
  onCleanup(() => {
    gone = true
    file?.close()
  })

  const start = async () => {
    try {
      const open = await FigmaFile.open(source)
      if (gone) return open.close()
      file = open
      let layers = 0
      const first: string[] = []
      for (const page of open.pages) {
        layers += page.layers
        if (layers <= MANY || first.length === 0) first.push(page.id)
      }
      setChosen(first)
      setPages(open.pages)
    } catch (error) {
      setTrouble(why(error))
    }
    setDoing('')
  }
  start()

  const place = async () => {
    if (!file) return
    setStrange([])
    setDoing('Placing the layers')
    try {
      const said = await bringIn(s, file, taken, { said: setDoing, stopped })
      if (gone) return
      showAll(s)
      if (said.length > 0) setNotes(said)
      else {
        tell('Imported.')
        props.close()
      }
    } catch (error) {
      setTrouble(why(error))
    }
    setDoing('')
  }
  const take = async (e: SubmitEvent) => {
    e.preventDefault()
    const open = file
    if (!open) return
    setTrouble('')
    setDoing('Reading the layers')
    try {
      taken = []
      for (const id of open.pages.map((page) => page.id).filter((id) => chosen().includes(id)))
        taken.push(await open.take(id))
      const names = strangeFonts(s, taken)
      if (names.length === 0) return place()
      setStrange(names)
    } catch (error) {
      setTrouble(why(error))
    }
    setDoing('')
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
        <Match when={strange().length > 0}>
          <AskFonts fonts={strange()} done={place} />
        </Match>
        <Match when={pages()}>
          {(all) => (
            <form class="stack" onSubmit={take}>
              <p class="hint">
                Each page becomes a page of this design. Components stay components, and their copies become plain
                layers.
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
