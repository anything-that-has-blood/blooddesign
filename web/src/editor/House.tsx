import { CircleAlert } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { type Card, post } from '../api'
import { Wait } from '../opening'
import { Act, during, Icon, tell, useWork } from '../ui'
import { isColor } from './color'
import * as todo from './commands'
import type { Breach, Outside, Stray } from './engine'
import { Part, Pick, Pop } from './fields'
import type { Studio } from './studio'

/** How long nobody changes anything before a design is compared again. */
const REST_MS = 700
const AT_ONCE = 60

const steps = [
  { id: 'off', text: 'Off', about: () => 'Agents may use any value.' },
  { id: 'tell', text: 'Tell agents', about: () => 'Agents hear which values are outside. Nothing is refused.' },
  {
    id: 'keep',
    text: 'Keep to the system',
    about: (name: string) => `Agents can only use the values of ${name}. People can use any.`,
  },
]

const names: Record<string, string> = {
  color: 'Colour',
  background: 'Fill',
  'background-color': 'Fill',
  'background-image': 'Fill',
  'border-color': 'Border',
  'border-top': 'Border',
  'border-right': 'Border',
  'border-bottom': 'Border',
  'border-left': 'Border',
  outline: 'Outline',
  fill: 'Fill of a drawing',
  stroke: 'Line of a drawing',
  '-webkit-text-fill-color': 'Colour',
  'font-family': 'Typeface',
  'box-shadow': 'Shadow',
  'text-shadow': 'Text shadow',
}

/** `over.inner/style.color` is about `style.color` of `inner`. */
const ownKey = (key: string) => key.replace(/^over\.(?:[^/]+\/)+?(?=(?:style\.|text(?:\/|$)))/, '')

const where = (key: string) => {
  const own = ownKey(key)
  const name = names[own.split(/[./]/).at(-1) ?? ''] ?? ''
  if (own.startsWith('hover.')) return `${name} on hover`
  if (own.startsWith('press.')) return `${name} while pressed`
  if (own.startsWith('text/')) return `${name} of some words`
  return name
}

const amount = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString('en')} ${many}`)

const correct = (s: Studio, one: Breach) => {
  const system = s.compared()
  if (!system || !s.engine('correct', { system, node: one.node, key: one.key, value: one.value })) return
  s.changed()
}

/** What is outside in the first picked layer, by the key that a field of the inspector has. */
export const strays = (s: Studio, id: string): Map<string, Breach[]> => {
  const system = s.compared()
  const found = system && id ? s.engine('outside_here', { system, id }) : []
  return Map.groupBy(
    found.filter((b) => !b.hint),
    (b) => ownKey(b.key),
  )
}

/** Marks a field whose value is not in the design system. It says why, and never stops anybody. */
export function Mark(props: { s: Studio; of: Breach[] | undefined }) {
  const [open, setOpen] = createSignal<HTMLElement>()
  const all = () => props.of ?? []
  return (
    <Show when={all().length > 0}>
      <button
        type="button"
        class="mark"
        title={all()[0]?.why}
        aria-label={`${all()[0]?.why}. Show more`}
        aria-expanded={open() ? 'true' : 'false'}
        onClick={(e) => setOpen(open() ? undefined : e.currentTarget)}
      >
        <Icon of={CircleAlert} size={14} />
      </button>
      <Show when={open()} keyed>
        {(at) => (
          <Pop at={at} close={() => setOpen(undefined)}>
            <div class="stack-tight">
              <For each={all()}>
                {(b) => (
                  <>
                    <p>
                      {b.why}. <span class="mono hint">{b.value}</span>
                    </p>
                    <Show when={b.near && props.s.may}>
                      <button
                        type="button"
                        class="btn small"
                        onClick={() => {
                          setOpen(undefined)
                          correct(props.s, b)
                        }}
                      >
                        Use {b.near}
                      </button>
                    </Show>
                  </>
                )}
              </For>
            </div>
          </Pop>
        )}
      </Show>
    </Show>
  )
}

/** The same for values without a field of their own, such as one colour of a gradient. */
export function Marked(props: { s: Studio; what: string; of: (Breach[] | undefined)[] }) {
  const all = () => props.of.flatMap((some) => some ?? [])
  return (
    <Show when={all().length > 0}>
      <div class="row marked">
        <span>{props.what}</span>
        <Mark s={props.s} of={all()} />
      </div>
    </Show>
  )
}

/** How agents have to keep to the design system, and what in the design is outside of it. */
export function HousePart(props: { s: Studio; close: () => void }) {
  const { s } = props
  const [all, setAll] = createSignal<Outside>()
  const [most, setMost] = createSignal(AT_ONCE)
  const work = useWork()
  let counted = false
  const count = () => {
    const system = s.compared()
    counted = system !== undefined
    setAll(system && s.engine('outside', { system }))
  }
  createEffect(
    () => [s.compared(), s.beat.see()] as const,
    ([system]) => {
      const soon = setTimeout(count, system && counted ? REST_MS : 0)
      return () => clearTimeout(soon)
    },
  )
  const step = () => steps.find((k) => k.id === s.card.see().guard)
  const name = () => s.house.see()?.name ?? ''
  const set = (guard: string) =>
    during(
      'Saving',
      post<Card>(`/files/${s.file}/guard`, { guard }).then((card) => s.card.set(card)),
    )
  const groups = createMemo(() => {
    const shown = (all()?.list ?? []).slice(0, most())
    const by = Map.groupBy(shown, (one) =>
      one.breach.hint ? 'Drawings and live frames' : `${one.page} ${one.screen || one.title}`,
    )
    return [...by].map(([key, list]) => ({
      key,
      title: list[0]?.breach.hint ? key : list[0]?.screen || list[0]?.title || '',
      hint: list[0]?.breach.hint === true,
      list,
    }))
  })
  const show = ({ page, breach }: Stray) => {
    const child = /^over\.([^/]+)\/(?:style|text)/.exec(breach.key)?.[1]
    props.close()
    // On a phone the canvas has its size once the panel is gone.
    requestAnimationFrame(() => {
      s.canvas.settle()
      if (page !== s.about.now.page) s.turnTo(page)
      s.pick([child ? `${breach.node}/${child}` : breach.node])
      todo.showPicked(s, 1)
    })
  }
  const correctAll = async () => {
    const system = s.compared()
    if (!system) return
    // The button shows first that it works: a large design takes a moment.
    await new Promise((done) => setTimeout(done, 30))
    const n = all()?.same ?? 0
    if (!s.engine('correct', { system })) return
    s.changed()
    count()
    tell(`${amount(n, 'value comes', 'values come')} from ${name()} now. Undo takes it back.`)
  }
  return (
    <Show when={s.stays && s.card.see().system !== '' && s.card.see().source === ''}>
      <Part title={name() ? `Keep to ${name()}` : 'Keep to the design system'}>
        <Pick title="What agents have to do" value={step()?.id ?? ''} options={steps} set={set} />
        <p class="hint">{step()?.about(name() || 'the design system')}</p>
        <Show when={step()?.id !== 'off'}>
          <Show
            when={all()}
            fallback={<Wait what="Comparing the values" lost={s.houseLost.see()} again={() => s.readHouse()} />}
          >
            {(found) => (
              <>
                <Show when={found().count > 0} fallback={<p>Every colour, typeface and shadow comes from {name()}.</p>}>
                  <p class="outside-count" role="status">
                    <Icon of={CircleAlert} size={14} />{' '}
                    {amount(found().count, 'value is not in the system', 'values are not in the system')}
                  </p>
                </Show>
                <Show when={found().same > 0 && s.may}>
                  <div class="row wrap">
                    <Act of={work} class="btn small" text="Correct all" now="Correcting" do={correctAll} />
                    <span class="hint">
                      {found().same === found().count
                        ? 'The system has the same values.'
                        : `The system has ${amount(found().same, 'of them', 'of them')}. Similar values stay.`}
                    </span>
                  </div>
                </Show>
                <For each={groups()} keyed={(g) => g.key}>
                  {(group) => (
                    <div class="strays">
                      <h4>{group().title}</h4>
                      <Show when={group().hint}>
                        <p class="hint">They have colours of their own. This is only a hint.</p>
                      </Show>
                      <For each={group().list} keyed={false}>
                        {(one) => (
                          <div class="stray">
                            <button type="button" title={one().breach.why} onClick={() => show(one())}>
                              <Show when={isColor(one().breach.value)}>
                                <i class="chip" style={{ background: one().breach.value }} />
                              </Show>
                              <span>
                                {one().title}
                                <small>
                                  {where(one().breach.key)} <span class="mono">{one().breach.value}</span>
                                </small>
                              </span>
                            </button>
                            <Show when={one().breach.near && !one().breach.hint && s.may}>
                              <button
                                type="button"
                                class="btn small"
                                aria-label={`Use ${one().breach.near} for ${one().title}`}
                                onClick={() => {
                                  correct(s, one().breach)
                                  count()
                                }}
                              >
                                Use {one().breach.near}
                              </button>
                            </Show>
                          </div>
                        )}
                      </For>
                    </div>
                  )}
                </For>
                <Show when={found().list.length > most()}>
                  <button type="button" class="btn small" onClick={() => setMost(most() + AT_ONCE)}>
                    Show more
                  </button>
                </Show>
              </>
            )}
          </Show>
        </Show>
      </Part>
    </Show>
  )
}
