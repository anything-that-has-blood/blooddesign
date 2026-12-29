import { Link, Unlink } from 'bloodicons/nodes'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { Icon } from '../ui'
import type { Track } from './engine'
import { Num, Pick, Text } from './fields'
import type { Studio } from './studio'

type Values = {
  css: (k: string) => string
  val: (k: string) => string
  set: (key: string) => (to: string, group?: string) => void
  setAll: (rules: Record<string, string>, group?: string) => void
}

const MOST = 24
const kinds = [
  { id: 'share', text: 'Share' },
  { id: 'fixed', text: 'Fixed' },
  { id: 'fits', text: 'Fit content' },
]
const sides = (way: string) => [
  { id: '', text: `${way} Stretch` },
  { id: 'start', text: `${way} Start` },
  { id: 'center', text: `${way} Centre` },
  { id: 'end', text: `${way} End` },
]
const known = (value: string) => (/^(stretch|normal)$/.test(value) ? '' : value.replace(/^flex-/, ''))
const bounded = (text: string, least: number) =>
  Math.min(MOST, Math.max(least, Math.round(Number.parseFloat(text)) || least))

/** The columns or the rows of a grid: how many, and how large each is. */
function Tracks(props: Values & { s: Studio; of: 'columns' | 'rows' }) {
  const { s } = props
  const key = () => `grid-template-${props.of}`
  const name = () => (props.of === 'columns' ? 'Columns' : 'Rows')
  const one = () => (props.of === 'columns' ? 'Column' : 'Row')
  const [open, setOpen] = createSignal(false)
  const tracks = createMemo(() => s.engine('tracks', { css: props.css(key()) }))
  const alike = () => (tracks() ?? []).every((t, _, all) => t.kind === 'share' && t.size === all[0]?.size)
  const write = (next: Track[], group = '') => props.set(key())(s.engine('tracks_css', { tracks: next }), group)
  const count = (text: string, group: string) => {
    const all = tracks() ?? []
    const many = text === '' ? 0 : bounded(text, props.of === 'columns' ? 1 : 0)
    const last = all.at(-1) ?? { kind: 'share', size: 1 }
    write(
      Array.from({ length: many }, (_, i) => all[i] ?? last),
      group,
    )
  }
  const change = (at: number, to: Partial<Track>, group = '') =>
    write(
      (tracks() ?? []).map((t, i) => (i === at ? { ...t, ...to } : t)),
      group,
    )
  return (
    <Show
      when={tracks()}
      fallback={<Text title={name()} mono value={props.css(key())} set={(to) => props.set(key())(to)} />}
    >
      {(all) => (
        <>
          <div class="pair">
            <Num
              label={name()}
              title={name()}
              unit=""
              min={props.of === 'columns' ? 1 : 0}
              value={all().length === 0 ? '' : String(all().length)}
              empty="Auto"
              set={count}
            />
            <Show when={all().length > 0 && alike()}>
              <button type="button" class="btn plain small" onClick={() => setOpen(!open())}>
                <Icon of={open() ? Link : Unlink} size={14} /> {open() ? 'All the same' : `Each ${one().toLowerCase()}`}
              </button>
            </Show>
          </div>
          <Show when={all().length > 0 && (open() || !alike())}>
            <For each={all()} keyed={false}>
              {(t, i) => (
                <div class="pair">
                  <Num
                    label={String(i + 1)}
                    title={`Size of ${one().toLowerCase()} ${i + 1}`}
                    unit={t().kind === 'share' ? 'fr' : 'px'}
                    min={t().kind === 'share' ? 1 : 0}
                    off={t().kind === 'fits'}
                    value={t().kind === 'fits' ? '' : `${t().size}${t().kind === 'share' ? 'fr' : 'px'}`}
                    set={(to, group) => change(i, { size: Number.parseFloat(to) || 1 }, group)}
                  />
                  <Pick
                    title={`${one()} ${i + 1}`}
                    value={t().kind}
                    options={kinds}
                    set={(to) => {
                      if (to === 'share') change(i, { kind: to, size: 1 })
                      if (to === 'fixed') change(i, { kind: to, size: 120 })
                      if (to === 'fits') change(i, { kind: to, size: 1 })
                    }}
                  />
                </div>
              )}
            </For>
          </Show>
        </>
      )}
    </Show>
  )
}

/** How a grid lays out what is in it. */
export function GridRows(props: Values & { s: Studio }) {
  /** The space down and across. `gap` may name both. */
  const gap = (side: 'row' | 'column') => {
    const both = props.val('gap').split(' ')
    return props.val(`${side}-gap`) || (side === 'row' ? both[0] : both.at(-1)) || ''
  }
  const space = (side: 'row' | 'column') => (to: string, group: string) => {
    const other = side === 'row' ? 'column' : 'row'
    props.setAll({ gap: '', [`${other}-gap`]: gap(other), [`${side}-gap`]: to }, group)
  }
  return (
    <>
      <Tracks {...props} of="columns" />
      <Tracks {...props} of="rows" />
      <div class="pair">
        <Num label="↔" title="Gap between columns" min={0} value={gap('column')} empty="0" set={space('column')} />
        <Num label="↕" title="Gap between rows" min={0} value={gap('row')} empty="0" set={space('row')} />
      </div>
      <div class="pair">
        <Pick
          title="Alignment across, in each cell"
          value={known(props.css('justify-items'))}
          options={sides('↔')}
          set={props.set('justify-items')}
        />
        <Pick
          title="Alignment down, in each cell"
          value={known(props.css('align-items'))}
          options={sides('↕')}
          set={props.set('align-items')}
        />
      </div>
    </>
  )
}

/** How many cells a value of `grid-column` or `grid-row` takes, or the value itself when it says something else. */
const spanOf = (value: string): string => {
  const span = /^span (\d+)$/.exec(value)?.[1]
  if (span) return span
  const [, from, to] = /^(\d+) ?\/ ?(\d+)$/.exec(value) ?? []
  if (from && to && Number(to) > Number(from)) return String(Number(to) - Number(from))
  return /^(auto|1)?$/.test(value) ? '' : value
}

/** How many columns and rows a layer takes in the grid that it is in. */
export function CellRow(props: Values) {
  const change = (key: string) => (to: string, group: string) => {
    const many = /^\d+(\.\d+)?$/.test(to) ? bounded(to, 1) : 0
    props.set(key)(many > 0 ? (many === 1 ? '' : `span ${many}`) : to, group)
  }
  return (
    <div class="pair">
      <Num
        label="Columns"
        title="Columns that it takes"
        unit=""
        min={1}
        value={spanOf(props.val('grid-column'))}
        empty="1"
        set={change('grid-column')}
      />
      <Num
        label="Rows"
        title="Rows that it takes"
        unit=""
        min={1}
        value={spanOf(props.val('grid-row'))}
        empty="1"
        set={change('grid-row')}
      />
    </div>
  )
}
