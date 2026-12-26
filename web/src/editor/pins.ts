import { round, type Style } from './engine'

/** The edges that a free node keeps its distance to when its frame gets another size. */
export type Hold = 'start' | 'end' | 'both' | 'middle'
export type Holds = { x: Hold; y: Hold }
export type Place = { x: number; y: number; w: number; h: number }

const css = (n: number) => `${round(n, 100)}px`
const axes = {
  x: { start: 'left', end: 'right', size: 'width' },
  y: { start: 'top', end: 'bottom', size: 'height' },
} as const
const set = (value: string | undefined) => value !== undefined && value !== '' && value !== 'auto'

const holdOf = (style: Style, axis: 'x' | 'y'): Hold => {
  const { start, end } = axes[axis]
  if (/^(50%|calc\(50%)/.test(style[start] ?? '')) return 'middle'
  if (!set(style[end])) return 'start'
  return set(style[start]) && !set(style[axes[axis].size]) ? 'both' : set(style[start]) ? 'start' : 'end'
}
export const holdsOf = (style: Style): Holds => ({ x: holdOf(style, 'x'), y: holdOf(style, 'y') })
export const isPinned = ({ x, y }: Holds) => x !== 'start' || y !== 'start'

/** How far the middle of a node is from the middle of its frame. */
export const offMiddle = (value: string): string => {
  const [, sign = '', by = '0'] = /^calc\(50% ([-+]) ([\d.]+)px\)$/.exec(value) ?? []
  return `${sign === '-' && by !== '0' ? '-' : ''}${by}px`
}
export const fromMiddle = (by: number) =>
  by === 0 ? '50%' : `calc(50% ${by < 0 ? '-' : '+'} ${round(Math.abs(by), 100)}px)`

/** The styles that put a node at a place in a frame of the size `room`, held as `want` says. */
export const pinned = (style: Style, box: Place, room: { w: number; h: number }, want = holdsOf(style)): Style => {
  const out: Style = {}
  const was = holdsOf(style)
  for (const axis of ['x', 'y'] as const) {
    const { start, end, size } = axes[axis]
    const at = box[axis]
    const long = axis === 'x' ? box.w : box.h
    const all = axis === 'x' ? room.w : room.h
    const hold = want[axis]
    out[start] = hold === 'end' ? '' : hold === 'middle' ? fromMiddle(round(at + long / 2 - all / 2, 100)) : css(at)
    out[end] = hold === 'end' || hold === 'both' ? css(all - at - long) : ''
    if (hold === 'both') out[size] = ''
    else if (was[axis] === 'both') out[size] = css(long)
  }
  const half = (hold: Hold) => (hold === 'middle' ? '-50%' : '0px')
  if (want.x === 'middle' || want.y === 'middle') out.translate = `${half(want.x)} ${half(want.y)}`
  else if (style.translate?.includes('-50%')) out.translate = ''
  return out
}
