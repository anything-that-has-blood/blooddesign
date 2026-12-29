import {
  Bold,
  Check,
  type IconNode,
  Italic,
  Link,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Unlink,
} from 'bloodicons/nodes'
import { createMemo, For, onSettled, Show, untrack } from 'solid-js'
import { Icon, tell } from '../ui'
import { Color } from './color'
import type { Key } from './letters'
import { keys } from './menus'
import type { Studio } from './studio'
import { type Chosen, isOn, MIXED, type Words } from './words'

const marks: { key: Key; text: string; press: string; icon: IconNode }[] = [
  { key: 'weight', text: 'Bold', press: 'Ctrl B', icon: Bold },
  { key: 'slope', text: 'Italic', press: 'Ctrl I', icon: Italic },
  { key: 'under', text: 'Underline', press: 'Ctrl U', icon: Underline },
  { key: 'strike', text: 'Strike through', press: 'Ctrl Shift X', icon: Strikethrough },
]

/** What somebody typed for an address, as the design keeps it. Empty: it does not take it. */
const addressOf = (s: Studio, text: string): string => {
  const mail = /^[^\s@/:]+@[^\s@/:]+$/.test(text)
  const known = /^([a-z][a-z\d+.-]*:|#)/i.test(text) && !/^[\w.-]+:\d/.test(text)
  return s.engine('link', { id: known ? text : `${mail ? 'mailto:' : 'https://'}${text}` })
}

/** Stands at the selected words of the text that somebody writes in, and changes only them. */
export function WordBar(props: { s: Studio; words: Words }) {
  const { words } = props
  return <Show when={words.chosen.see()}>{(chosen) => <Bar s={props.s} words={words} chosen={chosen()} />}</Show>
}

function Bar(props: { s: Studio; words: Words; chosen: Chosen }) {
  const { s, words } = props
  const look = () => props.chosen.look
  /** A line under the whole text cannot be taken away from a part of it. */
  const fixed = (key: Key) =>
    (key === 'under' && props.chosen.base.lines.includes('underline')) ||
    (key === 'strike' && props.chosen.base.lines.includes('line-through'))
  const color = createMemo(() => look().color)
  return (
    <div
      class={['note word-bar', { below: props.chosen.below }]}
      role="toolbar"
      tabindex="-1"
      aria-label="Selected words"
      style={{ '--x': props.chosen.x, '--y': props.chosen.y }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') words.focus()
      }}
    >
      <Show
        when={!words.asking.see()}
        fallback={<Address s={s} words={words} value={look().href === MIXED ? '' : look().href} />}
      >
        <For each={marks}>
          {(m) => (
            <button
              type="button"
              title={fixed(m.key) ? `${m.text}: the whole text has it` : `${m.text} (${keys(m.press)})`}
              aria-label={m.text}
              aria-pressed={isOn(props.chosen, m.key) ? 'true' : 'false'}
              disabled={fixed(m.key)}
              onClick={() => words.toggle(m.key)}
            >
              <Icon of={m.icon} size={15} />
            </button>
          )}
        </For>
        <Color
          label="Colour of the words"
          value={color() === MIXED ? '' : color()}
          empty={getComputedStyle(s.canvas.el(s.canvas.typing) ?? document.body).color}
          tokens={s.about.see().tokens}
          set={(to, group) => words.set('color', to, group)}
        />
        <button
          type="button"
          title={`Link (${keys('Ctrl K')})`}
          aria-label="Link"
          aria-pressed={look().href ? 'true' : 'false'}
          onClick={() => words.ask()}
        >
          <Icon of={Link} size={15} />
        </button>
        <button
          type="button"
          title="Take the styles away"
          aria-label="Take the styles away"
          onClick={() => words.clear()}
        >
          <Icon of={RemoveFormatting} size={15} />
        </button>
      </Show>
    </div>
  )
}

function Address(props: { s: Studio; words: Words; value: string }) {
  const { words } = props
  let field: HTMLInputElement | undefined
  onSettled(() => {
    if (!field) return
    // Only once: the selection is measured again while somebody types an address.
    field.value = untrack(() => props.value)
    field.focus({ preventScroll: true })
    field.select()
  })
  const take = () => {
    const text = field?.value.trim() ?? ''
    const to = text && addressOf(props.s, text)
    if (text && !to) {
      tell('A link begins with https:// or mailto:')
      return
    }
    words.set('href', to)
    words.focus()
  }
  return (
    <>
      <input
        ref={field}
        aria-label="Address of the link"
        placeholder="https://"
        inputmode="url"
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          take()
        }}
      />
      <button type="button" title="Set the link" aria-label="Set the link" onClick={take}>
        <Icon of={Check} size={15} />
      </button>
      <Show when={props.value}>
        <button
          type="button"
          title="Take the link away"
          aria-label="Take the link away"
          onClick={() => {
            words.set('href', '')
            words.focus()
          }}
        >
          <Icon of={Unlink} size={15} />
        </button>
      </Show>
    </>
  )
}
