import { Moon, Sun } from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { Icon } from '../ui'
import type { How } from './differ'
import type { CodeLink } from './engine'

/** A layer that has a line around it, and which one is picked when somebody presses there. */
export type Mark = { id: string; how: How; pick: string }
type Area = Mark & { x: number; y: number; w: number; h: number }
type Extent = { w: number; h: number }

/** The page that a picture has first, before it is known how large it is. */
const FIRST = { w: 1280, h: 800 }
const MOST_MARKS = 300
/** What has no width of its own is as wide as its words, as on the canvas. */
const FIT = '<style>:where(.dy > *){width:fit-content}</style>'

/** One of the pictures: how it looks, and what to say when there is none. */
export type Picture = { id: string; name: string; html: string; none: string; marks: Mark[] }

/** Finds a layer in a page. One that an instance shows has the ids of both. */
const findLayer = (page: Document, id: string) => {
  const exact = page.querySelector(`[data-id="${CSS.escape(id)}"]`)
  const parts = id.split('/')
  if (exact || parts.length < 2) return exact
  return page.querySelector(
    `[data-id^="${CSS.escape(parts[0] ?? '')}/"][data-id$="/${CSS.escape(parts.at(-1) ?? '')}"]`,
  )
}

/** A screen as a page without scripts, with lines around what is different. */
function Drawn(props: {
  picture: Picture
  scale: number
  picked: string
  pick: (id: string) => void
  size: (to: Extent) => void
}) {
  let frame: HTMLIFrameElement | undefined
  const [own, setOwn] = createSignal<Extent>()
  const [areas, setAreas] = createSignal<Area[]>([])
  const html = createMemo(() => props.picture.html.replace('<head>', `<head>${FIT}`))
  const measure = () => {
    const page = frame?.contentDocument
    const top = page?.querySelector('.dy > *')
    if (!page || !top) return
    const { width, height } = top.getBoundingClientRect()
    const size = { w: Math.max(1, Math.ceil(width)), h: Math.max(1, Math.ceil(height)) }
    setOwn(size)
    props.size(size)
    setAreas(
      props.picture.marks.slice(0, MOST_MARKS).flatMap((mark) => {
        const box = findLayer(page, mark.id)?.getBoundingClientRect()
        return box && box.width > 0 && box.height > 0
          ? [{ ...mark, x: box.x, y: box.y, w: box.width, h: box.height }]
          : []
      }),
    )
  }
  createEffect(
    () => props.picture.marks,
    () => own() && measure(),
  )
  createEffect(html, (now) => {
    setOwn(undefined)
    setAreas([])
    if (frame) frame.srcdoc = now
  })
  const ready = () => {
    measure()
    // Typefaces come after the page, and change where everything is.
    frame?.contentDocument?.fonts.ready.then(measure)
  }
  const size = () => own() ?? FIRST
  return (
    <div
      class="drawn"
      aria-busy={own() ? undefined : 'true'}
      style={{
        width: `${size().w * props.scale}px`,
        height: `${size().h * props.scale}px`,
        '--k': props.scale,
      }}
    >
      <iframe
        ref={frame}
        title={props.picture.name}
        tabindex="-1"
        sandbox="allow-same-origin"
        style={{ width: `${size().w}px`, height: `${size().h}px` }}
        onLoad={ready}
      />
      <For each={areas()}>
        {(a) => (
          <button
            type="button"
            tabindex="-1"
            aria-hidden="true"
            class={['mark', a.how, { on: a.pick === props.picked }]}
            data-mark={a.id}
            style={{ '--x': a.x, '--y': a.y, '--w': a.w, '--h': a.h }}
            onClick={() => props.pick(a.pick)}
          />
        )}
      </For>
      <Show when={!own()}>
        <i class="spin" />
      </Show>
    </div>
  )
}

/** Pictures of the same thing, side by side, or one above the other with a slider that says how much of each shows. */
export function Sides(props: {
  pictures: Picture[]
  over: boolean
  picked: string
  pick: (id: string) => void
  children?: (id: string) => Piece
}) {
  let box: HTMLDivElement | undefined
  const [sizes, setSizes] = createSignal<Record<string, Extent>>({})
  const [cut, setCut] = createSignal(50)
  const there = () => props.pictures.filter((p) => p.html !== '')
  const widest = () => Math.max(1, ...there().map((p) => sizes()[p.id]?.w ?? 1))
  const isOver = () => props.over && there().length > 1
  const [room, setRoom] = createSignal({ all: 0, gap: 0 })
  onSettled(() => {
    if (!box) return undefined
    const el = box
    const watcher = new ResizeObserver(([entry]) => {
      setRoom({ all: entry?.contentRect.width ?? 0, gap: Number.parseFloat(getComputedStyle(el).columnGap) || 0 })
    })
    watcher.observe(el)
    return () => watcher.disconnect()
  })
  const wide = () => {
    const { all, gap } = room()
    const count = isOver() ? 1 : props.pictures.length
    return (all - gap * (count - 1)) / count
  }
  const scale = () => (wide() > 0 && widest() > 1 ? Math.min(1, wide() / widest()) : 0.25)
  // What somebody picks comes into view, in each picture that has it.
  createEffect(
    () => [props.picked, sizes()] as const,
    ([picked]) => {
      const mark = picked && box?.querySelector('.mark.on')
      if (mark) mark.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    },
  )
  return (
    <div
      class={['sides', { layered: isOver() }]}
      ref={box}
      style={{ '--cut': `${cut()}%`, '--count': props.pictures.length, '--wide': `${widest() * scale()}px` }}
    >
      <Show when={isOver()}>
        <input
          type="range"
          class="cut"
          min="0"
          max="100"
          value={cut()}
          aria-label={`How much shows of “${props.pictures[0]?.name}”`}
          onInput={(e) => setCut(e.currentTarget.valueAsNumber)}
        />
      </Show>
      <For each={props.pictures} keyed={(p) => p.id}>
        {(p) => (
          <figure class="look-side" data-side={p().id}>
            <figcaption>{p().name}</figcaption>
            {props.children?.(p().id)}
            <Show when={p().html !== ''} fallback={p().none && <p class="not-there">{p().none}</p>}>
              <Drawn
                picture={p()}
                scale={scale()}
                picked={props.picked}
                pick={props.pick}
                size={(to) => setSizes((all) => ({ ...all, [p().id]: to }))}
              />
            </Show>
          </figure>
        )}
      </For>
    </div>
  )
}

const textOf = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent.trim()
const isColour = (value: string) => !value.includes('var(') && CSS.supports('color', value)

const wordsOfCode = ({ from, name, props = {}, text }: CodeLink) =>
  [
    `<${name}> from ${from}`,
    ...Object.entries(props).map(
      ([variant, set]) =>
        `${variant || 'always'}: ${Object.entries(set)
          .map((pair) => pair.join('='))
          .join(' ')}`,
    ),
    ...(text ? [`words in ${text}`] : []),
  ].join(', ')

/** A conflict comes from outside and is cut when it is long. */
const codeOf = (value: string) => {
  try {
    return wordsOfCode(JSON.parse(value))
  } catch {
    return value
  }
}

/** One value as people know it: a colour with its colour, a text without its markup. */
export function Value(props: { of: string; is: string }) {
  const key = () => props.of.split(/[./]/).at(-1) ?? ''
  const words = () => {
    const value = props.is
    if (value === '') return ['hidden', 'locked', 'component', 'backdrop'].includes(key()) ? 'no' : 'nothing'
    if (value === 'true') return 'yes'
    if (key() === 'stands_for') return codeOf(value)
    if (value.startsWith('<svg')) return 'a drawing'
    if (value.startsWith('data:')) return 'a picture'
    return key() === 'text' ? textOf(value) || 'a text without words' : value
  }
  return (
    <span class={['value-shown', { unset: props.is === '' }]}>
      <Show when={isColour(props.is)}>
        <i class="patch" style={{ '--colour': props.is }} />
      </Show>
      <Show when={key() === 'src' && props.is !== ''} fallback={<span class="value-words">{words()}</span>}>
        <img src={props.is} alt="What the layer shows" />
      </Show>
    </span>
  )
}

/** The arrows go through a list of buttons, and press the one that they come to. */
export const walkList = (e: KeyboardEvent & { currentTarget: HTMLElement }) => {
  const rows = [...e.currentTarget.querySelectorAll('button')]
  const at = rows.findIndex((row) => row.matches(':focus'))
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key]
  if (to === undefined) return
  e.preventDefault()
  const row = rows[Math.max(0, Math.min(rows.length - 1, to))]
  row?.focus()
  if (row?.classList.contains('change')) row.click()
}

/** Shows the design in light or in dark, and leaves the page as it is. */
export function InTheDark(props: { on: boolean; set: (on: boolean) => void }) {
  return (
    <button
      type="button"
      class="btn plain icon"
      title="Light or dark"
      aria-label="Light or dark"
      aria-pressed={props.on ? 'true' : 'false'}
      onClick={() => props.set(!props.on)}
    >
      <Show when={props.on} fallback={<Icon of={Moon} />}>
        <Icon of={Sun} />
      </Show>
    </button>
  )
}
