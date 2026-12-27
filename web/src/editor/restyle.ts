import { tell } from '../ui'
import type { DesignNode, Seen, Style } from './engine'
import { type Studio, setOp } from './studio'
import { changesFor, looksOf } from './styles'

/** What the first picked layer has at this moment. The panel shows it a frame later. */
export const lookNow = (s: Studio): Style => s.engine('seen', { id: s.picked.now[0] ?? '' })?.look ?? {}

/** Gives styles to every picked layer, each from what it has now, as one step. `make` names the styles that it decides about. */
export const restyle = (
  s: Studio,
  make: (look: Style, seen: Seen) => { keys: string[]; to: Style },
  group = '',
  ids = s.picked.now,
) =>
  s.change(
    ids.flatMap((id) => {
      const seen = s.engine('seen', { id })
      if (!seen) return []
      const { keys, to } = make(seen.look, seen)
      const copy = seen.inside !== '' || seen.node.kind === 'instance'
      return changesFor(seen.look, keys, to, copy).map(([key, value]) => setOp(id, `style.${key}`, value))
    }),
    group,
  )

/** Layers of one sort understand the same fill and type. A copy is what its component is. */
const sortOf = (s: Studio, node: DesignNode): string => {
  const { kind } = (node.kind === 'instance' && s.engine('seen', { id: node.of ?? '' })?.node) || node
  return kind === 'text' || kind === 'image' || kind === 'svg' ? kind : 'frame'
}

let kept: { look: Style; sort: string } | undefined
export const hasStyle = () => kept !== undefined

export const copyStyle = (s: Studio) => {
  const seen = s.engine('seen', { id: s.picked.now[0] ?? '' })
  if (!seen) return
  kept = { look: seen.look, sort: sortOf(s, seen.node) }
  tell('The style is copied.')
}

/** Gives the picked layers the looks of the copied one: fill, border, corners, effects and type, but no place and no size. */
export const pasteStyle = (s: Studio) => {
  const from = kept
  if (!s.may || s.picked.now.length === 0) return
  if (!from) {
    tell('Copy the style of a layer first.')
    return
  }
  restyle(s, (_, seen) => ({ keys: looksOf(sortOf(s, seen.node) === from.sort), to: from.look }))
}
