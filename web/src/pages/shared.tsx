import { Columns2, Play as PlayIcon } from 'bloodicons/nodes'
import { createEffect, createSignal, onSettled, Show } from 'solid-js'
import { get, type Opened, why } from '../api'
import { showAll } from '../editor/commands'
import { Board } from '../editor/Editor'
import { Compare } from '../editor/Options'
import { Pages } from '../editor/Pages'
import { Play } from '../editor/Play'
import { Studio } from '../editor/studio'
import { Wait } from '../opening'
import { Icon } from '../ui'

/** A design that somebody shared by a link: to look at and to play, without an account. */
export function Shared(props: { link: string }) {
  const [studio, setStudio] = createSignal<Studio>()
  const [trouble, setTrouble] = createSignal('')
  const [playing, setPlaying] = createSignal(false)
  const [comparing, setComparing] = createSignal('')
  let begin: () => Promise<unknown> = () => Promise.resolve()
  onSettled(() => {
    let open: Studio | undefined
    const load = async () => {
      const { name, doc } = await get<{ name: string; doc: string }>(`/shared/${props.link}/doc`)
      const opened: Opened = {
        card: {
          id: '',
          workspace: '',
          name,
          system: '',
          rules: '',
          share: '',
          created: 0,
          updated: 0,
          trashed: 0,
          source: '',
          guard: 'off',
          screens: 0,
          seq: 0,
          pictured: -1,
        },
        role: 'viewer',
        doc,
        seq: 0,
        run: null,
        models: [],
        me: { id: 'you', email: '', name: 'You' },
      }
      const asked = new URLSearchParams(location.search)
      open = await Studio.show('', opened)
      open.link = props.link
      const page = open.engine('about', null).pages.find((p) => p.id === asked.get('page'))
      if (page) open.turnTo(page.id)
      document.title = name
      setStudio(open)
      if (asked.has('play')) requestAnimationFrame(() => setPlaying(true))
    }
    begin = () => load().catch((error) => setTrouble(why(error)))
    begin()
    return () => open?.end()
  })
  /** The address names the page that is open, so that it can be sent on. */
  createEffect(
    () => studio()?.about.see(),
    (about) => {
      if (!about?.page) return
      const to = new URL(location.href)
      if (about.page === about.pages[0]?.id) to.searchParams.delete('page')
      else to.searchParams.set('page', about.page)
      if (to.href !== location.href) history.replaceState(history.state, '', to)
    },
  )
  return (
    <Show when={studio()} keyed fallback={<Wait what="Opening the design" lost={trouble()} again={() => begin()} />}>
      {(s) => (
        <div class="bench bare">
          <header class="top">
            <div class="row">
              <img src="/icon.svg" alt="" width="28" height="28" />
              <strong>{s.opened.card.name}</strong>
            </div>
            <span />
            <div class="row end">
              <button type="button" class="btn plain small" onClick={() => showAll(s)}>
                Show everything
              </button>
              <Show when={s.layers.see().find((l) => l.option)?.option}>
                {(first) => (
                  <button
                    type="button"
                    class="btn small"
                    onClick={() => {
                      s.readVotes()
                      setComparing(first())
                    }}
                  >
                    <Icon of={Columns2} size={15} /> Compare options
                  </button>
                )}
              </Show>
              <button type="button" class="btn main" onClick={() => setPlaying(true)}>
                <Icon of={PlayIcon} size={15} /> Play
              </button>
            </div>
          </header>
          <Pages s={s} />
          <main class="middle">
            <Board s={s} onNote={() => undefined} openRemark={() => undefined} />
          </main>
          <Show when={playing()}>
            <Play s={s} first="" close={() => setPlaying(false)} />
          </Show>
          <Show when={comparing()} keyed>
            {(id) => <Compare s={s} id={id} more={() => undefined} close={() => setComparing('')} />}
          </Show>
        </div>
      )}
    </Show>
  )
}
