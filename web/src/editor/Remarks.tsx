import { List, MessageCircle, X } from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { ago, post, type Remark, remove, why as whyOf } from '../api'
import { Doing, Face, Icon } from '../ui'
import { type Box, clamp, type Point } from './canvas'
import type { Studio } from './studio'

/** A place where somebody is about to comment. */
export type Fresh = { at: Point; node: string; page: string }

/** Where a thread is: at its node, wherever that has gone, or where it was put on the page. */
export const spotOf = (s: Studio, r: { node: string; page: string; x: number; y: number }): Point | undefined => {
  if (!r.node) return isAboutAll(r) || (r.page && r.page !== s.about.now.page) ? undefined : { x: r.x, y: r.y }
  const box = s.canvas.box(r.node)
  return box && { x: box.x + clamp(r.x, 0, box.w), y: box.y + clamp(r.y, 0, box.h) }
}

/** Agents can say something about the design as a whole. */
const isAboutAll = (r: { node: string; page: string; x: number; y: number }) =>
  !r.node && !r.page && r.x === 0 && r.y === 0

/** Where the card of a comment stands: right of its layer, so that it does not cover it, or of the pin when the layer is wide. */
export const besideOf = (s: Studio, at: Point, node: string): Point => {
  const box = node ? s.canvas.box(node) : undefined
  const edge = box ? box.x + box.w : at.x
  return { x: (edge - at.x) * s.canvas.view.z < 420 ? Math.max(edge, at.x) : at.x, y: at.y }
}

/** Who resolved a thread, and when. Older ones only know that it is. */
const resolvedWords = (r: Remark) =>
  r.resolved_by ? `Resolved by ${r.resolved_by}, ${ago(r.resolved_at)}` : 'Resolved'

export const heads = (all: Remark[]) => all.filter((r) => r.thread === r.id || r.thread === '')

type Its = { node: string; page: string; x: number; y: number }

/** The page and the words for where comments are, or that their layer is gone. */
const placesOf = (s: Studio, all: Its[]) => {
  const ids = [...new Set(all.flatMap((r) => (r.node ? [r.node] : [])))]
  const found = new Map(ids.length > 0 ? s.engine('whereabouts', { ids }).map((w) => [w.id, w]) : [])
  const names = new Map(s.about.see().pages.map((p) => [p.id, p.name]))
  return all.map((r) => {
    const its = found.get(r.node)
    if (r.node && !its) return { page: '', gone: true, words: 'Its layer was deleted' }
    if (isAboutAll(r)) return { page: '', gone: false, words: 'The whole design' }
    const page = its?.page ?? r.page
    const name = names.get(page) ?? ''
    if (!its && page && !name) return { page: '', gone: true, words: 'Its page was deleted' }
    const words = its ? [name, its.screen, its.title] : [name, 'Canvas']
    return { page, gone: false, words: words.filter((w) => w !== '').join(' › ') }
  })
}
const placeOf = (s: Studio, r: Its) => placesOf(s, [r])[0] ?? { page: '', gone: true, words: '' }

/** Whether the canvas is too small for a card beside a pin. Then it stands at the top, where no keyboard covers it. */
export const isTight = (s: Studio) => s.canvas.size.width < 560

/** Moves the view so that a place and its card show, and no further than that. */
const makeRoom = (s: Studio, at: Point, card: HTMLElement) => {
  const { width, height, top, left } = s.canvas.size
  const { x, y, z } = s.canvas.view
  const now = { x: at.x * z + x, y: at.y * z + y }
  // Its own size, because the card is a little smaller while it opens.
  const { left: from, top: over } = card.getBoundingClientRect()
  const its = { right: from + card.offsetWidth, top: over, bottom: over + card.offsetHeight, height: card.offsetHeight }
  const move = { x: 0, y: 0 }
  if (isTight(s)) {
    // The keyboard of a phone lies on the page and makes nothing smaller.
    const seen = Math.min(height, (visualViewport?.height ?? innerHeight) - top)
    const least = Math.min(its.height + 50, Math.max(40, seen - 20))
    move.x = clamp(now.x, 30, Math.max(30, width - 40)) - now.x
    move.y = clamp(now.y, least, Math.max(least, seen - 20)) - now.y
  } else {
    // The bar at the top of the canvas stays free. When there is no room for both, the card counts.
    move.x = Math.min(Math.max(0, 30 - now.x), width - 10 - (its.right - left))
    if (now.x > width) move.x = Math.min(move.x, width - 40 - now.x)
    move.y = Math.max(Math.min(0, height - 10 - (its.bottom - top)), 60 - (its.top - top))
  }
  if (move.x === 0 && move.y === 0) return
  s.canvas.look({ x: x + move.x, y: y + move.y, z })
  s.draw()
}

/** Goes to a comment, on whatever page it is. */
export const goTo = (s: Studio, r: Remark) => {
  const { page, gone } = placeOf(s, r)
  if (gone) return
  s.follow('')
  if (page && page !== s.about.now.page) s.turnTo(page)
  const at = spotOf(s, r)
  if (!at) return
  const { width, height } = s.canvas.size
  const { view } = s.canvas
  const now = { x: at.x * view.z + view.x, y: at.y * view.z + view.y }
  const isSeen = now.x > 0 && now.y > 0 && now.x < width && now.y < height
  // From far away nobody can read what it is about.
  const isLegible = view.z >= 0.3 && view.z <= 3
  if (isSeen && isLegible) return
  const top: Box | undefined = r.node ? s.canvas.box(s.canvas.chain(r.node)[0] ?? '') : undefined
  const z = isLegible ? view.z : clamp(top ? (width - 40) / top.w : 1, 0.4, 1)
  s.canvas.look({ x: width / 2 - at.x * z, y: height / 2 - at.y * z, z })
  s.draw()
}

/** Something that takes a moment: what goes on, and why it did not work. */
const createWork = () => {
  const [busy, setBusy] = createSignal('')
  const [why, setWhy] = createSignal('')
  const run = async (name: string, work: () => Promise<unknown>) => {
    if (busy()) return
    setBusy(name)
    setWhy('')
    try {
      await work()
    } catch (error) {
      setWhy(whyOf(error))
    }
    setBusy('')
  }
  return { busy, why, run }
}

/** A field, and one row of buttons of the same size. `more` are those that stand before the one that sends. */
function Writing(props: {
  hint: string
  act: string
  send: (body: string) => Promise<unknown>
  first?: boolean
  why?: string
  more: () => Piece
}) {
  const [text, setText] = createSignal('')
  const work = createWork()
  let field: HTMLTextAreaElement | undefined
  onSettled(() => {
    if (props.first) field?.focus({ preventScroll: true })
  })
  const send = () => {
    const body = text().trim()
    if (body) work.run('send', () => props.send(body).then(() => setText('')))
  }
  return (
    <>
      <textarea
        class="input"
        rows="2"
        ref={(el) => {
          field = el
        }}
        aria-label={props.hint}
        placeholder={props.hint}
        value={text()}
        readonly={work.busy() !== ''}
        onInput={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') return
          e.stopPropagation()
          if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
          e.preventDefault()
          send()
        }}
      />
      <Show when={work.why() || props.why}>
        <p class="trouble" role="alert">
          {work.why() || props.why}
        </p>
      </Show>
      <div class="remark-acts">
        {props.more()}
        <button type="button" class="btn main" disabled={text().trim() === '' || work.busy() !== ''} onClick={send}>
          <Doing busy={work.busy() !== ''} text={props.act} now="Sending" />
        </button>
      </div>
    </>
  )
}

const say = async (
  s: Studio,
  about: { thread: string; page: string; node: string; x: number; y: number },
  body: string,
) => {
  const made = await post<Remark>(`/files/${s.file}/comments`, { ...about, body })
  s.keepRemark(made)
  return made
}

/** The open thread, or a new one, with the place that it is about. */
export function RemarkCard(props: {
  s: Studio
  fresh?: Fresh | undefined
  open: string
  show: (id: string) => void
  close: () => void
}) {
  const { s } = props
  const head = () => s.remarks.see().find((r) => r.id === props.open)
  const about = createMemo(() => {
    s.layers.see()
    const it = props.fresh ? { ...props.fresh, ...props.fresh.at } : head()
    return it ? placeOf(s, it).words : ''
  })
  let card: HTMLDivElement | undefined
  const place = () => {
    const r = s.remarks.now.find((one) => one.id === props.open)
    const at = props.fresh?.at ?? (r && spotOf(s, r))
    s.canvas.settle()
    if (at && card) makeRoom(s, at, card)
  }
  // One frame later the card has its size, and so has the canvas when a panel closed.
  createEffect(
    () => [props.fresh, props.open],
    () => {
      const soon = requestAnimationFrame(place)
      return () => cancelAnimationFrame(soon)
    },
  )
  onSettled(() => {
    visualViewport?.addEventListener('resize', place)
    return () => visualViewport?.removeEventListener('resize', place)
  })
  const start = async (body: string) => {
    const { fresh } = props
    if (!fresh) return
    const box = fresh.node ? s.canvas.box(fresh.node) : undefined
    const at = { x: fresh.at.x - (box?.x ?? 0), y: fresh.at.y - (box?.y ?? 0) }
    const made = await say(s, { thread: '', page: box ? '' : fresh.page, node: box ? fresh.node : '', ...at }, body)
    props.show(made.id)
  }
  return (
    <div
      class="bubble"
      ref={card}
      role="dialog"
      aria-label="Comment"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        props.close()
        s.canvas.stage.focus({ preventScroll: true })
      }}
    >
      <header>
        <p class="spot" title={about()}>
          {about()}
        </p>
        <button type="button" class="btn plain icon" aria-label="Close" onClick={() => props.close()}>
          <Icon of={X} />
        </button>
      </header>
      <Show when={props.fresh}>
        <Writing
          first
          hint="Write a comment"
          act="Comment"
          send={start}
          more={() => (
            <button type="button" class="btn" onClick={() => props.close()}>
              Cancel
            </button>
          )}
        />
      </Show>
      <Show when={props.fresh ? undefined : head()?.id} keyed>
        {(id) => <Thread s={s} id={id} close={props.close} />}
      </Show>
    </div>
  )
}

/** What one does while commenting: nothing can be changed, and a tap is about what is there. */
export function RemarkBar(props: { s: Studio; list: () => void; done: () => void }) {
  const { s } = props
  const count = () => heads(s.remarks.see()).filter((r) => !r.resolved).length
  return (
    <div class="remark-bar" role="toolbar" aria-label="Comments">
      <span class="now">
        <Icon of={MessageCircle} size={15} /> {matchMedia('(hover: none)').matches ? 'Tap' : 'Click'} anything to
        comment
      </span>
      <button
        type="button"
        class="btn plain all"
        aria-label={`All comments, ${count()} open`}
        onClick={() => props.list()}
      >
        <Icon of={List} size={15} /> {count()}
      </button>
      <button type="button" class="btn" onClick={() => props.done()}>
        Done
      </button>
    </div>
  )
}

/** All threads, each with the place that it is about. */
export function Remarks(props: { s: Studio; open: string; show: (id: string) => void }) {
  const { s } = props
  const [done, setDone] = createSignal(false)
  const threads = createMemo(() => {
    // Layers get other names and other places.
    s.layers.see()
    const some = heads(s.remarks.see())
      .filter((r) => r.resolved === done())
      .reverse()
    const places = placesOf(s, some)
    const replies = new Map<string, number>()
    for (const r of s.remarks.see()) if (r.thread !== r.id) replies.set(r.thread, (replies.get(r.thread) ?? 0) + 1)
    return some.map((r, i) => ({ ...r, place: places[i], replies: replies.get(r.id) ?? 0 }))
  })
  return (
    <div class="remarks">
      <header class="row">
        <h3>{done() ? 'Resolved' : 'Open'}</h3>
        <button type="button" class="btn plain small push" onClick={() => setDone(!done())}>
          {done() ? 'Show open' : 'Show resolved'}
        </button>
      </header>
      <Show when={threads().length === 0}>
        <p class="hint">
          {done()
            ? 'Nothing is resolved yet.'
            : 'There are no comments. Choose something on the canvas to write the first one. Agents read comments too.'}
        </p>
      </Show>
      <ul>
        <For each={threads()} keyed={(r) => r.id}>
          {(r) => (
            <li class={props.open === r().id ? 'on' : ''}>
              <button
                type="button"
                class="opener"
                aria-current={props.open === r().id ? 'true' : undefined}
                onClick={() => props.show(r().id)}
              >
                <Face name={r().author} />
                <span class="name">
                  <strong>{r().author}</strong>
                  <span class="hint">{ago(r().at)}</span>
                </span>
                <span class={r().place?.gone ? 'spot gone' : 'spot'}>{r().place?.words}</span>
                <span class="words">{r().body}</span>
                <Show when={r().replies > 0}>
                  <span class="hint">{r().replies === 1 ? '1 reply' : `${r().replies} replies`}</span>
                </Show>
                <Show when={r().resolved}>
                  <span class="hint">{resolvedWords(r())}</span>
                </Show>
              </button>
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}

function Thread(props: { s: Studio; id: string; close: () => void }) {
  const { s } = props
  const head = () => s.remarks.see().find((r) => r.id === props.id)
  const work = createWork()
  const path = (id: string) => `/files/${s.file}/comments/${id}`
  const mine = () => head()?.author_id === s.opened.me.id
  const resolve = () =>
    work.run('resolve', async () => {
      const r = s.remarks.now.find((one) => one.id === props.id)
      if (!r) return
      await post(`${path(r.id)}/resolve`, { on: !r.resolved })
      const now = r.resolved
        ? { resolved: false, resolved_by: '', resolved_at: 0 }
        : { resolved: true, resolved_by: s.opened.me.name, resolved_at: Date.now() }
      s.remarks.set(s.remarks.now.map((one) => (one.thread === r.id ? { ...one, ...now } : one)))
      if (!r.resolved) props.close()
    })
  const drop = () =>
    work.run('delete', async () => {
      const { id } = props
      await remove(path(id))
      s.remarks.set(s.remarks.now.filter((one) => one.thread !== id && one.id !== id))
      props.close()
    })
  return (
    <>
      <div class="talked">
        <For each={s.remarks.see().filter((r) => r.id === props.id || r.thread === props.id)} keyed={(r) => r.id}>
          {(r) => (
            <div>
              <header>
                <strong>{r().author}</strong>
                <span class="hint">{ago(r().at)}</span>
              </header>
              <p>{r().body}</p>
            </div>
          )}
        </For>
        <Show when={head()?.resolved ? head() : undefined}>{(r) => <p class="hint">{resolvedWords(r())}</p>}</Show>
      </div>
      <Writing
        hint="Write a reply"
        act="Reply"
        send={async (body) => {
          const { node = '', page = '', x = 0, y = 0 } = head() ?? {}
          await say(s, { thread: props.id, page, node, x, y }, body)
        }}
        why={work.why()}
        more={() => (
          <>
            <Show when={mine()}>
              <button type="button" class="btn danger" disabled={work.busy() !== ''} onClick={drop}>
                <Doing busy={work.busy() === 'delete'} text="Delete" now="Deleting" />
              </button>
            </Show>
            <button type="button" class="btn" disabled={work.busy() !== ''} onClick={resolve}>
              <Doing
                busy={work.busy() === 'resolve'}
                text={head()?.resolved ? 'Reopen' : 'Resolve'}
                now={head()?.resolved ? 'Opening' : 'Resolving'}
              />
            </button>
          </>
        )}
      />
    </>
  )
}
