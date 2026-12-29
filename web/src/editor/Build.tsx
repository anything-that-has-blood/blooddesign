import { Check, Copy } from 'bloodicons/nodes'
import { createEffect, createSignal, Show } from 'solid-js'
import { ago, get, type Key } from '../api'
import { NAME } from '../brand'
import { copyText, Icon, Sheet, tellWhy } from '../ui'
import { ways } from '../ways'
import { roots } from './commands'
import type { Page, Screen } from './engine'
import { type Option, Pick } from './fields'
import { Screens } from './Screens'
import type { Studio } from './studio'

const goals: (Option & { task: string })[] = [
  {
    id: 'here',
    text: 'The project that I have',
    task: 'Use the framework, the components and the styles that this project has. Do not add a second way to do the same thing.',
  },
  { id: 'react', text: 'A new React app', task: 'Make a new app with Vite, React and TypeScript.' },
  {
    id: 'html',
    text: 'A new page without a framework',
    task: 'Make plain HTML, CSS and, only where it is needed, JavaScript.',
  },
  {
    id: 'godot',
    text: 'A game in Godot',
    task: 'Make scenes for Godot 4. get_code with format godot gives them with real Control nodes.',
  },
]

const taskFor = (s: Studio, pages: Page[], screens: Screen[], goal: (typeof goals)[number]) => {
  const used = pages.filter((p) => screens.some((l) => l.page === p.id))
  const wide = [...new Set(screens.map((l) => Math.round(l.w)).filter((w) => w > 0))].sort((a, b) => b - a)
  const steps = [
    'Call get_principles, and keep to them in everything that you build.',
    'Call read_design for the outline and the values, look for a picture of each screen, and get_code for its exact sizes and texts.',
    goal.task,
    'Put the colours, fonts and sizes of the design in one place, under the names that they have there.',
    ...(goal.id !== 'godot' && wide.length > 1
      ? [
          `Screens that show the same content at another width are one responsive page. The widths are ${wide.join(', ')} px.`,
        ]
      : []),
    ...(goal.id !== 'godot' && screens.some((l) => l.sizes?.length)
      ? [
          'Screens with versions for a tablet or a phone are one responsive page each. get_code gives it with the rules for each width; compare the picture of each version, too.',
        ]
      : []),
    'Links between the screens become real navigation. Copy pictures into the project.',
    'At the end, take a picture of each screen that you built at the same width, compare it with look, and correct what differs.',
  ]
  return [
    `Build the design “${s.card.now.name}” in this project. It is in ${NAME}: use its MCP tools.`,
    '',
    ...used.flatMap((p) => [
      used.length > 1 ? `Screens on the page “${p.name}”:` : 'Screens:',
      ...screens
        .filter((l) => l.page === p.id)
        .map(
          (l) =>
            `- ${l.title}: ${location.origin}/d/${s.file}?node=${l.id}${(l.sizes ?? []).map((z) => `, ${z.size} version: ${z.id}`).join('')}`,
        ),
    ]),
    '',
    ...steps.map((step, i) => `${i + 1}. ${step}`),
    '',
    'When I say that the design changed, read it again and change only what is different.',
  ].join('\n')
}

/** Leads from a finished design to a built one: connect an agent, choose the screens, give it the task. */
export function BuildSheet(props: { s: Studio; close: () => void }) {
  const { s } = props
  const all = s.engine('screens', null)
  const { pages } = s.about.now
  const picked = roots(s).filter((id) => all.some((l) => l.id === id))
  const [chosen, setChosen] = createSignal(picked.length > 0 ? picked : all.map((l) => l.id))
  const [goal, setGoal] = createSignal('here')
  const [way, setWay] = createSignal(ways()[0]?.id ?? '')
  const [known, setKnown] = createSignal<Key[]>()
  const [again, setAgain] = createSignal(false)
  const [given, setGiven] = createSignal(false)
  createEffect(s.reader.see, () => {
    get<Key[]>(`/workspaces/${s.opened.card.workspace}/keys`).then(setKnown, tellWhy)
  })
  const connected = () => (known() ?? []).filter((k) => k.used > 0).sort((a, b) => b.used - a.used)[0]
  const how = () => ways().find((w) => w.id === way())
  const task = () => {
    const to = goals.find((g) => g.id === goal())
    return to
      ? taskFor(
          s,
          pages,
          all.filter((l) => chosen().includes(l.id)),
          to,
        )
      : ''
  }
  return (
    <Sheet title="Build this design" wide close={props.close}>
      <Show
        when={all.length > 0}
        fallback={<p>There is no screen in this design yet. Draw one first, or ask the agent for one.</p>}
      >
        <p class="hint">Your coding agent reads the design and writes the real thing in your project.</p>
        <ol class="build">
          <li class={connected() ? 'done' : ''}>
            <h3>Connect your agent</h3>
            <Show
              when={connected() && !again()}
              fallback={
                <div class="stack">
                  <Pick
                    title="Agent"
                    value={way()}
                    options={ways().map((w) => ({ id: w.id, text: w.name }))}
                    set={setWay}
                  />
                  <div class="row">
                    <input
                      class="input mono"
                      readonly
                      aria-label="How to connect it"
                      value={how()?.text ?? ''}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button type="button" class="btn" onClick={() => copyText(how()?.text ?? '')}>
                      <Icon of={Copy} size={14} /> Copy
                    </button>
                  </div>
                  <p class="hint">{how()?.next} You do this once.</p>
                </div>
              }
            >
              <p>
                {connected()?.name} is connected, last used {ago(connected()?.used ?? 0)}.{' '}
                <button type="button" class="btn plain small" onClick={() => setAgain(true)}>
                  Connect another
                </button>
              </p>
            </Show>
          </li>
          <li>
            <h3>Choose what to build</h3>
            <div class="stack">
              <Screens pages={pages} all={all} chosen={chosen()} set={setChosen} />
              <Pick title="Build it in" value={goal()} options={goals} set={setGoal} />
            </div>
          </li>
          <li class={s.reader.see() ? 'done' : ''}>
            <h3>Give your agent this task</h3>
            <div class="stack">
              <textarea class="input build-task" readonly aria-label="The task" value={task()} rows="9" />
              <div class="row">
                <button
                  type="button"
                  class="btn main"
                  disabled={chosen().length === 0}
                  onClick={() => {
                    copyText(task(), 'Paste it into your agent, in the folder of your project.')
                    setGiven(true)
                  }}
                >
                  <Icon of={Copy} /> Copy the task
                </button>
                <span class="hint" role="status">
                  <Show
                    when={s.reader.see()}
                    fallback={
                      given()
                        ? 'Paste it into your agent, in the folder of your project. You see here when it reads the design.'
                        : 'Open your agent in the folder of your project, and paste it there.'
                    }
                  >
                    <Icon of={Check} size={14} /> {s.reader.see()} reads the design. It works in your project now.
                  </Show>
                </span>
              </div>
            </div>
          </li>
        </ol>
      </Show>
    </Sheet>
  )
}
