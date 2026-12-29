import { type Choice, tellWhy } from '../ui'
import * as todo from './commands'
import { crop, imageOf } from './crop'
import { saveGodot } from './godot'
import { openOptions } from './Options'
import { copyStyle, hasStyle, pasteStyle } from './restyle'
import { sizeChoices } from './Sizes'
import type { Studio } from './studio'
import { isDrawing, saveSvg } from './svg'

const mac = navigator.platform.startsWith('Mac')
export const keys = (text: string) =>
  mac ? text.replaceAll('Ctrl ', '⌘').replaceAll('Shift ', '⇧').replaceAll('Alt ', '⌥') : text

export const nodeMenu = (s: Studio): Choice[] => {
  const [id = ''] = s.picked.now
  const layer = s.layers.now.find((l) => l.id === id)
  const code: Choice[] = [
    { text: 'Copy as React', do: () => todo.copyCode(s, 'react'), line: true },
    { text: 'Copy as HTML', do: () => todo.copyCode(s, 'html') },
    ...(isDrawing(s, id) ? [{ text: 'Save as SVG', do: () => saveSvg(s, id) }] : []),
    { text: 'Save as a Godot scene', do: () => saveGodot(s, id).catch(tellWhy) },
  ]
  if (!s.may) return code
  return [
    { text: 'Copy', keys: keys('Ctrl C'), do: () => document.execCommand('copy') },
    { text: 'Duplicate', keys: keys('Ctrl D'), do: () => todo.duplicate(s) },
    { text: 'Copy style', keys: keys('Ctrl Alt C'), do: () => copyStyle(s) },
    ...(hasStyle() ? [{ text: 'Paste style', keys: keys('Ctrl Alt V'), do: () => pasteStyle(s) }] : []),
    ...sizeChoices(s, id),
    ...(layer?.depth === 0 && !layer.size ? [{ text: 'Options to choose from', do: () => openOptions(s, id) }] : []),
    { text: 'Bring to the front', keys: ']', line: true, do: () => todo.order(s, 'front') },
    { text: 'Send to the back', keys: '[', do: () => todo.order(s, 'back') },
    { text: 'Put in a frame', keys: keys('Ctrl G'), line: true, do: () => todo.group(s) },
    ...(todo.canCombine(s)
      ? [
          { text: 'Union', keys: keys('Ctrl Alt U'), line: true, do: () => todo.combine(s, 'union') },
          { text: 'Subtract', keys: keys('Ctrl Alt S'), do: () => todo.combine(s, 'subtract') },
          { text: 'Intersect', keys: keys('Ctrl Alt I'), do: () => todo.combine(s, 'intersect') },
          { text: 'Exclude', keys: keys('Ctrl Alt X'), do: () => todo.combine(s, 'exclude') },
        ]
      : []),
    ...(layer && layer.kind === 'frame' && layer.kids > 0
      ? [{ text: 'Take out of the frame', keys: keys('Ctrl Shift G'), do: () => todo.ungroup(s) }]
      : []),
    ...(layer?.kind === 'live'
      ? [{ text: 'Use it', do: () => s.canvas.use(id) }]
      : [{ text: 'Make it live', do: () => todo.makeLive(s) }]),
    ...(imageOf(s, id) ? [{ text: 'Crop the image', do: () => crop(s, id) }] : []),
    { text: 'Lay out', keys: keys('Shift A'), do: () => todo.layOut(s) },
    ...(layer?.kind === 'instance'
      ? [{ text: 'Make it independent', do: () => todo.detach(s) }]
      : layer?.component
        ? [{ text: 'Put a copy on the canvas', do: () => todo.place(s, id) }]
        : [{ text: 'Make a component', keys: keys('Ctrl Alt K'), do: () => todo.makeComponent(s) }]),
    ...code,
    { text: layer?.hidden ? 'Show' : 'Hide', keys: keys('Ctrl Shift H'), line: true, do: () => todo.flip(s, 'hidden') },
    { text: layer?.locked ? 'Unlock' : 'Lock', keys: keys('Ctrl Shift L'), do: () => todo.flip(s, 'locked') },
    { text: 'Delete', keys: 'Del', danger: true, line: true, do: () => todo.remove(s) },
  ]
}
