import { Check, CircleAlert, ListChecks, X } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { Act, copyText, Icon, Trouble, useWork } from '../ui'
import * as todo from './commands'
import type { Finding } from './engine'
import type { Studio } from './studio'

const rules: { id: Finding['rule']; text: string }[] = [
  { id: 'contrast', text: 'Contrast' },
  { id: 'fit', text: 'Text that does not fit' },
  { id: 'space', text: 'Spacing' },
]
const AT_ONCE = 40

const amount = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString('en')} ${many}`)
/** `var(--ink-2)` as `--ink-2`. */
const short = (value: string) => /^var\((.+)\)$/.exec(value)?.[1] ?? value

/** The button in the bar, with how much there is to do. */
export function ChecksButton(props: { s: Studio; on: boolean; open: () => void }) {
  const { checks } = props.s
  const count = () => checks.left().length
  const text = () => (count() > 0 ? `Checks, ${amount(count(), 'finding', 'findings')}` : 'Checks')
  return (
    <button
      type="button"
      class={count() > 0 ? 'btn plain checks-button' : 'btn plain icon'}
      title={text()}
      aria-label={text()}
      aria-pressed={props.on ? 'true' : 'false'}
      onClick={() => props.open()}
    >
      <Icon of={ListChecks} />
      <Show when={count() > 0}>
        <span aria-hidden="true">{count() > 999 ? '999+' : count()}</span>
      </Show>
    </button>
  )
}

function One(props: { s: Studio; of: Finding; open: boolean; toggle: () => void }) {
  const { s } = props
  const work = useWork()
  const [at, setAt] = createSignal(0)
  const show = (i: number) => {
    const node = props.of.nodes[i]
    if (!node) return
    setAt(i)
    s.pick([node])
    todo.showPicked(s, 1)
  }
  const press = () => {
    props.toggle()
    if (!props.open) show(0)
  }
  const many = () => props.of.nodes.length > 1
  return (
    <div class={props.open ? 'finding open' : 'finding'}>
      <button type="button" class="finding-head" aria-expanded={props.open ? 'true' : 'false'} onClick={press}>
        <span>
          {props.of.title}
          <small>{props.of.why}</small>
        </span>
        <Show when={many()}>
          <small>{amount(props.of.nodes.length, 'layer', 'layers')}</small>
        </Show>
      </button>
      <Show when={props.open}>
        <div class="finding-more">
          <Show when={props.of.better && props.of.rule === 'contrast'}>
            <p>
              <i class="chip" style={{ background: props.of.now }} /> Now {props.of.now}
            </p>
            <p>
              <i class="chip" style={{ background: props.of.paint }} /> {short(props.of.better ?? '')}, {props.of.gain}
            </p>
          </Show>
          <div class="row wrap">
            <Show when={props.of.better && s.may}>
              <button type="button" class="btn main small" onClick={() => s.checks.repair(props.of)}>
                Use {short(props.of.better ?? '')}
              </button>
            </Show>
            <Show when={s.may}>
              <Act
                of={work}
                class="btn small"
                text="Ignore"
                now="Saving"
                do={() => s.checks.ignore(props.of.key, true)}
              />
            </Show>
          </div>
          <Show when={many()}>
            <div class="row finding-steps">
              <span class="hint" role="status">
                Layer {at() + 1} of {props.of.nodes.length.toLocaleString('en')}
              </span>
              <button type="button" class="btn small" onClick={() => show((at() + 1) % props.of.nodes.length)}>
                Next layer
              </button>
            </div>
          </Show>
          <Trouble of={work} />
        </div>
      </Show>
    </div>
  )
}

/** What the checks found on this page, and what to do about it. */
export function Checks(props: { s: Studio; close: () => void; toAgent: () => void }) {
  const { s } = props
  const { checks } = s
  const [open, setOpen] = createSignal('')
  const [most, setMost] = createSignal(AT_ONCE)
  const back = useWork()
  onSettled(() => {
    if (!checks.running.now) checks.soon(true)
  })
  createEffect(
    () => checks.left().some((f) => f.key === open()),
    (is) => {
      if (!is) setOpen('')
    },
  )
  const groups = createMemo(() =>
    rules
      .map((rule) => ({ ...rule, list: checks.left().filter((f) => f.rule === rule.id) }))
      .filter((g) => g.list.length > 0),
  )
  const ask = () => {
    const page = s.about.now.pages.find((p) => p.id === s.about.now.page)
    const task = `Run the tool check on the page "${page?.name ?? ''}" (${s.about.now.page}) and correct what it finds. Change only what a finding names, and run check again at the end.`
    if (s.opened.models.length > 0) {
      s.draft.set(task)
      props.toAgent()
    } else copyText(`In the design ${s.opened.card.name} (${s.file}): ${task}`, 'Paste it into your coding agent.')
  }
  const result = () => checks.result.see()
  const running = () => checks.running.see()
  return (
    <section class="checks">
      <header>
        <h3>Checks</h3>
        <button type="button" class="btn plain icon small" aria-label="Close the checks" onClick={() => props.close()}>
          <Icon of={X} />
        </button>
      </header>
      <div class="checks-list">
        <p class="checks-state" role="status">
          <Show
            when={!running()}
            fallback={
              <>
                <i class="spin" /> Checking {amount(running()?.all ?? 0, 'screen', 'screens')}
              </>
            }
          >
            <Show when={result()}>
              <Show
                when={checks.left().length > 0}
                fallback={
                  <>
                    <Icon of={Check} />
                    {result()?.screens === 0 ? 'There are no screens on this page' : 'Nothing found on this page'}
                  </>
                }
              >
                <span class="checks-alert">
                  <Icon of={CircleAlert} />
                </span>{' '}
                {amount(checks.left().length, 'finding', 'findings')} on this page
              </Show>
            </Show>
          </Show>
        </p>
        <Show when={checks.lost.see() || (result()?.failed ?? 0) > 0}>
          <div class="checks-note">
            <p role="alert">
              {checks.lost.see() || `${amount(result()?.failed ?? 0, 'screen', 'screens')} could not be checked.`}
            </p>
            <button type="button" class="btn small" disabled={!!running()} onClick={() => checks.run(true)}>
              Try again
            </button>
          </div>
        </Show>
        <For each={groups()} keyed={(g) => g.id}>
          {(g) => (
            <div class="checks-group">
              <h4>
                {g().text} <span>{g().list.length.toLocaleString('en')}</span>
              </h4>
              <For each={g().list.slice(0, most())} keyed={(f) => f.key}>
                {(f) => (
                  <One
                    s={s}
                    of={f()}
                    open={open() === f().key}
                    toggle={() => setOpen(open() === f().key ? '' : f().key)}
                  />
                )}
              </For>
              <Show when={g().list.length > most()}>
                <button type="button" class="btn small" onClick={() => setMost(most() + AT_ONCE)}>
                  Show more
                </button>
              </Show>
            </div>
          )}
        </For>
        <Show when={checks.left().length > 0 && s.may && s.stays}>
          <button type="button" class="btn" onClick={ask}>
            {s.opened.models.length > 0 ? 'Ask the agent to correct all' : 'Copy the task for your agent'}
          </button>
        </Show>
        <Show when={result() && !running() && checks.left().length === 0}>
          <ul class="hint">
            <li>Contrast of text, in light and dark mode</li>
            <li>Text that is cut off, sticks out or lies on other text</li>
            <li>Spaces that are no step of 4 px and no size of this design</li>
          </ul>
        </Show>
        <Show when={checks.ignored.see().length > 0}>
          <div class="checks-note">
            <p class="hint">
              {amount(checks.ignored.see().length, 'finding is', 'findings are')} ignored in this design.
            </p>
            <Show when={s.may}>
              <Act of={back} class="btn small" text="Show again" now="Loading" do={() => checks.ignore('', false)} />
            </Show>
            <Trouble of={back} />
          </div>
        </Show>
      </div>
    </section>
  )
}
