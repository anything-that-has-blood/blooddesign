import { ArrowUp, Check, Eraser, LibraryBig, Paperclip, Square, TriangleAlert, Undo2, X } from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { type AgentTurn, keepPicture, type Message, type Part, post, remove, type Skill } from '../api'
import { DEMO } from '../brand'
import { Act, colorOf, Icon, Trouble, tellWhy, useWork } from '../ui'
import { choose, loadShelf, rulesOf, search, unchoose } from './skills'
import { joined, partsOf, type Studio } from './studio'

const ideas = [
  'A landing page for a small coffee roaster, warm and quiet',
  'A dashboard for energy use at home, with a dark look',
  'Three screens of a phone app that plans running routes',
]
/** What to offer when nothing was picked before. */
const usual = ['polish', 'order', 'dark', 'phone']

const tools: Record<string, string> = {
  read_design: 'Read the design',
  draw: 'Created layers',
  draw_live: 'Created a live frame',
  edit_live: 'Updated a live frame',
  edit_nodes: 'Updated styles',
  move_nodes: 'Moved layers',
  duplicate_nodes: 'Duplicated layers',
  delete_nodes: 'Deleted layers',
  combine_shapes: 'Combined shapes',
  find_nodes: 'Searched layers',
  edit_pages: 'Updated pages',
  set_values: 'Updated values',
  make_component: 'Created a component',
  look: 'Checked the preview',
  get_code: 'Read the code',
  get_selection: 'Read the selection',
  comment: 'Added a comment',
  list_comments: 'Read the comments',
  add_image: 'Added an image',
  import_figma: 'Asked for a Figma file',
  get_design_system: 'Read the design system',
  save_version: 'Saved a version',
  list_skills: 'Looked in the library',
  get_principles: 'Read the design principles',
  check: 'Checked the design',
  get_skill: 'Read a skill',
  choose_option: 'Put an option in place',
  save_skill: 'Kept a skill',
  use_look: 'Changed the look',
  use_rules: 'Changed the rules',
}

const manages = (s: Studio) => s.opened.role === 'owner' || s.opened.role === 'admin'

export function Chat(props: { s: Studio; toLibrary: () => void; connect?: () => void }) {
  const { s } = props
  const models = s.opened.models
  const kept = localStorage.getItem('model')
  const [model, setModel] = createSignal(models.find((m) => m.id === kept)?.id ?? models[0]?.id ?? '')
  const text = s.draft.see
  const setText = s.draft.set
  const [at, setAt] = createSignal(0)
  const [sending, setSending] = createSignal(false)
  const talk = useWork()
  const [pictures, setPictures] = createSignal<string[]>([])
  let box: HTMLDivElement | undefined
  let area: HTMLTextAreaElement | undefined
  let stick = true

  const busy = () => s.live.see() !== null
  const follow = () => {
    if (stick && box) box.scrollTop = box.scrollHeight
  }
  createEffect(
    () => [s.live.see(), s.messages.see()],
    () => {
      requestAnimationFrame(follow)
    },
  )

  if (s.may && models.length > 0 && s.shelf.now.length === 0) loadShelf(s)
  const skill = (id: string) => s.shelf.see().find((k) => k.id === id)
  const chosen = () => s.chosen.see().flatMap((id) => skill(id) ?? [])
  /** What the agent goes by in this design, in few words. */
  const goesBy = () => {
    const rules = rulesOf(s).length
    const look = skill(s.card.see().system)?.name
    return [look, rules > 0 && `${rules} ${rules === 1 ? 'rule' : 'rules'}`].filter(Boolean).join(' and ')
  }
  /** The changes that the agent made for an answer: those after the question before it. */
  const turnOf = (m: Message): AgentTurn | undefined => {
    if (!s.may || m.role === 'user') return undefined
    const all = s.messages.see()
    const from = all.slice(0, all.indexOf(m)).findLast((o) => o.role === 'user')?.at ?? 0
    return s.turns.see().find((t) => t.run && t.began >= from && t.ended <= m.at)
  }
  /** What often comes after the skills of the last message. */
  const offers = createMemo(() => {
    const last = s.messages.see().findLast((m) => m.role === 'user')
    const names = last ? partsOf(last.parts).filter((p) => p.t === 'skill') : []
    const next = names.flatMap((p) => s.shelf.see().find((k) => k.name === p.v)?.next ?? [])
    return [...new Set(next.length > 0 ? next : usual)].flatMap((id) => skill(id) ?? []).slice(0, 4)
  })
  /** The skills that fit to what is written after a slash. */
  const slash = createMemo(() => {
    const asked = text().match(/(?:^|\s)\/([\w -]{0,24})$/)?.[1]
    if (asked === undefined) return []
    return search(
      s.shelf.see().filter((k) => k.kind === 'move' || k.kind === 'piece'),
      asked,
    ).slice(0, 7)
  })
  const takeSlash = (k: Skill | undefined) => {
    if (!k) return
    choose(s, k)
    setText(text().replace(/\/[\w -]*$/, ''))
    setAt(0)
    area?.focus()
  }
  /** Steps through the list under the slash. Gives whether it had something to do with this key. */
  const stepSlash = (key: string): boolean => {
    const all = slash()
    if (all.length === 0) return false
    if (key === 'ArrowDown' || key === 'ArrowUp')
      setAt((at() + (key === 'ArrowDown' ? 1 : all.length - 1)) % all.length)
    else if (key === 'Enter' || key === 'Tab') takeSlash(all[at()] ?? all[0])
    else if (key === 'Escape') setText(text().replace(/\/[\w -]*$/, ''))
    else return false
    return true
  }

  const send = async () => {
    const words = text().trim()
    if ((words === '' && s.chosen.now.length === 0) || busy() || sending()) return
    setSending(true)
    stick = true
    const more = pictures().map((src) => `\n\nPicture that I attached: ${src}`)
    try {
      await s.ask(words + more.join(''), model())
      setText('')
      s.chosen.set([])
      setPictures([])
    } catch (error) {
      tellWhy(error)
    }
    setSending(false)
  }
  const attach = (files: File[]) => {
    for (const file of files)
      keepPicture(s.opened.card.workspace, file).then((src) => setPictures((all) => [...all, src]), tellWhy)
  }

  return (
    <div class="chat">
      <div
        class="talk"
        ref={box}
        onScroll={(e) => {
          const { scrollTop, scrollHeight, clientHeight } = e.currentTarget
          stick = scrollHeight - scrollTop - clientHeight < 60
        }}
      >
        <Show when={s.messages.see().length === 0 && !busy()}>
          <div class="start">
            <h3>What shall we design?</h3>
            <p class="hint">
              The agent draws on this canvas, with the same layers that you edit. Pick something first to talk about
              just that.
            </p>
            <Show when={models.length > 0 && s.may}>
              <For each={ideas}>
                {(idea) => (
                  <button
                    type="button"
                    onClick={() => {
                      setText(idea)
                      area?.focus()
                    }}
                  >
                    {idea}
                  </button>
                )}
              </For>
            </Show>
          </div>
        </Show>
        <For each={s.messages.see()} keyed={(m) => m.id}>
          {(m) => <Said message={m()} turn={turnOf(m())} s={s} idle={!busy()} />}
        </For>
        <Show when={s.live.see()}>
          {(live) => (
            <div class="said agent">
              <span class="by">Agent</span>
              <Parts parts={live().parts} live />
              <p class="working">
                <i /> Working
              </p>
            </div>
          )}
        </Show>
      </div>
      <Show
        when={models.length > 0}
        fallback={
          <div class="no-model stack-tight">
            <h3>
              {s.stays
                ? 'Connect an AI model'
                : props.connect
                  ? 'Let your own agent draw here'
                  : DEMO
                    ? 'The agent is not in the demo'
                    : 'The agent needs an account'}
            </h3>
            <p class="hint">
              {props.connect
                ? 'Claude Code, Codex and others can work on this canvas while you watch. With an account you bring any model.'
                : !s.stays
                  ? `${DEMO ? 'On your own computer' : 'With an account'} you bring any model, and it draws on this canvas with you.`
                  : manages(s)
                    ? 'Use a key of your own, or connect the coding agent that you have.'
                    : 'This workspace has no model yet. An admin of the workspace can add one.'}
            </p>
            <Show when={props.connect}>
              <button type="button" class="btn main" onClick={() => props.connect?.()}>
                Connect your agent
              </button>
            </Show>
            <Show when={s.stays && manages(s)}>
              <a class="btn main" href={`/w/${s.opened.card.workspace}/models`}>
                Add model
              </a>
            </Show>
            <Show when={s.stays}>
              <a class="btn" href={`/w/${s.opened.card.workspace}/agents`}>
                Connect through MCP
              </a>
            </Show>
          </div>
        }
      >
        <Show when={text() === '' && chosen().length === 0 && !busy() && s.may && s.layers.see().length > 0}>
          <div class="quick">
            <For each={offers()} keyed={(k) => k.id}>
              {(k) => (
                <button
                  type="button"
                  title={k().about}
                  onClick={() => {
                    choose(s, k())
                    area?.focus()
                  }}
                >
                  {k().name}
                </button>
              )}
            </For>
          </div>
        </Show>
        <form
          class="ask"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <Show when={s.picked.see().length > 0}>
            <p class="about">
              About{' '}
              {s.picked.see().length === 1
                ? (s.layers.see().find((l) => l.id === s.picked.see()[0])?.title ?? 'this')
                : `${s.picked.see().length} things`}
            </p>
          </Show>
          <Show when={chosen().length > 0}>
            <div class="chosen">
              <For each={chosen()} keyed={(k) => k.id}>
                {(k) => (
                  <button type="button" title={k().about} onClick={() => unchoose(s, k().id)}>
                    {k().name} <Icon of={X} size={12} />
                  </button>
                )}
              </For>
            </div>
          </Show>
          <Show when={pictures().length > 0}>
            <div class="attached">
              <For each={pictures()}>
                {(src) => (
                  <button
                    type="button"
                    aria-label="Take this picture away"
                    onClick={() => setPictures((all) => all.filter((p) => p !== src))}
                  >
                    <img src={src} alt="" />
                  </button>
                )}
              </For>
            </div>
          </Show>
          <Show when={slash().length > 0}>
            <div class="slash" id="slash" role="listbox" aria-label="Skills">
              <For each={slash()} keyed={(k) => k.id}>
                {(k, i) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={i() === at() ? 'true' : 'false'}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => takeSlash(k())}
                  >
                    <strong>{k().name}</strong> <span>{k().about}</span>
                  </button>
                )}
              </For>
            </div>
          </Show>
          <textarea
            ref={area}
            rows="3"
            aria-label="What the agent should do"
            placeholder={
              s.may ? 'Describe a design or a change, or type / for skills' : 'You can only look at this design'
            }
            disabled={!s.may}
            value={text()}
            onInput={(e) => {
              setText(e.currentTarget.value)
              setAt(0)
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (stepSlash(e.key)) {
                e.preventDefault()
                return
              }
              if (e.key === 'Backspace' && text() === '') s.chosen.set(s.chosen.now.slice(0, -1))
              if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
              e.preventDefault()
              send()
            }}
            onPaste={(e) => {
              const files = [...(e.clipboardData?.files ?? [])]
              if (files.length === 0) return
              e.preventDefault()
              attach(files)
            }}
          />
          <Show when={goesBy()}>
            <button type="button" class="goes-by" onClick={() => props.toLibrary()}>
              Goes by {goesBy()}
            </button>
          </Show>
          <div class="row">
            <select
              aria-label="Model"
              value={model()}
              onChange={(e) => {
                setModel(e.currentTarget.value)
                localStorage.setItem('model', e.currentTarget.value)
              }}
            >
              <For each={models}>
                {(m) => (
                  <option value={m.id} selected={m.id === model()}>
                    {m.name}
                  </option>
                )}
              </For>
            </select>
            <button
              type="button"
              class="btn plain icon small"
              aria-label="Open the library"
              title="Moves, pieces, looks and rules"
              onClick={() => props.toLibrary()}
            >
              <Icon of={LibraryBig} size={15} />
            </button>
            <label class="btn plain icon small" title="Attach a picture">
              <Icon of={Paperclip} size={15} />
              <input
                type="file"
                hidden
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => attach([...(e.currentTarget.files ?? [])])}
              />
            </label>
            <Show when={s.messages.see().length > 0 && s.may && !busy()}>
              <Act
                of={talk}
                what="clear"
                class="btn plain icon small"
                only
                icon={Eraser}
                text="Start a new talk"
                now="Forgetting the talk"
                sure="Forget this talk? The design stays as it is."
                do={() => remove(`/files/${s.file}/chat`).then(() => s.readChat())}
              />
            </Show>
            <Show
              when={busy()}
              fallback={
                <button
                  type="submit"
                  class="btn main icon small push"
                  aria-label="Send"
                  disabled={(text().trim() === '' && chosen().length === 0) || sending() || !s.may}
                >
                  <Show when={sending()} fallback={<Icon of={ArrowUp} size={16} />}>
                    <i class="spin" />
                  </Show>
                </button>
              }
            >
              <Act
                of={talk}
                what="stop"
                class="btn small push"
                icon={Square}
                text="Stop"
                now="Stopping"
                do={() => post(`/files/${s.file}/chat/stop`)}
              />
            </Show>
          </div>
          <Trouble of={talk} />
        </form>
      </Show>
    </div>
  )
}

function Said(props: { message: Message; turn: AgentTurn | undefined; s: Studio; idle: boolean }) {
  const work = useWork()
  const parts = createMemo(() => joined(partsOf(props.message.parts)))
  return (
    <div class={props.message.role === 'user' ? 'said user' : 'said agent'}>
      <Show when={props.message.role === 'user'} fallback={<span class="by">Agent</span>}>
        <span class="by" style={{ color: `color-mix(in oklab, ${colorOf(props.message.author)} 65%, var(--ink))` }}>
          {props.message.author}
        </span>
      </Show>
      <Parts parts={parts()} />
      <Show when={props.turn}>
        {(turn) => (
          <div class="row">
            <Act
              of={work}
              class="btn small"
              icon={Undo2}
              text="Undo changes"
              now="Undoing"
              disabled={!props.idle}
              do={() => props.s.takeBack(turn())}
            />
            <Trouble of={work} />
          </div>
        )}
      </Show>
    </div>
  )
}

type Bit = { t: 'text' | 'trouble' | 'skill'; v: string } | { t: 'tools'; all: string[] }

/** What was said, with the work between two texts in one line. */
const bitsOf = (parts: Part[]): Bit[] => {
  const out: Bit[] = []
  for (const part of parts) {
    const last = out.at(-1)
    const name = tools[part.v.split(' ')[0] ?? ''] ?? part.v
    if (part.t === 'miss') {
      if (last?.t === 'tools') last.all.push(`${last.all.pop()}, but it did not work`)
    } else if (part.t !== 'tool') out.push({ t: part.t, v: part.v })
    else if (last?.t === 'tools') last.all.push(name)
    else out.push({ t: 'tools', all: [name] })
  }
  return out
}

function Parts(props: { parts: Part[]; live?: boolean }) {
  const bits = createMemo(() => bitsOf(props.parts))
  return (
    <For each={bits()} keyed={false}>
      {(bit, i) => {
        const text = () => {
          const b = bit()
          return b.t === 'text' ? b.v : ''
        }
        const trouble = () => {
          const b = bit()
          return b.t === 'trouble' ? b.v : ''
        }
        const skill = () => {
          const b = bit()
          return b.t === 'skill' ? b.v : ''
        }
        const did = () => {
          const b = bit()
          return b.t === 'tools' ? b.all : []
        }
        return (
          <>
            <Show when={text()}>
              <Words text={text()} />
            </Show>
            <Show when={skill()}>
              <span class="with">{skill()}</span>
            </Show>
            <Show when={did().length === 1}>
              <p class="did">
                <Icon of={Check} size={13} /> {did()[0]}
              </p>
            </Show>
            <Show when={did().length > 1}>
              <details class="did-many">
                <summary>
                  <Icon of={Check} size={13} />{' '}
                  {props.live && i === bits().length - 1 ? did().at(-1) : `${did().length} actions`}
                </summary>
                <ol>
                  <For each={did()}>{(name) => <li>{name}</li>}</For>
                </ol>
              </details>
            </Show>
            <Show when={trouble()}>
              <p class="trouble">
                <Icon of={TriangleAlert} size={14} /> {trouble()}
              </p>
            </Show>
          </>
        )
      }}
    </For>
  )
}

/** The little Markdown that models write: paragraphs, lists, headings, bold, code and links. It never becomes HTML. */
function Words(props: { text: string }) {
  const blocks = createMemo(() => props.text.split(/\n{2,}/).filter((b) => b.trim() !== ''))
  return (
    <For each={blocks()} keyed={false}>
      {(block) => <Block text={block()} />}
    </For>
  )
}

function Block(props: { text: string }): Piece {
  const lines = () => props.text.split('\n').filter((l) => l.trim() !== '')
  const listed = () => lines().every((l) => /^\s*([-*]|\d+\.)\s/.test(l))
  return (
    <Show when={listed()} fallback={<p>{inline(props.text.replace(/^#+\s*(.*)$/gm, '**$1**'))}</p>}>
      <ul>
        <For each={lines()}>{(l) => <li>{inline(l.replace(/^\s*([-*]|\d+\.)\s/, ''))}</li>}</For>
      </ul>
    </Show>
  )
}

const inline = (text: string): Piece[] =>
  text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((bit) => {
    if (bit.startsWith('**') && bit.length > 4) return <strong>{bit.slice(2, -2)}</strong>
    if (bit.startsWith('`') && bit.length > 2) return <code>{bit.slice(1, -1)}</code>
    return bit
  })
