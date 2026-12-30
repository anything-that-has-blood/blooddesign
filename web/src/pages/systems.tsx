import { Code, Copy, LayoutTemplate, MessagesSquare, Palette, Plus, Trash2 } from 'bloodicons/nodes'
import { createEffect, createSignal, For, Match, Show, Switch } from 'solid-js'
import { ago, type Card, get, type Home, type Model, post, remove, type Skill, type System } from '../api'
import { NAME } from '../brand'
import { go } from '../route'
import { Act, copyText, Icon, Sheet, Trouble, tellWhy, useWork, Way } from '../ui'
import { Head } from './settings'

type Value = { name: string; value: string; kind: string }
const values = (s: System): Value[] => JSON.parse(s.tokens)
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** The design systems of a workspace: where each is made, its rules, and four ways to begin one. */
export function Systems(props: { home: Home }) {
  const [systems, setSystems] = createSignal<System[]>()
  const [open, setOpen] = createSignal<System>()
  const [making, setMaking] = createSignal(false)
  const base = () => `/workspaces/${props.home.id}/systems`
  const may = () => props.home.role !== 'viewer'
  const load = () => get<System[]>(base()).then(setSystems, tellWhy)
  createEffect(base, () => {
    load()
  })
  const keeps = useWork()
  const keep = (e: SubmitEvent & { currentTarget: HTMLFormElement }, s: System) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    keeps.run(async () => {
      await post(base(), { id: s.id, name: form.get('name'), guide: form.get('guide'), tokens: values(s) })
      await load()
      setOpen(undefined)
    })
  }
  return (
    <>
      <div class="head-with">
        <Head
          title="Design systems"
          about="Colours, fonts, components and written rules that all your designs share. You make one in a design, its source. When you publish the source, the other designs can take the changes."
        />
        <Show when={may()}>
          <button type="button" class="btn main" onClick={() => setMaking(true)}>
            <Icon of={Plus} /> New design system
          </button>
        </Show>
      </div>
      <Show when={systems()?.length === 0}>
        <p class="empty">
          There are no design systems yet. Begin one from a look, a design that you have, a description or your code.
        </p>
      </Show>
      <ul class="lines">
        <For each={systems()}>
          {(s) => {
            const work = useWork()
            return (
              <li>
                <span class="swatches">
                  <For
                    each={values(s)
                      .filter((v) => v.kind === 'color')
                      .slice(0, 6)}
                  >
                    {(v) => <i style={{ background: v.value }} />}
                  </For>
                </span>
                <div class="name">
                  <strong>{s.name}</strong>
                  <span class="hint">
                    {count(s.size, 'component')}, {count(values(s).length, 'value')}
                    {s.edition > 0 ? ` · edition ${s.edition}` : ''} · changed {ago(s.updated)}
                  </span>
                </div>
                <Show when={s.file}>
                  <Way class="btn small push" to={`/d/${s.file}`} text="Open the source" />
                </Show>
                <Show when={may()}>
                  <button type="button" class={s.file ? 'btn small' : 'btn small push'} onClick={() => setOpen(s)}>
                    Edit rules
                  </button>
                  <Act
                    of={work}
                    class="btn plain icon"
                    only
                    icon={Trash2}
                    text={`Delete ${s.name}`}
                    now="Deleting"
                    sure={`Delete ${s.name}? Designs keep their values and components.`}
                    do={() => remove(`${base()}/${s.id}`).then(load)}
                  />
                </Show>
                <Trouble of={work} />
              </li>
            )
          }}
        </For>
      </ul>
      <Show when={open()} keyed>
        {(s) => (
          <Sheet title="Design system" wide close={() => setOpen(undefined)}>
            <form class="stack" onSubmit={(e) => keep(e, s)}>
              <label class="label">
                Name
                <input class="input" name="name" value={s.name} />
              </label>
              <label class="label">
                Rules, in Markdown
                <textarea
                  class="input mono"
                  name="guide"
                  rows="16"
                  value={s.guide}
                  placeholder="Tone, spacing, when to use what, what to avoid"
                />
              </label>
              <div class="row">
                <Trouble of={keeps} />
                <Act of={keeps} class="btn main push" text="Keep" now="Keeping" />
              </div>
            </form>
          </Sheet>
        )}
      </Show>
      <Show when={making()}>
        <NewSystem home={props.home} close={() => setMaking(false)} />
      </Show>
    </>
  )
}

type Begin = 'look' | 'design' | 'words' | 'code'
const ways: { id: Begin; text: string; about: string; icon: typeof Palette }[] = [
  { id: 'look', text: 'From a look', about: 'Colours, fonts and 21 components to change as you like', icon: Palette },
  {
    id: 'design',
    text: 'From a design',
    about: 'The values and components that one has already',
    icon: LayoutTemplate,
  },
  { id: 'words', text: 'Describe it', about: 'Tell the AI agent about the brand, and it draws', icon: MessagesSquare },
  { id: 'code', text: 'From code', about: 'The colours and components of your app, linked to it', icon: Code },
]

const wordsFor = (name: string, about: string) =>
  `This design is the source of the design system “${name}”. Make it fit this description:\n\n${about}\n\nFirst change the shared values with set_values: colours by day and by night, fonts, radius, stroke and shadow. Then change the components that are here where the description asks for another shape, and keep their ids, families and variants. Look at the result, and correct contrast.`

const codeTask = (name: string) =>
  [
    `Make a design system “${name}” in ${NAME} from what this project has. Use the MCP tools of ${NAME}.`,
    '',
    '1. Find the colours, fonts, sizes, radii and shadows of this project: theme files, CSS variables, Tailwind configuration. If there is a website only, read its styles.',
    '2. Find its components: buttons, fields, cards, navigation, messages, and the variants of each.',
    `3. Call create_design with the name “${name}”. Set the values with set_values, under the names that the project uses, with dark ones if it has them.`,
    '4. Draw each component as a frame of its own with var(--name) for the values. Give each data-component="true", data-family with its name, and data-variant such as "size=large, tone=quiet".',
    '5. Look at each, compare it with the real one, and correct what differs.',
    '6. Say which code each component is, with edit_nodes and stands_for: the file or the package, its name there, and the properties for each variant. React code of a design then uses your components.',
    '7. Call save_design_system with from: the id of the design. In guide write the rules that you saw: spacing, tone, when to use what.',
    '',
    'At the end give me the address of the design, and say what you left out.',
  ].join('\n')

function NewSystem(props: { home: Home; close: () => void }) {
  const [way, setWay] = createSignal<Begin>('look')
  const [name, setName] = createSignal('')
  const [looks, setLooks] = createSignal<Skill[]>([])
  const [designs, setDesigns] = createSignal<Card[]>([])
  const [models, setModels] = createSignal<Model[]>()
  const makes = useWork()
  const base = `/workspaces/${props.home.id}`
  get<Skill[]>(`${base}/skills`).then((all) => setLooks(all.filter((k) => k.kind === 'look' && !k.own)), tellWhy)
  get<Card[]>(`${base}/files`).then((all) => setDesigns(all.filter((c) => c.source === '')), tellWhy)
  get<Model[]>(`${base}/models`).then(setModels, tellWhy)
  const make = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const field = (key: string) => String(form.get(key) ?? '')
    if (way() === 'code') {
      copyText(codeTask(name() || 'House style'), 'Paste it into your coding agent, in the folder of your project.')
      return
    }
    makes.run(async () => {
      const made = await post<System>(`${base}/new-system`, {
        name: name(),
        look: way() === 'look' ? field('look') : '',
        from: way() === 'design' ? field('from') : '',
      })
      if (way() === 'words') sessionStorage.setItem(`task ${made.file}`, wordsFor(name(), field('about')))
      await go(`/d/${made.file}`)
    })
  }
  return (
    <Sheet title="New design system" wide close={props.close}>
      <form class="stack" onSubmit={make}>
        <fieldset class="ways" aria-label="How to begin">
          <For each={ways}>
            {(w) => (
              <button type="button" aria-pressed={way() === w.id ? 'true' : 'false'} onClick={() => setWay(w.id)}>
                <Icon of={w.icon} size={18} />
                <strong>{w.text}</strong>
                <span>{w.about}</span>
              </button>
            )}
          </For>
        </fieldset>
        <Show when={way() === 'code'}>
          <p class="hint">
            With React and Tailwind CSS 4, one command reads your project, and you choose what to bring in.
          </p>
          <Way class="btn main way-on" to={`/w/${props.home.id}/from-code`} text="Start from your code" />
          <p class="hint">For any other project, your coding agent can draw the design system.</p>
        </Show>
        <label class="label">
          Name
          <input
            class="input"
            name="name"
            required={way() !== 'code'}
            maxlength="80"
            placeholder="For example: House style"
            value={name()}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <Switch>
          <Match when={way() === 'look'}>
            <label class="label">
              Look
              <select class="input" name="look">
                <For each={looks()}>
                  {(k) => (
                    <option value={k.id}>
                      {k.name}: {k.about}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <p class="hint">
              You get a new design with its colours, its type and the first components. Change them there.
            </p>
          </Match>
          <Match when={way() === 'design'}>
            <Show
              when={designs().length > 0}
              fallback={<p class="hint">There is no design that could be the source. Begin from a look instead.</p>}
            >
              <label class="label">
                Design
                <select class="input" name="from" required>
                  <For each={designs()}>{(c) => <option value={c.id}>{c.name}</option>}</For>
                </select>
              </label>
              <p class="hint">
                It stays where it is and becomes the source. In it, turn each frame that you want to share into a
                component.
              </p>
            </Show>
          </Match>
          <Match when={way() === 'words'}>
            <label class="label">
              The brand, in your words
              <textarea
                class="input"
                name="about"
                rows="5"
                required
                placeholder="A garage in a small town, honest and quick. Dark blue, a warm red for the main action, sturdy letters, square corners."
              />
            </label>
            <p class="hint">
              {models()?.length === 0
                ? 'This workspace has no AI model yet. Add one first, or use “From code” with your own agent.'
                : 'You get a new design with a first set of components, and the task waits in the chat. You send it.'}
            </p>
          </Match>
          <Match when={way() === 'code'}>
            <p class="hint">This is the task for the agent:</p>
            <textarea
              class="input build-task"
              readonly
              aria-label="The task"
              value={codeTask(name() || 'House style')}
              rows="9"
            />
            <p class="hint">
              Your agent needs a connection to {NAME} first. <a href={`/w/${props.home.id}/agents`}>Connect it</a>, if
              you did not do so yet.
            </p>
          </Match>
        </Switch>
        <div class="row">
          <Trouble of={makes} />
          <Act
            of={makes}
            class={way() === 'code' ? 'btn push' : 'btn main push'}
            icon={way() === 'code' ? Copy : undefined}
            text={way() === 'code' ? 'Copy the task' : 'Create'}
            now="Creating"
            disabled={
              (way() === 'design' && designs().length === 0) || (way() === 'words' && (models()?.length ?? 0) === 0)
            }
          />
        </div>
      </form>
    </Sheet>
  )
}
