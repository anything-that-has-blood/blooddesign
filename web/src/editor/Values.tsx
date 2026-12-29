import { Minus, Plus } from 'bloodicons/nodes'
import { createSignal, For, Match, Show, Switch } from 'solid-js'
import { get, post, type System } from '../api'
import { accent } from '../brand'
import { Act, during, Icon, menuUnder, Trouble, tell, useWork } from '../ui'
import { Color } from './color'
import { px, type Token } from './engine'
import { FontList, quoted } from './FontList'
import { Part, Text } from './fields'
import { HousePart } from './House'
import type { Studio } from './studio'

const kinds: { id: Token['kind']; text: string; first: string }[] = [
  {
    id: 'color',
    text: 'Colours',
    get first() {
      return accent()
    },
  },
  { id: 'size', text: 'Sizes', first: '16px' },
  { id: 'number', text: 'Numbers', first: '1' },
  { id: 'font', text: 'Fonts', first: 'Inter' },
  { id: 'shadow', text: 'Shadows', first: '0px 4px 12px rgba(0,0,0,0.10)' },
  { id: 'text', text: 'Others', first: '' },
]

/** The named values of a design. Change one, and everything that uses it follows. */
export function Values(props: { s: Studio; close: () => void }) {
  const { s } = props
  const tokens = () => s.about.see().tokens
  const [systems, setSystems] = createSignal<System[]>([])
  if (s.file) get<System[]>(`/workspaces/${s.opened.card.workspace}/systems`).then(setSystems, () => undefined)

  const keep = (token: Token, group = '') => s.change([{ op: 'set_token', token }], group && `${group} ${token.name}`)
  const rename = (token: Token, to: string) => {
    const name = to
      .trim()
      .replace(/^--/, '')
      .replace(/[^\w-]+/g, '-')
      .toLowerCase()
    if (name === '' || name === token.name) return
    if (tokens().some((t) => t.name === name)) {
      tell(`There is a value ${name} already.`)
      return
    }
    s.change([{ op: 'rename_token', name: token.name, to: name }])
  }
  const add = (kind: Token['kind'], first: string) => {
    let n = 1
    while (tokens().some((t) => t.name === `${kind}-${n}`)) n += 1
    keep({ name: `${kind}-${n}`, value: first, kind })
  }
  const use = (system: System) =>
    during(
      `Taking the values of ${system.name}`,
      post(`/files/${s.file}/system`, { id: system.id }).then(() =>
        tell(`The design has the values of ${system.name} now.`),
      ),
    )
  const keeps = useWork()
  const keepSystem = async () => {
    const name = prompt('A name for the design system', s.opened.card.name)
    if (!name) return
    await post<System>(`/workspaces/${s.opened.card.workspace}/new-system`, { name, from: s.file })
    tell(`${name} is a design system now. This design is its source.`)
  }

  return (
    <>
      <Part
        title="Values"
        more={
          <button
            type="button"
            class="btn plain small"
            disabled={!s.may}
            onClick={(e) =>
              menuUnder(e, [
                ...kinds.map((k) => ({ text: k.text, do: () => add(k.id, k.first) })),
                {
                  text: 'A typeface of yours',
                  line: true,
                  do: () => s.bring.set({ files: [], use: (font) => add('font', `"${font}"`) }),
                },
              ])
            }
          >
            <Icon of={Plus} size={14} /> New
          </button>
        }
      >
        <p class="hint">
          Name a colour or a size once. Everything that uses it follows, and code gets it as a CSS variable.
        </p>
        <Show when={s.may}>
          <button type="button" class="btn small" onClick={() => s.naming.set(true)}>
            Name what repeats
          </button>
        </Show>
      </Part>
      <HousePart s={s} close={props.close} />
      <FontList s={s} id="value-fonts" />
      <For each={kinds}>
        {(kind) => (
          <Show when={tokens().some((t) => t.kind === kind.id)}>
            <Part title={kind.text}>
              <Show when={kind.id === 'color'}>
                <div class="value-heads">
                  <span>Light</span>
                  <span>Dark</span>
                </div>
              </Show>
              <For each={tokens().filter((t) => t.kind === kind.id)} keyed={(t) => t.name}>
                {(t) => (
                  <div class={kind.id === 'color' ? 'value two' : 'value'}>
                    <input
                      class="mono"
                      aria-label="Name"
                      value={t().name}
                      disabled={!s.may}
                      onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                      onChange={(e) => {
                        rename(t(), e.currentTarget.value)
                        e.currentTarget.value = t().name
                      }}
                    />
                    <button
                      type="button"
                      class="btn plain icon small"
                      aria-label={`Delete ${t().name}`}
                      disabled={!s.may}
                      onClick={() => s.change([{ op: 'remove_token', name: t().name }])}
                    >
                      <Icon of={Minus} size={14} />
                    </button>
                    <Switch
                      fallback={
                        <Text
                          title={t().name}
                          value={t().value}
                          mono
                          list={kind.id === 'font' ? 'value-fonts' : undefined}
                          set={(value) => keep({ ...t(), value: kind.id === 'font' ? quoted(s, value) : value })}
                        />
                      }
                    >
                      <Match when={kind.id === 'color'}>
                        <Color
                          label={`${t().name}, light`}
                          value={t().value}
                          tokens={[]}
                          set={(value, group) => value && keep({ ...t(), value }, group)}
                        />
                        <Color
                          label={`${t().name}, dark`}
                          value={t().dark ?? ''}
                          empty={t().value}
                          tokens={[]}
                          set={(dark, group) => keep({ ...t(), dark }, group)}
                        />
                      </Match>
                      <Match when={(kind.id === 'size' || kind.id === 'number') && (t().max ?? 0) > (t().min ?? 0)}>
                        <div class="slider">
                          <input
                            type="range"
                            aria-label={t().name}
                            min={t().min ?? 0}
                            max={t().max ?? 0}
                            step={t().step ?? 1}
                            value={px(t().value)}
                            onInput={(e) =>
                              keep(
                                { ...t(), value: `${e.currentTarget.value}${t().value.replace(/^-?[\d.]+/, '')}` },
                                'slide',
                              )
                            }
                          />
                          <output class="mono">{t().value}</output>
                        </div>
                      </Match>
                    </Switch>
                  </div>
                )}
              </For>
            </Part>
          </Show>
        )}
      </For>
      <Show when={s.may && s.stays}>
        <Part title="Design system">
          <div class="row wrap">
            <Show when={systems().length > 0}>
              <button
                type="button"
                class="btn small"
                onClick={(e) =>
                  menuUnder(
                    e,
                    systems().map((system) => ({ text: system.name, do: () => use(system) })),
                  )
                }
              >
                Use one
              </button>
            </Show>
            <Show when={tokens().length > 0 && s.card.see().source === ''}>
              <Act of={keeps} class="btn small" text="Make this design one" now="Making it one" do={keepSystem} />
              <Trouble of={keeps} />
            </Show>
          </div>
        </Part>
      </Show>
    </>
  )
}
