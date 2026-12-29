import { Portal } from '@solidjs/web'
import { ChevronRight, type IconNode } from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { Icon } from '../ui'
import { round } from './engine'

/** A small window next to what opened it. */
export function Pop(props: { at: HTMLElement; close: () => void; children: Piece }) {
  let box: HTMLDivElement | undefined
  onSettled(() => {
    if (!box) return
    const at = props.at.getBoundingClientRect()
    const { width, height } = box.getBoundingClientRect()
    const left = at.left > innerWidth / 2 ? at.left - width - 10 : at.right + 10
    box.style.left = `${Math.max(8, Math.min(left, innerWidth - width - 8))}px`
    box.style.top = `${Math.max(8, Math.min(at.top - 20, innerHeight - height - 8))}px`
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && !box?.contains(e.target) && !props.at.contains(e.target)) props.close()
    }
    const out = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      props.close()
    }
    addEventListener('pointerdown', away, true)
    addEventListener('keydown', out, true)
    return () => {
      removeEventListener('pointerdown', away, true)
      removeEventListener('keydown', out, true)
    }
  })
  return (
    <Portal>
      <div class="pop" ref={box}>
        {props.children}
      </div>
    </Portal>
  )
}

/** What somebody typed for a length: a number, a small sum, or anything that CSS takes. */
const lengthOf = (text: string, unit: string): string => {
  const t = text.trim()
  if (t === '') return ''
  if (/^-?[\d.]+$/.test(t)) return `${Number.parseFloat(t)}${unit}`
  const sum = /^(-?[\d.]+)(?:px)?\s*([-+*/])\s*([\d.]+)$/.exec(t)
  if (!sum) return t
  const a = Number.parseFloat(sum[1] ?? '')
  const b = Number.parseFloat(sum[3] ?? '')
  const is = { '+': a + b, '-': a - b, '*': a * b, '/': b === 0 ? a : a / b }[sum[2] ?? ''] ?? a
  return `${round(is, 100)}${unit}`
}

/** A length. Drag its letter, use the arrows, or type a number, a sum, or a value such as `50%` or `var(--gap)`. */
export function Num(props: {
  label: string | IconNode
  title: string
  value: string
  empty?: string
  unit?: string
  step?: number
  min?: number
  off?: boolean
  set: (to: string, group: string) => void
}) {
  const unit = () => props.unit ?? 'px'
  const shown = createMemo(() => {
    const v = props.value
    return unit() && v.endsWith(unit()) && /^-?[\d.]+$/.test(v.slice(0, -unit().length))
      ? v.slice(0, -unit().length)
      : v
  })
  const start = () => Number.parseFloat(props.value || props.empty || '0') || 0
  const step = (from: number, by: number, group: string) => {
    const size = props.step ?? 1
    const own = /^-?[\d.]+(%|em|rem|deg)$/.exec(props.value)?.[1] ?? unit()
    const to = Math.max(props.min ?? -1e6, round(from + by * size, 1000))
    props.set(`${to}${own}`, group)
    return to
  }
  const scrub = (e: PointerEvent & { currentTarget: HTMLElement }) => {
    if (props.off) return
    e.preventDefault()
    const el = e.currentTarget
    const from = start()
    const group = `scrub${e.timeStamp}`
    let moved = 0
    el.setPointerCapture(e.pointerId)
    el.onpointermove = (m) => {
      moved += m.movementX
      step(from, Math.round(moved / 2) * (m.shiftKey ? 10 : 1), group)
    }
    el.onpointerup = () => {
      el.onpointermove = null
      if (moved === 0) el.parentElement?.querySelector('input')?.select()
    }
  }
  return (
    <div class={props.off ? 'field off' : 'field'} title={props.title}>
      <span
        class={typeof props.label === 'string' && props.label.length > 2 ? 'grab word' : 'grab'}
        onPointerDown={scrub}
        aria-hidden="true"
      >
        {typeof props.label === 'string' ? props.label : <Icon of={props.label} size={14} />}
      </span>
      <input
        aria-label={props.title}
        value={shown()}
        placeholder={props.empty ? lengthOf(props.empty, '').replace(/px$/, '') : ''}
        disabled={props.off}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.currentTarget.value = shown()
            e.currentTarget.blur()
          }
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          step(
            Number.parseFloat(e.currentTarget.value) || start(),
            (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1),
            'arrows',
          )
        }}
        onChange={(e) => props.set(lengthOf(e.currentTarget.value, unit()), '')}
      />
    </div>
  )
}

export function Text(props: {
  title: string
  value: string
  empty?: string
  list?: string
  mono?: boolean
  mark?: Piece
  set: (to: string) => void
}) {
  return (
    <div class="field">
      <input
        class={props.mono ? 'mono' : ''}
        aria-label={props.title}
        title={props.title}
        value={props.value}
        placeholder={props.empty ?? ''}
        list={props.list}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onChange={(e) => props.set(e.currentTarget.value.trim())}
      />
      {props.mark}
    </div>
  )
}

export type Option = { id: string; text: string }

export function Pick(props: { title: string; value: string; options: Option[]; set: (to: string) => void }) {
  const known = () => props.options.some((o) => o.id === props.value)
  return (
    <div class="field">
      <select
        aria-label={props.title}
        title={props.title}
        value={props.value}
        onChange={(e) => props.set(e.currentTarget.value)}
      >
        {!known() && <option value={props.value}>{props.value}</option>}
        <For each={props.options}>
          {(o) => (
            <option value={o.id} selected={o.id === props.value}>
              {o.text}
            </option>
          )}
        </For>
      </select>
    </div>
  )
}

/** A few choices as pictures, of which one can be on. */
export function Choices(props: {
  title: string
  value: string
  options: { id: string; text: string; icon: IconNode }[]
  set: (to: string) => void
}) {
  return (
    <fieldset class="choices" aria-label={props.title}>
      <For each={props.options}>
        {(o) => (
          <button
            type="button"
            title={o.text}
            aria-label={o.text}
            aria-pressed={props.value === o.id ? 'true' : 'false'}
            onClick={() => props.set(props.value === o.id ? '' : o.id)}
          >
            <Icon of={o.icon} size={15} />
          </button>
        )}
      </For>
    </fieldset>
  )
}

/** One group of settings. With `folded` it is a single line until somebody opens it, or until `folded` gets false. */
export function Part(props: { title: string; more?: Piece; folded?: boolean; children?: Piece }) {
  const [open, setOpen] = createSignal(false)
  if (props.folded !== undefined)
    return (
      <section class="part-of">
        <button
          type="button"
          class="folder"
          aria-expanded={open() || !props.folded ? 'true' : 'false'}
          onClick={() => setOpen(!open())}
        >
          <h3>{props.title}</h3>
          <Icon of={ChevronRight} size={14} />
        </button>
        <Show when={open() || !props.folded}>
          {props.children}
          {props.more}
        </Show>
      </section>
    )
  return (
    <section class="part-of">
      <header>
        <h3>{props.title}</h3>
        {props.more}
      </header>
      {props.children}
    </section>
  )
}
