import { Check, Trash2 } from 'lucide'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { ago, post, type Remark, remove } from '../api'
import { Face, Icon, tellWhy } from '../ui'
import type { Point } from './canvas'
import type { Studio } from './studio'

export type Fresh = { at: Point; node: string }

/** Where a thread is: at its node, wherever that has gone, or where it was put on the page. */
export const spotOf = (s: Studio, r: { node: string; x: number; y: number }): Point | undefined => {
  if (!r.node) return { x: r.x, y: r.y }
  const box = s.canvas.box(r.node)
  return box && { x: box.x + r.x, y: box.y + r.y }
}

export const heads = (all: Remark[]) => all.filter((r) => r.thread === r.id || r.thread === '')

const say = (s: Studio, about: { thread: string; node: string; x: number; y: number }, body: string) =>
  post(`/files/${s.file}/comments`, { ...about, body }).then(() => s.readRemarks())

function Writing(props: { hint: string; act: string; send: (body: string) => Promise<unknown>; first?: boolean }) {
  const [text, setText] = createSignal('')
  const send = () => {
    if (text().trim() !== '') props.send(text().trim()).then(() => setText(''), tellWhy)
  }
  return (
    <div class="stack-tight">
      <textarea
        class="input"
        rows="2"
        ref={(el) => {
          if (props.first) requestAnimationFrame(() => el.focus({ preventScroll: true }))
        }}
        aria-label={props.hint}
        placeholder={props.hint}
        value={text()}
        onInput={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
          e.preventDefault()
          send()
        }}
      />
      <button type="button" class="btn main small" disabled={text().trim() === ''} onClick={send}>
        {props.act}
      </button>
    </div>
  )
}

export function NewRemark(props: { s: Studio; fresh: Fresh; close: () => void }) {
  const { s } = props
  const box = props.fresh.node ? s.canvas.box(props.fresh.node) : undefined
  const { at, node } = props.fresh
  return (
    <div class="live-note note" style={{ '--x': at.x, '--y': at.y }}>
      <div class="bubble">
        <Writing
          first
          hint="Write a comment"
          act="Comment"
          send={(body) =>
            say(s, { thread: '', node: box ? node : '', x: at.x - (box?.x ?? 0), y: at.y - (box?.y ?? 0) }, body).then(
              props.close,
            )
          }
        />
      </div>
    </div>
  )
}

export function Remarks(props: { s: Studio; open: string; show: (id: string) => void }) {
  const { s } = props
  const [done, setDone] = createSignal(false)
  const threads = createMemo(() =>
    heads(s.remarks.see())
      .filter((r) => r.resolved === done())
      .reverse(),
  )
  const go = (r: Remark) => {
    props.show(r.id)
    const at = spotOf(s, r)
    if (at) s.canvas.reveal({ ...at, w: 1, h: 1, turn: 0 })
    s.draw()
  }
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
            : 'There are no comments. Press C, then click on the canvas. Agents read comments too.'}
        </p>
      </Show>
      <ul>
        <For each={threads()} keyed={(r) => r.id}>
          {(r) => (
            <li class={props.open === r().id ? 'on' : ''}>
              <button type="button" class="opener" onClick={() => go(r())}>
                <Face name={r().author} />
                <span class="name">
                  <strong>{r().author}</strong>
                  <span class="hint">{ago(r().at)}</span>
                </span>
              </button>
              <p>{r().body}</p>
              <Show when={props.open === r().id}>
                <Thread s={s} head={r()} />
              </Show>
              <Show when={props.open !== r().id && answers(s, r().id).length > 0}>
                <p class="hint">
                  {answers(s, r().id).length === 1 ? '1 reply' : `${answers(s, r().id).length} replies`}
                </p>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}

const answers = (s: Studio, id: string) => s.remarks.see().filter((r) => r.thread === id && r.id !== id)

function Thread(props: { s: Studio; head: Remark }) {
  const { s } = props
  const path = (id: string) => `/files/${s.file}/comments/${id}`
  const mine = () => props.head.author_id === s.opened.me.id
  return (
    <>
      <For each={answers(s, props.head.id)}>
        {(r) => (
          <div class="answer">
            <strong>{r.author}</strong> <span class="hint">{ago(r.at)}</span>
            <p>{r.body}</p>
          </div>
        )}
      </For>
      <Writing
        hint="Write a reply"
        act="Reply"
        send={(body) =>
          say(s, { thread: props.head.id, node: props.head.node, x: props.head.x, y: props.head.y }, body)
        }
      />
      <div class="row">
        <button
          type="button"
          class="btn small"
          onClick={() =>
            post(`${path(props.head.id)}/resolve`, { on: !props.head.resolved }).then(() => s.readRemarks(), tellWhy)
          }
        >
          <Icon of={Check} size={14} /> {props.head.resolved ? 'Reopen' : 'Resolve'}
        </button>
        <Show when={mine()}>
          <button
            type="button"
            class="btn plain icon small push"
            aria-label="Delete"
            onClick={() => remove(path(props.head.id)).then(() => s.readRemarks(), tellWhy)}
          >
            <Icon of={Trash2} size={14} />
          </button>
        </Show>
      </div>
    </>
  )
}
