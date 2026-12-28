import { createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js'
import { why } from '../api'
import { track } from '../insights'
import { Sheet, tell } from '../ui'
import { openWeb, type Screen, type WebFile, webName } from '../webfile'
import { showAll } from './commands'
import type { Repeats } from './engine'
import { AskFonts } from './Figma'
import { inWords } from './Repeats'
import type { Studio } from './studio'
import { WebBring } from './webread'

/** Imports web pages: which ones, what to do about unknown fonts, and what a design cannot hold. */
export function WebSheet(props: { s: Studio; file: File; close: () => void }) {
  const { s, file: source } = props
  const [file, setFile] = createSignal<WebFile>()
  const [chosen, setChosen] = createSignal<Screen[]>([])
  const [doing, setDoing] = createSignal('Reading the file')
  const [trouble, setTrouble] = createSignal('')
  const [strange, setStrange] = createSignal<WebBring>()
  const [done, setDone] = createSignal<{ notes: string[]; repeats: Repeats }>()
  let bring: WebBring | undefined
  let gone = false
  onCleanup(() => {
    gone = true
    bring?.close()
  })

  /** Does one part of the import. When it fails, it says why. */
  const work = async (what: string, run: () => Promise<void>) => {
    setTrouble('')
    setDoing(what)
    await run().catch((error) => setTrouble(why(error)))
    setDoing('')
  }

  const start = (open: WebFile, screens: Screen[]) =>
    work('Reading the pages', async () => {
      const now = new WebBring(s, open, screens)
      bring = now
      await now.read(setDoing)
      if (gone) return
      if (now.fonts.length > 0) setStrange(now)
      else await finish(now, false)
    })
  const finish = async (now: WebBring, google: boolean) => {
    await now.pictures(setDoing)
    if (gone) return
    const { ids, notes } = now.place(google)
    if (ids.length === 0) throw new Error('These pages show nothing that a design can hold.')
    track('import web', { pages: ids.length })
    s.pick(ids)
    showAll(s)
    const repeats = s.engine('repeats', null)
    if (notes.length > 0 || inWords(repeats)) return void setDone({ notes, repeats })
    tell('Imported.')
    props.close()
  }

  work('Reading the file', async () => {
    const open = await openWeb(source)
    if (gone) return
    setFile(open)
    setChosen(open.screens.filter((one) => one.on))
    if (open.screens.length === 1) await start(open, open.screens)
  })

  const take = (e: SubmitEvent) => {
    e.preventDefault()
    const open = file()
    if (open)
      start(
        open,
        open.screens.filter((one) => chosen().includes(one)),
      )
  }
  const answered = (now: WebBring, google: boolean) => {
    setStrange(undefined)
    work('Placing the layers', () => finish(now, google))
  }

  return (
    <Sheet title={`Import ${webName(source)}`} close={props.close}>
      <Switch>
        <Match when={trouble() && (file()?.screens.length ?? 0) < 2}>
          <p role="alert">{trouble()}</p>
        </Match>
        <Match when={doing()}>
          <p class="hint" role="status">
            {doing()}
          </p>
        </Match>
        <Match when={done()}>
          {(now) => (
            <div class="stack">
              <Show when={now().notes.length > 0} fallback={<p>The import is done.</p>}>
                <p>The import is done. A design cannot hold this, so it was left out:</p>
                <ul class="differs">
                  <For each={now().notes}>{(note) => <li>{note}</li>}</For>
                </ul>
              </Show>
              <Show when={inWords(now().repeats)}>
                {(words) => (
                  <p>
                    Used three times or more, but without a name: {words()}. With a name, you change them once and all
                    follow.
                  </p>
                )}
              </Show>
              <div class="row">
                <Show when={inWords(now().repeats)}>
                  <button
                    type="button"
                    class="btn"
                    onClick={() => {
                      props.close()
                      s.naming.set(true)
                    }}
                  >
                    Name what repeats
                  </button>
                </Show>
                <button type="button" class="btn main push" onClick={props.close}>
                  Done
                </button>
              </div>
            </div>
          )}
        </Match>
        <Match when={strange()}>
          {(now) => <AskFonts fonts={now().fonts} done={(google) => answered(now(), google)} />}
        </Match>
        <Match when={file()}>
          {(open) => (
            <form class="stack" onSubmit={take}>
              <p class="hint">
                Each page becomes a screen of this design, as it looks when it is open. What its scripts do stays
                behind.
              </p>
              <div class="screens">
                <div class="stack">
                  <For each={open().screens}>
                    {(screen) => (
                      <label class="row">
                        <input
                          type="checkbox"
                          checked={chosen().includes(screen)}
                          onChange={(e) => {
                            const on = e.currentTarget.checked
                            setChosen((all) => (on ? [...all, screen] : all.filter((one) => one !== screen)))
                          }}
                        />
                        <span>{screen.name}</span>
                        <Show when={screen.w && screen.h}>
                          <span class="hint">
                            {screen.w} × {screen.h}
                          </span>
                        </Show>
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
