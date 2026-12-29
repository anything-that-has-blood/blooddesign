import { createSignal, For, Show } from 'solid-js'
import type { CodeLink, Component } from './engine'
import { Part } from './fields'
import type { Studio } from './studio'
import { familyOf, properties } from './variants'

const nothing: CodeLink = { from: '', name: '' }

/** `size=large` on a line of its own for each property. A value may have anything in it but a new line. */
const asLines = (props: Record<string, string>) =>
  Object.entries(props)
    .map(([name, value]) => `${name}=${value}`)
    .join('\n')

const fromLines = (text: string): Record<string, string> =>
  Object.fromEntries(
    text
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line): [string, string] => {
        const at = line.indexOf('=')
        return at < 0 ? [line.trim(), 'true'] : [line.slice(0, at).trim(), line.slice(at + 1).trim()]
      }),
  )

/** The one of a family that has the link, because its variants share it. */
export const holderOf = (all: Component[], id: string): Component | undefined => {
  const own = all.find((c) => c.id === id)
  return own?.stands_for ? own : (familyOf(all, id).find((c) => c.stands_for) ?? own)
}

/** Which code a component stands for: a component of a library, or a file of the repository. */
export function CodePart(props: { s: Studio; id: string }) {
  const { s } = props
  const all = () => s.about.see().components
  const holder = () => holderOf(all(), props.id)
  const kept = () => holder()?.stands_for ?? nothing
  // What cannot be kept yet, such as a package without a name.
  const [draft, setDraft] = createSignal<CodeLink>()
  const [why, setWhy] = createSignal('')
  const now = () => draft() ?? kept()
  const variants = () => {
    const known = properties(familyOf(all(), props.id)).flatMap((p) => p.values.map((value) => `${p.name}=${value}`))
    return [...new Set(['', ...known, ...Object.keys(now().props ?? {})])]
  }
  const keep = (part: Partial<CodeLink>) => {
    const next = { ...now(), ...part }
    const text = next.from === '' && next.name === '' ? '' : JSON.stringify(next)
    const trouble = s.engine('code_trouble', { id: text })
    if (trouble !== '') {
      setDraft(next)
      setWhy(next.from === '' || next.name === '' ? '' : trouble)
      return
    }
    s.set('stands_for', text, '', [holder()?.id ?? props.id])
    // The next field begins with what the design has. With the next frame that would be too late, and it would take the link away.
    s.drawNow()
    setDraft(undefined)
    setWhy('')
  }
  return (
    <Part title="Code" folded={kept().from === '' && draft() === undefined}>
      <p class="hint">In React, this component is used in place of the layers.</p>
      <label class="row variant">
        <span>From</span>
        <input
          class="input"
          value={now().from}
          placeholder="antd"
          title="A package, or a file of the repository such as src/components/Button.tsx"
          onChange={(e) => keep({ from: e.currentTarget.value.trim() })}
        />
      </label>
      <label class="row variant">
        <span>Name</span>
        <input
          class="input"
          value={now().name}
          placeholder="Button"
          title="What the package or the file calls it"
          onChange={(e) => keep({ name: e.currentTarget.value.trim() })}
        />
      </label>
      <label class="row variant">
        <span>Words</span>
        <input
          class="input"
          value={now().text ?? ''}
          placeholder="children"
          title="Where the words of a copy go: children, or a property such as title"
          onChange={(e) => keep({ text: e.currentTarget.value.trim() })}
        />
      </label>
      <Show when={why()}>
        <p class="trouble" role="alert">
          {why()}
        </p>
      </Show>
      <Show when={now().from !== ''}>
        <p class="hint">Properties in code, one on each line, such as size=large</p>
        <For each={variants()}>
          {(variant) => (
            <label class="row variant">
              <span title={variant}>{variant || 'Always'}</span>
              <textarea
                class="input"
                rows="1"
                spellcheck={false}
                value={asLines(now().props?.[variant] ?? {})}
                onChange={(e) => keep({ props: { ...now().props, [variant]: fromLines(e.currentTarget.value) } })}
              />
            </label>
          )}
        </For>
      </Show>
    </Part>
  )
}
