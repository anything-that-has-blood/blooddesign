import { MoveLeft, MoveRight } from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createMemo, Show } from 'solid-js'
import { Color } from './color'
import type { Seen } from './engine'
import { Choices, Num, Part } from './fields'
import { attrOf, type Drawing, lined, readDrawing, straightOf, thickened, withAttr } from './path'
import { canOpen, redraw } from './shapes'
import type { Studio } from './studio'

/** The drawings of these nodes, if all of them are lines or paths that can be changed here. */
export const drawingsOf = (all: Seen[]): Drawing[] => {
  const found = all.map(({ node, inside }) =>
    node.kind === 'svg' && inside === '' ? readDrawing(node.text ?? '') : undefined,
  )
  return found.every((d) => d !== undefined) ? found : []
}

/** What can be changed about the lines and paths that are picked. The control for their colour comes from outside. */
export function LinesPart(props: { s: Studio; all: Seen[]; children: Piece }) {
  const drawings = createMemo(() => drawingsOf(props.all))
  const lines = createMemo(() => {
    const all = drawings().map(straightOf)
    return all.every((d) => d !== undefined) ? all : []
  })
  const width = () => {
    const [first, ...more] = drawings()
    return first && more.every((d) => d.width === first.width) ? `${first.width}px` : 'Mixed'
  }
  const fill = () => {
    const [first = '', ...more] = drawings().map((d) => attrOf(d, 'fill') || '#000000')
    return more.some((f) => f !== first) ? 'Mixed' : first === 'none' ? '' : first
  }
  const heads = (side: 'start' | 'end') => (
    <Choices
      title={side === 'start' ? 'Arrow head at the start' : 'Arrow head at the end'}
      value={lines().every((l) => l[side]) ? side : ''}
      options={[
        {
          id: side,
          text: side === 'start' ? 'Arrow head at the start' : 'Arrow head at the end',
          icon: side === 'start' ? MoveLeft : MoveRight,
        },
      ]}
      set={(to) =>
        redraw(props.s, (d) => {
          const straight = straightOf(d)
          return straight && lined(d, { ...straight, [side]: to !== '' })
        })
      }
    />
  )
  return (
    <Part title={lines().length > 0 ? 'Line' : 'Path'}>
      <div class="pair">
        <Show when={drawings().some((d) => d.width > 0)}>
          <Num
            label="≡"
            title="Thickness"
            value={width()}
            min={0.5}
            step={0.5}
            set={(to, group) => {
              const thick = Math.min(Number.parseFloat(to), 1000)
              if (thick > 0) redraw(props.s, (d) => (d.width > 0 ? thickened(d, thick) : undefined), group)
            }}
          />
        </Show>
        <Show when={lines().length > 0}>
          <div class="row">
            {heads('start')}
            {heads('end')}
          </div>
        </Show>
      </div>
      {props.children}
      <Show when={lines().length === 0}>
        <Color
          label="Colour inside the path"
          value={fill()}
          tokens={props.s.about.see().tokens}
          set={(to, group) => redraw(props.s, (d) => withAttr(d, 'fill', to || 'none'), group)}
        />
      </Show>
      <Show when={drawings().length === 1 && drawings().every(canOpen)}>
        <button type="button" class="btn small" onClick={() => props.s.shapes?.open(props.s.picked.now[0] ?? '')}>
          Change the points
        </button>
      </Show>
    </Part>
  )
}
