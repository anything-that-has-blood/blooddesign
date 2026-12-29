import { Pipette } from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { Icon } from '../ui'
import { clamp } from './canvas'
import type { Token } from './engine'
import { Pop } from './fields'

/** Hue from 0 to 360, and saturation, brightness and opacity from 0 to 1. */
type Hsva = { h: number; s: number; v: number; a: number }

const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })

/** Any colour that CSS knows, as red, green, blue and opacity. */
export const rgbaOf = (color: string): [number, number, number, number] => {
  if (!probe) return [0, 0, 0, 1]
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = '#000'
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 255] = probe.getImageData(0, 0, 1, 1).data
  return [r, g, b, a / 255]
}

const hsvaOf = (color: string): Hsva => {
  const [r, g, b, a] = rgbaOf(color)
  const most = Math.max(r, g, b)
  const span = most - Math.min(r, g, b)
  const h = span === 0 ? 0 : most === r ? ((g - b) / span) % 6 : most === g ? (b - r) / span + 2 : (r - g) / span + 4
  return { h: (h * 60 + 360) % 360, s: most === 0 ? 0 : span / most, v: most / 255, a }
}

const hexOf = ({ h, s, v, a }: Hsva): string => {
  const part = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
  }
  const two = (n: number) => n.toString(16).padStart(2, '0')
  return `#${two(part(5))}${two(part(3))}${two(part(1))}${a < 0.995 ? two(Math.round(a * 255)) : ''}`
}

export const isColor = (text: string) => CSS.supports('color', text)

declare global {
  interface Window {
    EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> }
  }
}

function Picker(props: { value: string; set: (to: string) => void }) {
  const [now, setNow] = createSignal(hsvaOf(props.value))
  let shown = props.value
  const change = (part: Partial<Hsva>) => {
    const to = { ...now(), ...part }
    setNow(to)
    shown = hexOf(to)
    props.set(shown)
  }
  const drag = (then: (x: number, y: number) => void) => (e: PointerEvent & { currentTarget: HTMLElement }) => {
    const el = e.currentTarget
    const at = el.getBoundingClientRect()
    const tell = (m: PointerEvent) =>
      then(clamp((m.clientX - at.left) / at.width, 0, 1), clamp((m.clientY - at.top) / at.height, 0, 1))
    el.setPointerCapture(e.pointerId)
    tell(e)
    el.onpointermove = tell
    el.onpointerup = () => {
      el.onpointermove = null
    }
  }
  const hue = () => `hsl(${now().h} 100% 50%)`
  const pickFromScreen = async () => {
    const got = window.EyeDropper && (await new window.EyeDropper().open().catch(() => undefined))
    if (got) change({ ...hsvaOf(got.sRGBHex), a: 1 })
  }
  return (
    <div class="picker">
      <div
        class="shade-field"
        style={{ 'background-color': hue() }}
        onPointerDown={drag((s, y) => change({ s, v: 1 - y }))}
      >
        <i style={{ left: `${now().s * 100}%`, top: `${(1 - now().v) * 100}%` }} />
      </div>
      <div class="row">
        <Show when={window.EyeDropper}>
          <button
            type="button"
            class="btn plain icon small"
            aria-label="Take a colour from the screen"
            onClick={pickFromScreen}
          >
            <Icon of={Pipette} size={15} />
          </button>
        </Show>
        <div class="tracks">
          <div class="track hues" onPointerDown={drag((x) => change({ h: Math.min(359.9, x * 360) }))}>
            <i style={{ left: `${(now().h / 360) * 100}%` }} />
          </div>
          <div
            class="track clear"
            style={{ '--to': hexOf({ ...now(), a: 1 }) }}
            onPointerDown={drag((a) => change({ a }))}
          >
            <i style={{ left: `${now().a * 100}%` }} />
          </div>
        </div>
      </div>
      <input
        class="input mono"
        aria-label="Colour as text"
        value={hexOf(now())}
        onKeyDown={(e) => e.stopPropagation()}
        onChange={(e) => {
          const text = e.currentTarget.value.trim()
          const color = isColor(text) ? text : `#${text}`
          if (!isColor(color)) return
          setNow(hsvaOf(color))
          props.set(color)
        }}
      />
    </div>
  )
}

export const tokenOf = (value: string): string => /^var\(--([\w-]+)\)$/.exec(value.trim())?.[1] ?? ''

/** A colour: a swatch that opens the picker, and its value as text. */
export function Color(props: {
  label: string
  value: string
  empty?: string
  tokens: Token[]
  mark?: Piece
  set: (to: string, group: string) => void
}) {
  const [open, setOpen] = createSignal<HTMLElement>()
  const token = createMemo(() => tokenOf(props.value))
  const shown = createMemo(() => {
    const name = token()
    return name ? (props.tokens.find((t) => t.name === name)?.value ?? '') : props.value
  })
  const colors = () => props.tokens.filter((t) => t.kind === 'color')
  const type = (text: string) => {
    const value = text.trim()
    if (value === '' || isColor(value) || value.startsWith('var(')) props.set(value, '')
    else if (isColor(`#${value}`)) props.set(`#${value}`, '')
  }
  return (
    <div class="field color">
      <button
        type="button"
        class="swatch"
        aria-label={`${props.label}: open the picker`}
        title={props.label}
        onClick={(e) => setOpen(open() ? undefined : e.currentTarget)}
      >
        <i style={{ background: shown() || props.empty || 'none' }} />
      </button>
      <input
        aria-label={props.label}
        value={token() || props.value}
        placeholder={props.empty ? hexOf(hsvaOf(props.empty)) : 'None'}
        class={token() ? 'named' : ''}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onChange={(e) => type(e.currentTarget.value)}
      />
      {props.mark}
      <Show when={open()} keyed>
        {(at) => (
          <Pop at={at} close={() => setOpen(undefined)}>
            <Picker value={shown() || props.empty || '#808080'} set={(to) => props.set(to, 'color')} />
            <Show when={colors().length > 0}>
              <p class="hint">Values of this design</p>
              <div class="tokens">
                <For each={colors()}>
                  {(t) => (
                    <button
                      type="button"
                      title={t.name}
                      aria-label={t.name}
                      class={t.name === token() ? 'on' : ''}
                      style={{ background: t.value }}
                      onClick={() => props.set(`var(--${t.name})`, '')}
                    />
                  )}
                </For>
              </div>
            </Show>
          </Pop>
        )}
      </Show>
    </div>
  )
}
