import { ChevronDown, Copy, FileUp, PenLine, Plus, Search } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { post, remove, type Skill } from '../api'
import { Act, copyText, during, Icon, menuUnder, Sheet, Trouble, tell, tellWhy, useWork } from '../ui'
import { Components } from './Components'
import { fontLink } from './engine'
import {
  choose,
  dropLook,
  flipRule,
  hasAgent,
  kinds,
  loadShelf,
  readSkillFile,
  rulesOf,
  search,
  useLook,
} from './skills'
import type { Studio } from './studio'

type Draft = Pick<Skill, 'id' | 'kind' | 'name' | 'about' | 'text'>

/** What to pick instead of writing it again: moves, pieces, looks and rules. */
export function Library(props: { s: Studio; toAgent: () => void }) {
  const { s } = props
  const [kind, setKind] = createSignal<Skill['kind'] | 'part'>(s.stays ? 'part' : 'move')
  const [words, setWords] = createSignal('')
  const [open, setOpen] = createSignal('')
  const [draft, setDraft] = createSignal<Draft>()
  let file: HTMLInputElement | undefined
  if (s.shelf.now.length === 0) loadShelf(s)

  const found = createMemo(() => search(s.shelf.see(), words()))
  const shown = createMemo(() => found().filter((k) => words().trim() !== '' || k.kind === kind()))
  const groups = createMemo(() => {
    const out = new Map<string, Skill[]>()
    const all = words().trim() !== ''
    for (const k of shown()) {
      const name = all ? (kinds.find((it) => it.id === k.kind)?.text ?? '') : k.group
      out.set(name, [...(out.get(name) ?? []), k])
    }
    return [...out].map(([name, skills]) => ({ name, skills }))
  })
  const about = () => kinds.find((k) => k.id === kind())
  const kindToWrite = (): Skill['kind'] => {
    const now = kind()
    return now === 'look' || now === 'part' ? 'move' : now
  }

  const take = (k: Skill) => {
    if (k.kind === 'look') useLook(s, k)
    else if (k.kind === 'rule') flipRule(s, k.id)
    else if (choose(s, k)) props.toAgent()
  }
  const read = async (from: File | undefined) => {
    if (from) setDraft({ id: '', kind: kindToWrite(), ...readSkillFile(await from.text()) })
  }
  const drop = (k: Skill) =>
    confirm(`Delete “${k.name}” from the library of this workspace?`) &&
    during(
      'Deleting',
      remove(`/workspaces/${s.opened.card.workspace}/skills/${k.id}`).then(() => loadShelf(s)),
    )

  return (
    <div class="library">
      <div class="library-head">
        <label class="find">
          <Icon of={Search} size={14} />
          <input
            type="search"
            placeholder="Search the library"
            aria-label="Search the library"
            value={words()}
            onInput={(e) => setWords(e.currentTarget.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>
        <Show when={s.stays && s.may}>
          <button
            type="button"
            class="btn plain icon small"
            aria-label="Add a skill of your own"
            title="Add a skill of your own"
            onClick={(e) =>
              menuUnder(e, [
                {
                  text: 'Write a skill',
                  icon: PenLine,
                  do: () => setDraft({ id: '', kind: kindToWrite(), name: '', about: '', text: '' }),
                },
                { text: 'Open a SKILL.md', icon: FileUp, do: () => file?.click() },
              ])
            }
          >
            <Icon of={Plus} size={16} />
          </button>
          <input
            ref={file}
            type="file"
            hidden
            accept=".md,.txt,text/markdown,text/plain"
            onChange={(e) => {
              read(e.currentTarget.files?.[0]).catch(tellWhy)
              e.currentTarget.value = ''
            }}
          />
        </Show>
      </div>
      <Show when={words().trim() === ''}>
        <div class="kinds">
          <button type="button" aria-pressed={kind() === 'part' ? 'true' : 'false'} onClick={() => setKind('part')}>
            Components
          </button>
          <For each={kinds}>
            {(k) => (
              <button type="button" aria-pressed={kind() === k.id ? 'true' : 'false'} onClick={() => setKind(k.id)}>
                {k.text}
              </button>
            )}
          </For>
        </div>
      </Show>
      <div class="shelf">
        <Show when={words().trim() === '' && kind() === 'part'}>
          <Components s={s} />
        </Show>
        <Show when={words().trim() === '' && kind() !== 'part'}>
          <p class="hint">{about()?.hint}</p>
        </Show>
        <Show when={words().trim() !== '' && shown().length === 0 && s.shelf.see().length > 0}>
          <p class="hint">Nothing in the library fits “{words()}”.</p>
        </Show>
        <For each={groups()} keyed={(g) => g.name}>
          {(group) => (
            <section>
              <h3>{group().name}</h3>
              <For each={group().skills} keyed={(k) => k.id}>
                {(k) => (
                  <Show
                    when={k().kind === 'look'}
                    fallback={
                      <Entry
                        s={s}
                        skill={k()}
                        open={open() === k().id}
                        turn={() => setOpen(open() === k().id ? '' : k().id)}
                        take={() => take(k())}
                        edit={() => setDraft({ ...k(), id: k().own ? k().id : '' })}
                        drop={() => drop(k())}
                      />
                    }
                  >
                    <LookCard s={s} skill={k()} take={() => take(k())} />
                  </Show>
                )}
              </For>
            </section>
          )}
        </For>
      </div>
      <Show when={draft()} keyed>
        {(d) => <SkillSheet s={s} draft={d} close={() => setDraft(undefined)} />}
      </Show>
    </div>
  )
}

function Entry(props: {
  s: Studio
  skill: Skill
  open: boolean
  turn: () => void
  take: () => void
  edit: () => void
  drop: () => void
}) {
  const { s } = props
  const isRule = () => props.skill.kind === 'rule'
  const on = () => (isRule() ? rulesOf(s).includes(props.skill.id) : s.chosen.see().includes(props.skill.id))
  return (
    <article class="skill" data-on={on() ? '' : undefined}>
      <div class="skill-row">
        <button
          type="button"
          class={isRule() ? 'skill-take a-rule' : 'skill-take'}
          aria-pressed={on() ? 'true' : 'false'}
          disabled={isRule() && !(s.stays && s.may)}
          onClick={() => props.take()}
        >
          <strong>{props.skill.name}</strong>
          <span>{props.skill.about}</span>
          <Show when={isRule() && s.stays}>
            <i class="switch" />
          </Show>
        </button>
        <button
          type="button"
          class="btn plain icon small"
          aria-label={`Read ${props.skill.name}`}
          aria-expanded={props.open ? 'true' : 'false'}
          onClick={() => props.turn()}
        >
          <Icon of={ChevronDown} size={14} />
        </button>
      </div>
      <Show when={props.open}>
        <div class="skill-text">
          <p>{props.skill.text}</p>
          <div class="row wrap">
            <button type="button" class="btn small" onClick={() => copyText(props.skill.text)}>
              <Icon of={Copy} size={13} /> Copy
            </button>
            <Show when={s.stays && s.may}>
              <button type="button" class="btn small" onClick={() => props.edit()}>
                {props.skill.own ? 'Edit' : 'Make it my own'}
              </button>
              <Show when={props.skill.own}>
                <button type="button" class="btn small plain" onClick={() => props.drop()}>
                  Delete
                </button>
              </Show>
            </Show>
          </div>
        </div>
      </Show>
    </article>
  )
}

const firstFont = (value: string) => value.split(',')[0]?.replace(/['"]/g, '').trim() ?? ''
const asked = new Set<string>()
const loadFonts = (names: string[]) => {
  for (const name of names) {
    if (name === '' || asked.has(name)) continue
    asked.add(name)
    document.head.append(fontLink(name))
  }
}

/** A look as it looks. */
function LookCard(props: { s: Studio; skill: Skill; take: () => void }) {
  const { s } = props
  const on = () => s.card.see().system === props.skill.id
  const vars = createMemo(() => {
    const dark = s.dark.see()
    return Object.fromEntries(props.skill.values.map((v) => [`--${v.name}`, (dark && v.dark) || v.value]))
  })
  const whole = () => props.skill.values.some((v) => v.name === 'bg')
  createEffect(
    () => props.skill.values.filter((v) => v.kind === 'font').map((v) => firstFont(v.value)),
    (names) => loadFonts(names),
  )
  return (
    <button
      type="button"
      class={whole() ? 'look' : 'look plain-look'}
      style={vars()}
      aria-pressed={on() ? 'true' : 'false'}
      disabled={!s.may}
      onClick={() => (on() ? dropLook(s) : props.take())}
    >
      <strong>{props.skill.name}</strong>
      <span class="look-about">{props.skill.about}</span>
      <Show
        when={whole()}
        fallback={
          <span class="dots">
            <For each={props.skill.values.filter((v) => v.kind === 'color').slice(0, 8)}>
              {(v) => <i style={{ background: v.value }} />}
            </For>
          </span>
        }
      >
        <span class="look-tile">
          <span>
            <small>Tonight</small>
            <b>19:40</b>
          </span>
          <i>Book</i>
        </span>
      </Show>
    </button>
  )
}

function SkillSheet(props: { s: Studio; draft: Draft; close: () => void }) {
  const { s, draft } = props
  const work = useWork()
  const keep = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget))
    work.run(async () => {
      const made = await post<Skill>(`/workspaces/${s.opened.card.workspace}/skills`, { id: draft.id, ...form })
      await loadShelf(s)
      tell(`${made.name} is in the library of this workspace.`)
      props.close()
    })
  }
  return (
    <Sheet title={draft.id ? 'Edit a skill' : 'A skill of your own'} close={props.close}>
      <form class="stack" onSubmit={keep}>
        <label class="label">
          Name
          <input class="input" name="name" required maxlength="80" value={draft.name} />
        </label>
        <label class="label">
          What it is
          <select class="input" name="kind">
            <option value="move" selected={draft.kind === 'move'}>
              A move: work on what is there
            </option>
            <option value="piece" selected={draft.kind === 'piece'}>
              A piece: something to design
            </option>
            <option value="rule" selected={draft.kind === 'rule'}>
              A rule: holds for a whole design
            </option>
          </select>
        </label>
        <label class="label">
          When to use it
          <input class="input" name="about" maxlength="300" value={draft.about} />
        </label>
        <label class="label">
          What the agent should do
          <textarea class="input" name="text" required rows="10" value={draft.text} />
        </label>
        <p class="hint">
          Everybody in the workspace can use it, and coding agents find it over MCP
          {hasAgent(s) ? '' : ', even without a model here'}.
        </p>
        <Trouble of={work} />
        <Act of={work} class="btn main" text="Save" now="Saving" />
      </form>
    </Sheet>
  )
}
