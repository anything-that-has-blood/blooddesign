import { ArrowUp, ChevronRight, Droplet, Layers2, Minus, Plus } from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { keepPicture } from '../api'
import { accent } from '../brand'
import { type Choice, Icon, menuUnder, tellWhy } from '../ui'
import { Color } from './color'
import type { Seen, Style } from './engine'
import { Num, type Option, Pick, Text } from './fields'
import { lookNow, restyle } from './restyle'
import type { Studio } from './studio'
import {
  blurOf,
  FILL_KEYS,
  type Fill,
  fillOf,
  plainColor,
  readFills,
  readShadow,
  readShadows,
  type Shadow,
  withBlur,
  writeFills,
  writeShadow,
} from './styles'

type Props = { s: Studio; all: Seen[]; first: Seen }

const differ = (props: Props, keys: string[]) =>
  props.all.some((n) => keys.some((key) => (n.look[key] ?? '') !== (props.first.look[key] ?? '')))

/** Moves one thing of a list up, takes it away, or puts another in its place. */
const raised = <T,>(all: T[], i: number): T[] =>
  all.flatMap((one, k) => (k === i ? [] : k === i - 1 ? all.slice(k, i + 1).reverse() : [one]))
const without = <T,>(all: T[], i: number): T[] => all.filter((_, k) => k !== i)
const instead = <T,>(all: T[], i: number, one: T): T[] => all.map((old, k) => (k === i ? one : old))

function UpAndAway(props: { what: string; first: boolean; up: () => void; away: () => void }) {
  return (
    <>
      <Show when={!props.first}>
        <button
          type="button"
          class="btn plain icon small"
          title="Move up"
          aria-label={`Move ${props.what} up`}
          onClick={() => props.up()}
        >
          <Icon of={ArrowUp} size={14} />
        </button>
      </Show>
      <button
        type="button"
        class="btn plain icon small"
        title="Take away"
        aria-label={`Take ${props.what} away`}
        onClick={() => props.away()}
      >
        <Icon of={Minus} size={14} />
      </button>
    </>
  )
}

// ── Shadows ──

const shadows: [string, string][] = [
  ['Low', '0px 1px 2px rgba(0,0,0,0.08)'],
  ['Middle', '0px 4px 12px rgba(0,0,0,0.10)'],
  ['High', '0px 12px 32px rgba(0,0,0,0.16)'],
  ['Highest', '0px 24px 64px rgba(0,0,0,0.22)'],
  ['Inside', 'inset 0px 1px 3px rgba(0,0,0,0.18)'],
]

export function Shadows(props: Props) {
  const { s } = props
  const value = () => props.first.look['box-shadow'] ?? ''
  const mixed = () => differ(props, ['box-shadow'])
  const all = createMemo(() => readShadows(value()))
  const [open, setOpen] = createSignal(0)
  const tokens = () => s.about.see().tokens
  const kindOf = (name: string) => tokens().find((t) => t.name === name)?.kind ?? ''
  const put = (list: string[], group = '') =>
    restyle(s, () => ({ keys: ['box-shadow'], to: { 'box-shadow': list.join(', ') } }), group)
  const now = () => readShadows(lookNow(s)['box-shadow'] ?? '') ?? []
  const add = (css: string) => {
    setOpen(0)
    put([css, ...(mixed() ? [] : now())])
  }
  const choices = (): Choice[] => [
    ...shadows.map(([text, css]) => ({ text, do: () => add(css) })),
    ...tokens()
      .filter((t) => t.kind === 'shadow')
      .map((t, i) => ({ text: t.name, line: i === 0, do: () => add(`var(--${t.name})`) })),
  ]
  return (
    <>
      <Show
        when={!mixed()}
        fallback={<p class="hint">These layers have different shadows. A new one replaces them.</p>}
      >
        <Show
          when={all()}
          fallback={<Text title="The shadows in CSS" mono value={value()} set={(to) => put(to ? [to] : [])} />}
        >
          <For each={all()} keyed={false}>
            {(css, i) => {
              const shadow = createMemo(() => readShadow(css(), kindOf))
              const what = () => (all()?.length === 1 ? 'the shadow' : `shadow ${i + 1}`)
              // Who may only view cannot press the button that opens it.
              const shown = () => !s.may || open() === i
              const change = (part: Partial<Shadow>, group = '') => {
                const old = readShadow(now()[i] ?? '', kindOf)
                if (!old) return
                const to = writeShadow({ ...old, ...part })
                if (CSS.supports('box-shadow', to)) put(instead(now(), i, to), group && `${group} shadow ${i}`)
              }
              const size = (key: 'x' | 'y' | 'blur' | 'spread') => (to: string, group: string) =>
                change({ [key]: to || '0px' }, group && `${group} ${key}`)
              return (
                <Show
                  when={shadow()}
                  fallback={
                    <div class="row">
                      <Text
                        title={`CSS of ${what()}`}
                        mono
                        value={css()}
                        set={(to) => put(to ? instead(now(), i, to) : without(now(), i))}
                      />
                      <UpAndAway
                        what={what()}
                        first={i === 0}
                        up={() => put(raised(now(), i))}
                        away={() => put(without(now(), i))}
                      />
                    </div>
                  }
                >
                  {(one) => (
                    <div class="stack-tight">
                      <div class="row">
                        <button
                          type="button"
                          class="folder opens"
                          title={css()}
                          aria-label={`Change ${what()}`}
                          aria-expanded={shown() ? 'true' : 'false'}
                          onClick={() => setOpen(shown() ? -1 : i)}
                        >
                          <Icon of={ChevronRight} size={14} />
                          <span>
                            {one().inset ? 'Inner' : 'Drop'}{' '}
                            {[one().x, one().y, one().blur].map((w) => w.replace(/px$/, '')).join(' ')}
                          </span>
                        </button>
                        <UpAndAway
                          what={what()}
                          first={i === 0}
                          up={() => {
                            put(raised(now(), i))
                            setOpen((now) => (now === i ? i - 1 : now === i - 1 ? i : now))
                          }}
                          away={() => put(without(now(), i))}
                        />
                      </div>
                      <Show when={shown()}>
                        <Pick
                          title="Kind of shadow"
                          value={one().inset ? 'inset' : ''}
                          options={[
                            { id: '', text: 'Drop shadow' },
                            { id: 'inset', text: 'Inner shadow' },
                          ]}
                          set={(to) => change({ inset: to === 'inset' })}
                        />
                        <div class="pair">
                          <Num label="X" title="Shadow to the right" value={one().x} set={size('x')} />
                          <Num label="Y" title="Shadow down" value={one().y} set={size('y')} />
                        </div>
                        <div class="pair">
                          <Num label={Droplet} title="Shadow blur" min={0} value={one().blur} set={size('blur')} />
                          <Num label="S" title="Shadow spread" value={one().spread} set={size('spread')} />
                        </div>
                        <Color
                          label="Colour of the shadow"
                          value={one().color}
                          tokens={tokens()}
                          set={(color, group) => change({ color }, group)}
                        />
                      </Show>
                    </div>
                  )}
                </Show>
              )
            }}
          </For>
        </Show>
      </Show>
      <Show when={mixed() || all()}>
        <button type="button" class="btn plain small in-row" onClick={(e) => menuUnder(e, choices())}>
          <Icon of={Plus} size={14} /> Shadow
        </button>
      </Show>
    </>
  )
}

// ── Fills ──

const COLOR = 'background-color'
const fits: Option[] = [
  { id: 'cover', text: 'Fill' },
  { id: 'contain', text: 'Fit' },
  { id: 'auto', text: 'Tile' },
]
const addressOf = (image: string) => /^url\(\s*(["']?)(.*)\1\s*\)$/i.exec(image)?.[2]

/** The gradients, pictures and colours that lie over the plain fill, the one on top first. */
export function Fills(props: Props & { children: Piece }) {
  const { s } = props
  let file: HTMLInputElement | undefined
  const look = () => props.first.look
  const mixed = () => differ(props, FILL_KEYS)
  const all = createMemo(() => readFills(look()))
  const tokens = () => s.about.see().tokens
  const put = (list: Fill[], group = '', ids = s.picked.now) =>
    restyle(
      s,
      (old) => ({ keys: [COLOR, ...FILL_KEYS], to: { [COLOR]: old[COLOR] ?? '', ...writeFills(list) } }),
      group,
      ids,
    )
  const now = () => readFills(lookNow(s)) ?? []
  const others = () => (mixed() ? [] : now())
  const add = (image: string) => put([{ image, size: '', position: '', repeat: '' }, ...others()])
  const cover = { size: 'cover', position: 'center', repeat: 'no-repeat' }
  const picture = (list: FileList | null) => {
    const [one] = list ?? []
    // Somebody may pick another layer while the picture is on its way.
    const ids = s.picked.now
    const below = others()
    if (one)
      keepPicture(s.opened.card.workspace, one).then(
        (src) => put([{ image: `url("${src}")`, ...cover }, ...below], '', ids),
        tellWhy,
      )
    if (file) file.value = ''
  }
  const choices = (): Choice[] => [
    { text: 'Colour', do: () => add(fillOf('rgba(0,0,0,0.2)')) },
    { text: 'Gradient', do: () => add(`linear-gradient(180deg, ${accent()}, #1a1918)`) },
    ...(s.stays ? [{ text: 'Picture', do: () => file?.click() }] : []),
  ]
  /** The style that holds what cannot be taken apart. */
  const whole = () => (look().background ? 'background' : 'background-image')
  const putWhole = (to: string) =>
    restyle(s, (old) => {
      const keys = [COLOR, ...FILL_KEYS]
      const now: Style = Object.fromEntries(Object.entries(old).filter(([key]) => keys.includes(key)))
      return { keys, to: { ...now, [whole()]: to } }
    })
  return (
    <>
      <Show when={!mixed()} fallback={<p class="hint">These layers have different fills. A new one replaces them.</p>}>
        <Show
          when={all()}
          fallback={<Text title="Gradient or picture in CSS" mono value={look()[whole()] ?? ''} set={putWhole} />}
        >
          <For each={all()} keyed={false}>
            {(fill, i) => {
              const what = () => (all()?.length === 1 ? 'the fill' : `fill ${i + 1}`)
              const change = (part: Partial<Fill>, group = '') => {
                const list = now()
                const old = list[i]
                if (old) put(instead(list, i, { ...old, ...part }), group && `${group} fill ${i}`)
              }
              const away = () => put(without(now(), i))
              const color = () => plainColor(fill().image)
              const address = () => addressOf(fill().image)
              return (
                <>
                  <div class="row">
                    <Show
                      when={color()}
                      fallback={
                        <>
                          <span class="swatch">
                            <i style={{ background: `${fill().image} center / cover` }} />
                          </span>
                          <Text
                            title={address() === undefined ? `CSS of ${what()}` : 'Address of the picture'}
                            mono
                            value={address() ?? fill().image}
                            set={(to) => {
                              if (to === '') away()
                              else change({ image: address() === undefined ? to : `url("${to}")` })
                            }}
                          />
                        </>
                      }
                    >
                      <Color
                        label={`Colour of ${what()}`}
                        value={color()}
                        tokens={tokens()}
                        set={(to, group) => (to === '' ? away() : change({ image: fillOf(to) }, group))}
                      />
                    </Show>
                    <UpAndAway what={what()} first={i === 0} up={() => put(raised(now(), i))} away={away} />
                  </div>
                  <Show when={address() !== undefined}>
                    <Pick
                      title="How the picture fills"
                      value={fill().size || 'auto'}
                      options={fits}
                      set={(to) =>
                        change(to === 'auto' ? { size: '', position: '', repeat: '' } : { ...cover, size: to })
                      }
                    />
                  </Show>
                </>
              )
            }}
          </For>
        </Show>
      </Show>
      {props.children}
      <Show when={mixed() || all()}>
        <button type="button" class="btn plain small in-row" onClick={(e) => menuUnder(e, choices())}>
          <Icon of={Plus} size={14} /> Fill
        </button>
      </Show>
      <input
        ref={file}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => picture(e.currentTarget.files)}
      />
    </>
  )
}

// ── Blur and blend ──

/** A blur of the layer, or of what is behind it. Other filters in the same value stay as they are. */
export function Blur(props: Props & { of: 'filter' | 'backdrop-filter' }) {
  const { s } = props
  const behind = () => props.of === 'backdrop-filter'
  const css = () => props.first.look[props.of] ?? ''
  const blur = createMemo(() => blurOf(css()))
  const value = () => (props.all.some((n) => blurOf(n.look[props.of] ?? '') !== blur()) ? 'Mixed' : (blur() ?? ''))
  return (
    <Num
      label={behind() ? Layers2 : Droplet}
      title={behind() ? 'Blur of what is behind. It shows where the fill lets something through' : 'Blur'}
      min={0}
      value={value()}
      empty="0"
      off={value() !== 'Mixed' && blur() === undefined}
      set={(to, group) => {
        const size = /^0[a-z]*$/.test(to) ? '' : to
        if (to === 'Mixed' || (size && !CSS.supports('filter', `blur(${size})`))) return
        restyle(
          s,
          (look) => ({ keys: [props.of], to: { [props.of]: withBlur(look[props.of] ?? '', size) } }),
          group && `${group} ${props.of}`,
        )
      }}
    />
  )
}

/** The filters in CSS, when there is more in them than a blur. */
export function MoreFilters(props: Props & { of: 'filter' | 'backdrop-filter' }) {
  const css = () => props.first.look[props.of] ?? ''
  const more = () => {
    const blur = blurOf(css())
    return blur === undefined || withBlur(css(), '') !== '' ? !/^(|none|initial)$/.test(css()) : false
  }
  return (
    <Show when={more() && !differ(props, [props.of])}>
      <Text
        title={props.of === 'filter' ? 'The filters in CSS' : 'The filters of what is behind, in CSS'}
        mono
        value={css()}
        set={(to) => restyle(props.s, () => ({ keys: [props.of], to: { [props.of]: to } }))}
      />
    </Show>
  )
}

const blends: Option[] = [
  ['', 'Normal'],
  ['darken', 'Darken'],
  ['multiply', 'Multiply'],
  ['color-burn', 'Colour burn'],
  ['lighten', 'Lighten'],
  ['screen', 'Screen'],
  ['color-dodge', 'Colour dodge'],
  ['overlay', 'Overlay'],
  ['soft-light', 'Soft light'],
  ['hard-light', 'Hard light'],
  ['difference', 'Difference'],
  ['exclusion', 'Exclusion'],
  ['hue', 'Hue'],
  ['saturation', 'Saturation'],
  ['color', 'Colour'],
  ['luminosity', 'Luminosity'],
].map(([id = '', text = '']) => ({ id, text }))

export function BlendMode(props: Props) {
  const key = 'mix-blend-mode'
  const now = () => (props.first.look[key] ?? '').replace(/^(normal|initial)$/, '')
  return (
    <Pick
      title="Blend mode"
      value={differ(props, [key]) ? 'Mixed' : now()}
      options={blends}
      set={(to) => to !== 'Mixed' && restyle(props.s, () => ({ keys: [key], to: { [key]: to } }))}
    />
  )
}

// ── The least and the most size ──

const limits = [
  { key: 'min-width', label: 'W≥', text: 'Min width' },
  { key: 'max-width', label: 'W≤', text: 'Max width' },
  { key: 'min-height', label: 'H≥', text: 'Min height' },
  { key: 'max-height', label: 'H≤', text: 'Max height' },
]

/** Min and max size. A field is there once somebody asks for it, or when it says something. */
export function Limits(props: Props & { val: (key: string) => string }) {
  const { s } = props
  let box: HTMLDivElement | undefined
  const [asked, setAsked] = createSignal({ id: '', keys: [] as string[] })
  const id = () => s.picked.see()[0] ?? ''
  const value = (key: string) => props.val(key).replace(/^(none|auto|initial)$/, '')
  // "Fill the frame" writes a least size of 0, which is no news for anybody.
  const shown = createMemo(() =>
    limits.filter(({ key }) => (asked().id === id() && asked().keys.includes(key)) || !/^(0(px)?)?$/.test(value(key))),
  )
  const rest = () => limits.filter((l) => !shown().includes(l))
  const ask = (key: string, text: string) => {
    setAsked({ id: id(), keys: [...(asked().id === id() ? asked().keys : []), key] })
    requestAnimationFrame(() => box?.querySelector<HTMLInputElement>(`[aria-label="${text}"]`)?.focus())
  }
  return (
    <>
      <Show when={shown().length > 0}>
        <div class="pair" ref={box}>
          <For each={shown()}>
            {({ key, label, text }) => (
              <Num
                label={label}
                title={text}
                min={0}
                value={value(key)}
                empty="None"
                set={(to, group) =>
                  to !== 'Mixed' &&
                  (to === '' || CSS.supports(key, to)) &&
                  restyle(s, () => ({ keys: [key], to: { [key]: to } }), group && `${group} ${key}`)
                }
              />
            )}
          </For>
        </div>
      </Show>
      <Show when={rest().length > 0}>
        <button
          type="button"
          class="btn plain small in-row"
          onClick={(e) =>
            menuUnder(
              e,
              rest().map((l) => ({ text: l.text, do: () => ask(l.key, l.text) })),
            )
          }
        >
          <Icon of={Plus} size={14} /> Min or max
        </button>
      </Show>
    </>
  )
}
