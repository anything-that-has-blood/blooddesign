import { For, Show } from 'solid-js'
import { fonts } from './fonts'
import type { Studio } from './studio'

/** The typefaces that people brought: those of the workspace, and those that are in the design. */
export const broughtTo = (s: Studio) => [
  ...new Set([...s.fonts.see().map((f) => f.family), ...s.about.see().faces.map((f) => f.family)]),
]

/** A name that needs quotes gets them. */
export const quoted = (s: Studio, to: string) =>
  /^[\w -]+$/.test(to) && (to.includes(' ') || broughtTo(s).includes(to)) ? `"${to}"` : to

/** What a field for a font offers. */
export function FontList(props: { s: Studio; id: string; values?: boolean }) {
  const { s } = props
  return (
    <datalist id={props.id}>
      <Show when={props.values}>
        <For each={s.about.see().tokens.filter((t) => t.kind === 'font')}>
          {(t) => <option value={`var(--${t.name})`}>{t.value}</option>}
        </For>
      </Show>
      <For each={broughtTo(s)}>{(f) => <option value={f}>Yours</option>}</For>
      <For each={fonts}>{(f) => <option value={f} />}</For>
    </datalist>
  )
}
