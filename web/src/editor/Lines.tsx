import { MoveLeft, MoveRight } from 'lucide'
import { createMemo, Show } from 'solid-js'
import type { Seen } from './engine'
import { Choices, Num, Part } from './fields'
import { type Drawing, lined, readDrawing, straightOf, thickened } from './path'
import { redraw } from './shapes'
import type { Studio } from './studio'

/** What can be changed about the lines and paths that are picked, if all of them are such. */
export function LinesPart(props: { s: Studio; all: Seen[] }) {
  const drawings = createMemo<Drawing[]>(() => {
    const all = props.all.map(({ node }) =>
      node.kind === 'svg' && props.s.picked.see().every((id) => !id.includes('/'))
        ? readDrawing(node.text ?? '')
        : undefined,
    )
    return all.every((d) => d !== undefined) ? all : []
  })
  const lines = createMemo(() => {
    const all = drawings().map(straightOf)
    return all.every((d) => d !== undefined) ? all : []
  })
  const width = () => {
    const [first, ...more] = drawings()
    return first && more.every((d) => d.width === first.width) ? `${first.width}px` : 'Mixed'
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
    <Show when={drawings().some((d) => d.width > 0)}>
      <Part title={lines().length > 0 ? 'Line' : 'Path'}>
        <div class="pair">
          <Num
            label="≡"
            title="Thickness"
            value={width()}
            min={0.5}
            step={0.5}
            set={(to, group) => {
              const thick = Number.parseFloat(to)
              if (thick > 0)
                redraw(props.s, (d) => (d.width > 0 ? thickened(d, Math.min(thick, 1000)) : undefined), group)
            }}
          />
          <Show when={lines().length > 0}>
            <div class="row">
              {heads('start')}
              {heads('end')}
            </div>
          </Show>
        </div>
      </Part>
    </Show>
  )
}
