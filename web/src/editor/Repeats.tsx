import { createMemo, createSignal, For, Show } from 'solid-js'
import { track } from '../insights'
import { Act, Sheet, Trouble, tell, useWork } from '../ui'
import { ComponentPicture } from './ComponentPicture'
import { isColor } from './color'
import type { Repeats } from './engine'
import type { Studio } from './studio'

const jobs: Record<string, string> = {
  ground: 'Fill',
  text: 'Text',
  line: 'Line',
  font: 'Typeface',
  shadow: 'Shadow',
  color: 'Colour',
}

const amount = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** What repeats, in words: `8 values and 3 components`. */
export const inWords = ({ values, parts }: Repeats) =>
  [
    values.length > 0 && amount(values.length, 'value', 'values'),
    parts.length > 0 && amount(parts.length, 'component', 'components'),
  ]
    .filter(Boolean)
    .join(' and ')

/** A name as a value may have it: `Brand soft` becomes `brand-soft`. */
const asName = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

/** Offers names for the values and the layers that a design repeats. */
export function RepeatsSheet(props: { s: Studio; close: () => void }) {
  const { s } = props
  const found = s.engine('repeats', null)
  const [left, setLeft] = createSignal<string[]>([])
  const names = new Map<string, string>()
  const work = useWork()
  const theme = () => (s.dark.see() ? 'dark' : 'light')
  const chosen = createMemo(() => ({
    values: found.values.filter((v) => !left().includes(`${v.job} ${v.value}`)),
    parts: found.parts.filter((p) => !left().includes(p.ids[0] ?? '')),
  }))
  const turn = (key: string, on: boolean) => setLeft((all) => (on ? all.filter((one) => one !== key) : [...all, key]))
  const name = async () => {
    // The button shows first that it works: a large design takes a moment.
    await new Promise((done) => setTimeout(done, 30))
    const { values, parts } = chosen()
    const done = s.engine('gather', {
      values: values.map((v) => ({ ...v, name: asName(names.get(`${v.job} ${v.value}`) ?? '') || v.name })),
      parts: parts.map((p) => ({ ...p, name: names.get(p.ids[0] ?? '')?.trim() || p.name })),
    })
    if (!done) throw new Error('Somebody changed these layers. Close this and try again.')
    track('name repeats', { values: values.length, parts: parts.length })
    s.pick([])
    s.changed()
    tell(`${inWords(chosen())} ${values.length + parts.length === 1 ? 'has' : 'have'} a name now. Undo takes it back.`)
    props.close()
  }
  return (
    <Sheet title="Name what repeats" close={props.close}>
      <Show
        when={found.values.length + found.parts.length > 0}
        fallback={<p>Nothing without a name is in this design three times or more.</p>}
      >
        <form
          class="stack"
          onSubmit={(e) => {
            e.preventDefault()
            work.run(name)
          }}
        >
          <p class="hint">The design looks as before. Later you change a colour or a component once, and all follow.</p>
          <div class="screens repeats">
            <Show when={found.values.length > 0}>
              <h3>Values</h3>
              <For each={found.values}>
                {(v) => {
                  const key = `${v.job} ${v.value}`
                  return (
                    <div class="row">
                      <input
                        type="checkbox"
                        aria-label={`Name ${v.value}`}
                        checked={!left().includes(key)}
                        onChange={(e) => turn(key, e.currentTarget.checked)}
                      />
                      <Show when={isColor(v.value)}>
                        <i class="chip" style={{ background: v.value }} />
                      </Show>
                      <input
                        type="text"
                        class="input"
                        aria-label={`Name of ${v.value}`}
                        value={v.name}
                        maxlength="40"
                        disabled={left().includes(key)}
                        onInput={(e) => names.set(key, e.currentTarget.value)}
                      />
                      <span class="hint" title={v.value}>
                        <span class="mono">{v.value}</span>
                        <br />
                        {jobs[v.job]}, {v.count} times
                      </span>
                    </div>
                  )
                }}
              </For>
            </Show>
            <Show when={found.parts.length > 0}>
              <h3>Components</h3>
              <For each={found.parts}>
                {(p) => {
                  const key = p.ids[0] ?? ''
                  return (
                    <div class="row">
                      <input
                        type="checkbox"
                        aria-label={`Make a component of ${p.name}`}
                        checked={!left().includes(key)}
                        onChange={(e) => turn(key, e.currentTarget.checked)}
                      />
                      <ComponentPicture
                        s={s}
                        html={() => s.engine('html', { ids: [key], title: '', theme: theme(), use: 'play' })}
                      />
                      <input
                        type="text"
                        class="input"
                        aria-label={`Name of the component ${p.name}`}
                        value={p.name}
                        maxlength="80"
                        disabled={left().includes(key)}
                        onInput={(e) => names.set(key, e.currentTarget.value)}
                      />
                      <span class="hint count">{p.ids.length} times</span>
                    </div>
                  )
                }}
              </For>
            </Show>
          </div>
          <Trouble of={work} />
          <div class="row">
            <Act
              of={work}
              class="btn main push"
              text="Give them names"
              now="Naming"
              disabled={chosen().values.length + chosen().parts.length === 0}
            />
          </div>
        </form>
      </Show>
    </Sheet>
  )
}
