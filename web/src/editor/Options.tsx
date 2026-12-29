import { Check, Copy, Plus, ThumbsUp, X } from 'bloodicons/nodes'
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { NAME } from '../brand'
import { copyText, Face, Icon, Sheet, tell, tellWhy } from '../ui'
import { type Layer, placed } from './engine'
import { type Option, Pick } from './fields'
import { Runner } from './live'
import type { Studio } from './studio'

const counts: Option[] = [2, 3, 4].map((n) => ({ id: `${n}`, text: `${n} options` }))
const freedoms: (Option & { task: string })[] = [
  {
    id: 'layout',
    text: 'The layout',
    task: 'Change the structure: another order, another proportion of picture to text, another way through it. Keep the look and the words.',
  },
  {
    id: 'look',
    text: 'The look',
    task: 'Change the style: type, colour, density and shapes. Keep the structure and the words. Write fixed styles into the options, and leave the shared values as they are.',
  },
  {
    id: 'words',
    text: 'The words',
    task: 'Change the headline, the texts and the tone. Keep the layout and the look.',
  },
  {
    id: 'all',
    text: 'Everything',
    task: 'Start again from what the page has to do. Structure, style and words may all be different, and only the facts stay.',
  },
]
const hands: Option[] = [
  { id: 'agent', text: 'The agent here' },
  { id: 'own', text: 'My coding agent' },
  { id: 'copies', text: 'I do it, on copies' },
]

/** The frame that others are options of, and then these. */
export const optionsOf = (layers: Layer[], id: string): Layer[] => {
  const tops = layers.filter((l) => l.depth === 0).reverse()
  const first = tops.find((l) => l.id === id)?.option || id
  return [...tops.filter((l) => l.id === first), ...tops.filter((l) => l.option === first)]
}

/** Leads to the options of a frame, or to a sheet that makes some. */
export const openOptions = (s: Studio, id: string) =>
  s.choosing.set({ id, compare: optionsOf(s.layers.now, id).length > 1 })

/** A, B, C for the options, and nothing for the frame that they belong to. */
export const letterOf = (layers: Layer[], layer: Layer): string =>
  layer.option
    ? String.fromCharCode(
        64 +
          optionsOf(layers, layer.id)
            .filter((l) => l.option)
            .findIndex((l) => l.id === layer.id) +
          1,
      )
    : ''

const nameOf = (layers: Layer[], layer: Layer | undefined) => (layer && letterOf(layers, layer)) || 'Now'

/** Asks what the options of a frame may change, and who draws them. */
export function OptionsSheet(props: { s: Studio; id: string; toChat: () => void; close: () => void }) {
  const { s } = props
  const models = s.opened.models
  const ways = hands.filter((h) => (h.id === 'agent' ? models.length > 0 : h.id === 'copies' || s.stays))
  const [count, setCount] = createSignal('3')
  const [freedom, setFreedom] = createSignal('layout')
  const [way, setWay] = createSignal(ways[0]?.id ?? '')
  const [wish, setWish] = createSignal('')
  const title = () => s.layers.now.find((l) => l.id === props.id)?.title ?? ''
  const task = () =>
    [
      `Draw ${count()} options of the frame “${title()}” (${props.id}).`,
      freedoms.find((f) => f.id === freedom())?.task ?? '',
      wish().trim(),
    ]
      .filter(Boolean)
      .join(' ')
  const begin = async () => {
    if (way() === 'copies') {
      const made = s.engine('options', { id: props.id, count: Number(count()) })
      s.changed()
      s.drawNow()
      s.pick(made)
      props.close()
      return
    }
    if (way() === 'own') {
      copyText(
        `${task()}\n\nThe design is ${location.origin}/d/${s.file} in ${NAME}: use its MCP tools. Draw each option with option_of: ${props.id}.`,
        'Paste it into your agent. The options appear here.',
      )
      props.close()
      return
    }
    const kept = localStorage.getItem('model')
    try {
      s.pick([props.id])
      await s.ask(task(), models.find((m) => m.id === kept)?.id ?? models[0]?.id ?? '')
      props.toChat()
      props.close()
    } catch (error) {
      tellWhy(error)
    }
  }
  return (
    <Sheet title={`Options of ${title()}`} close={props.close}>
      <form
        class="stack"
        onSubmit={(e) => {
          e.preventDefault()
          begin()
        }}
      >
        <p class="hint">
          Different answers side by side. Then you compare them and keep one. This frame stays as it is.
        </p>
        <div class="label">
          How many
          <Pick title="How many" value={count()} options={counts} set={setCount} />
        </div>
        <div class="label">
          Who draws them
          <Pick title="Who draws them" value={way()} options={ways} set={setWay} />
        </div>
        <Show when={way() !== 'copies'}>
          <div class="label">
            What may be different
            <Pick title="What may be different" value={freedom()} options={freedoms} set={setFreedom} />
          </div>
          <textarea
            class="input"
            rows="3"
            aria-label="What you want to find out"
            placeholder="What do you want to find out? For example: one with the price first"
            value={wish()}
            onInput={(e) => setWish(e.currentTarget.value)}
          />
        </Show>
        <div class="row">
          <button type="submit" class="btn main">
            <Icon of={way() === 'own' ? Copy : Plus} />
            {way() === 'own' ? 'Copy the task' : way() === 'copies' ? 'Make the copies' : 'Draw the options'}
          </button>
        </div>
      </form>
    </Sheet>
  )
}

/** A frame as it plays, as wide as there is room. */
function Shown(props: { s: Studio; id: string; close: () => void }) {
  const { s } = props
  let room: HTMLDivElement | undefined
  let frame: HTMLIFrameElement | undefined
  let runner: Runner | undefined
  const fit = () => {
    const size = s.canvas.box(props.id)
    if (!room || !frame || !size) return
    const k = Math.min(1, room.clientWidth / size.w)
    frame.style.width = `${size.w}px`
    frame.style.height = `${size.h}px`
    frame.style.transform = `scale(${k})`
    frame.style.marginBottom = `${size.h * (k - 1)}px`
    frame.style.marginLeft = `${Math.max(0, (room.clientWidth - size.w * k) / 2)}px`
  }
  const ready = () => {
    const page = frame?.contentDocument
    if (!page?.defaultView) return
    runner?.end()
    runner = new Runner(page.defaultView, props.close)
    for (const live of page.querySelectorAll<HTMLIFrameElement>('iframe[srcdoc]')) {
      const code = live.srcdoc
      runner.run(live, () => ({ code, theme: s.dark.now ? 'dark' : 'light' }))
    }
    page.addEventListener('click', (e) => e.preventDefault())
    page.addEventListener('keydown', (e) => e.key === 'Escape' && props.close())
  }
  onSettled(() => {
    if (frame)
      frame.srcdoc = placed(
        s.engine('html', {
          ids: [props.id],
          title: 'Option',
          theme: s.dark.now ? 'dark' : '',
          use: 'play',
        }),
      )
    const watch = new ResizeObserver(fit)
    if (room) watch.observe(room)
    return () => {
      watch.disconnect()
      runner?.end()
    }
  })
  return (
    <div class="option-room" ref={room}>
      <iframe ref={frame} title="An option" onLoad={ready} />
    </div>
  )
}

/** The options of a frame side by side, to vote for and to choose from. */
export function Compare(props: { s: Studio; id: string; more: () => void; close: () => void }) {
  const { s } = props
  const all = createMemo(() => optionsOf(s.layers.see(), props.id))
  const [only, setOnly] = createSignal('')
  const shown = () => all().filter((l) => only() === '' || l.id === only())
  const votes = (id: string) => s.votes.see().filter((v) => v.node === id)
  const others = (id: string) => votes(id).reduce((all, v) => all + v.others, 0)
  const named = (id: string) => votes(id).filter((v) => v.user !== '')
  const mine = (id: string) => votes(id).some((v) => v.user === s.opened.me.id)
  const choose = (id: string) => {
    if (!s.engine('choose', { id })) return
    s.changed()
    s.drawNow()
    s.pick([id])
    tell('This one is the page now. The others are on the page “Set aside”.')
    props.close()
  }
  onSettled(() => {
    const keys = (e: KeyboardEvent) => e.key === 'Escape' && props.close()
    addEventListener('keydown', keys)
    return () => removeEventListener('keydown', keys)
  })
  return (
    <div class="play compare" role="dialog" aria-label="Compare the options">
      <div class="play-bar">
        <Show when={all().length > 2}>
          <fieldset class="choices" aria-label="Show">
            <For each={['', ...all().map((l) => l.id)]}>
              {(id, i) => (
                <button
                  type="button"
                  aria-pressed={only() === id ? 'true' : 'false'}
                  onClick={() => setOnly(only() === id ? '' : id)}
                >
                  {id === '' ? 'All' : nameOf(s.layers.see(), all()[i() - 1])}
                </button>
              )}
            </For>
          </fieldset>
        </Show>
        <Show when={s.may}>
          <button type="button" class="btn plain small" onClick={() => props.more()}>
            <Icon of={Plus} /> More options
          </button>
        </Show>
        <button type="button" class="btn plain icon small" aria-label="Stop comparing" onClick={() => props.close()}>
          <Icon of={X} />
        </button>
      </div>
      <div class="options" style={{ '--count': shown().length }}>
        <For each={shown()} keyed={(l) => l.id}>
          {(l) => (
            <section aria-label={l().title}>
              <header>
                <strong>{nameOf(s.layers.see(), l())}</strong>
                <span class="title">{l().title}</span>
              </header>
              <Shown s={s} id={l().id} close={props.close} />
              <footer>
                <Show when={s.stays || s.link}>
                  <button
                    type="button"
                    class={['btn plain small', { on: mine(l().id) }]}
                    aria-pressed={mine(l().id) ? 'true' : 'false'}
                    onClick={() => s.vote(l().id, !mine(l().id))}
                  >
                    <Icon of={ThumbsUp} /> {named(l().id).length + others(l().id) || 'Vote'}
                  </button>
                  <span class="voters">
                    <For each={named(l().id)} keyed={(v) => v.user}>
                      {(v) => <Face name={v().name} />}
                    </For>
                    <Show when={s.stays && others(l().id) > 0}>
                      <span class="by-link">{others(l().id)} by link</span>
                    </Show>
                  </span>
                </Show>
                <Show when={s.may}>
                  <button type="button" class="btn small" onClick={() => choose(l().id)}>
                    <Icon of={Check} /> {l().option ? 'Use this one' : 'Keep this one'}
                  </button>
                </Show>
              </footer>
            </section>
          )}
        </For>
      </div>
    </div>
  )
}
