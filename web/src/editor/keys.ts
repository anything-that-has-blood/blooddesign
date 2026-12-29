import * as todo from './commands'
import { crop, imageOf } from './crop'
import type { Way } from './engine'
import { isField, isText, write } from './gestures'
import { copyStyle, pasteStyle } from './restyle'
import type { Studio, Tool } from './studio'

const tools: Record<string, Tool> = {
  v: 'move',
  h: 'hand',
  f: 'frame',
  r: 'box',
  o: 'oval',
  t: 'text',
  l: 'line',
  p: 'pen',
  c: 'note',
}

const combines: Record<string, Way> = { KeyU: 'union', KeyS: 'subtract', KeyI: 'intersect', KeyX: 'exclude' }

/** The keys that work while somebody comments: they move the view, choose a tool or lead out again. */
const isReading = (e: KeyboardEvent, key: string) =>
  e.ctrlKey || e.metaKey
    ? ['0', '+', '=', '-', '\\'].includes(key)
    : !e.altKey && (key in tools || '+-=?'.includes(key) || key === 'escape' || (e.shiftKey && /^[\d!@#]$/.test(key)))

export const takeKeys = (
  s: Studio,
  more: { play: () => void; pictures: () => void; help: () => void; panels: () => void },
): (() => void) => {
  const { canvas } = s
  const ways: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }

  const withCtrl = (e: KeyboardEvent, key: string): (() => void) | undefined => {
    if (key === 'z') return () => s.step(!e.shiftKey)
    if (key === 'y') return () => s.step(false)
    if (key === 'd') return () => todo.duplicate(s)
    if (key === 'a') return () => s.pick(mates())
    if (key === 'g') return () => (e.shiftKey ? todo.ungroup(s) : todo.group(s))
    if (key === 'h' && e.shiftKey) return () => todo.flip(s, 'hidden')
    if (key === 'l' && e.shiftKey) return () => todo.flip(s, 'locked')
    if (e.code === 'KeyK' && e.altKey) return () => todo.makeComponent(s)
    const way = e.altKey && !e.shiftKey && combines[e.code]
    if (way && todo.canCombine(s)) return () => todo.combine(s, way)
    if (e.code === 'KeyC' && e.altKey) return () => copyStyle(s)
    if (e.code === 'KeyV' && e.altKey) return () => pasteStyle(s)
    if (key === ']') return () => todo.order(s, 'forward')
    if (key === '[') return () => todo.order(s, 'backward')
    if (key === '0') return () => todo.zoomTo(s, 1)
    if (key === '=' || key === '+') return () => todo.zoomBy(s, 1)
    if (key === '-') return () => todo.zoomBy(s, -1)
    if (key === '\\') return more.panels
    if (key === 'enter') return more.play
    return undefined
  }

  const mates = (): string[] => {
    const [id] = s.picked.now
    const holder = id ? canvas.el(id)?.parentElement : canvas.world
    return [...(holder?.children ?? [])].flatMap((el) =>
      el instanceof HTMLElement && el.dataset.id ? [el.dataset.id] : [],
    )
  }

  const plain = (e: KeyboardEvent, key: string): (() => void) | undefined => {
    const way = ways[e.key]
    if (way) return () => s.may && todo.nudge(s, way[0] * (e.shiftKey ? 10 : 1), way[1] * (e.shiftKey ? 10 : 1))
    if (e.shiftKey) {
      if (e.code === 'Digit1') return () => todo.showAll(s)
      if (e.code === 'Digit2') return () => todo.showPicked(s)
      if (e.code === 'Digit0') return () => todo.zoomTo(s, 1)
      if (key === 'a') return () => todo.layOut(s)
      if (key === 'l') return s.may ? () => s.tool.set('arrow') : undefined
      if (key === 'i') return more.pictures
      if (key === '?') return more.help
    }
    const [id = ''] = s.picked.now
    if (key === 'enter') {
      if (e.target !== canvas.stage && e.target !== document.body) return undefined
      return () => {
        if (e.shiftKey) return s.pick([canvas.parent(id)].filter((one) => one !== ''))
        if (isText(s, id)) return write(s, id)
        if (s.shapes?.open(id)) return
        if (imageOf(s, id)) return crop(s, id)
        const [kid] = todo.kidsOf(s, id)
        if (kid) s.pick(todo.kidsOf(s, id))
      }
    }
    if (key === 'delete' || key === 'backspace') return () => todo.remove(s)
    if (key === ']') return () => todo.order(s, 'front')
    if (key === '[') return () => todo.order(s, 'back')
    if (key === '+' || key === '=') return () => todo.zoomBy(s, 1)
    if (key === '-') return () => todo.zoomBy(s, -1)
    if (key === 'escape')
      return () => {
        if (s.tool.now !== 'move') s.tool.set('move')
        else s.pick([canvas.parent(id)].filter((one) => one !== ''))
      }
    if (/^\d$/.test(key) && id && !e.shiftKey) return () => s.set('style.opacity', key === '0' ? '' : `0.${key}`)
    const tool = tools[key]
    if (tool && (s.may || tool === 'move' || tool === 'hand' || (tool === 'note' && s.stays)))
      return () => s.tool.set(tool)
    return undefined
  }

  const withAlt = (e: KeyboardEvent): (() => void) | undefined => {
    const way = ways[e.key]?.[0]
    if (!way) return undefined
    return () => {
      const all = mates()
      const to = all[(all.indexOf(s.picked.now[0] ?? '') + way + all.length) % all.length]
      if (to) s.pick([to])
    }
  }

  const press = (e: KeyboardEvent) => {
    if (e.defaultPrevented || isField(e.target) || document.querySelector('dialog[open], .menu, .play')) return
    if (s.shapes?.key(e)) {
      e.preventDefault()
      return
    }
    const key = e.key.toLowerCase()
    if (s.tool.now === 'note' && !isReading(e, key)) return
    const work = e.ctrlKey || e.metaKey ? withCtrl(e, key) : e.altKey ? withAlt(e) : plain(e, key)
    if (!work) return
    e.preventDefault()
    work()
  }

  const copy = (e: ClipboardEvent) => {
    if (isField(e.target) || todo.roots(s).length === 0 || !getSelection()?.isCollapsed) return
    e.preventDefault()
    e.clipboardData?.setData('text/plain', todo.copied(s))
    if (e.type === 'cut' && s.may) todo.remove(s)
  }
  const paste = (e: ClipboardEvent) => {
    if (isField(e.target) || s.tool.now === 'note') return
    const files = [...(e.clipboardData?.files ?? [])]
    e.preventDefault()
    if (files.length > 0) todo.addPictures(s, files)
    else todo.paste(s, e.clipboardData?.getData('text/plain') ?? '', e.clipboardData?.getData('text/html') ?? '')
  }
  const drop = (e: DragEvent) => {
    const files = [...(e.dataTransfer?.files ?? [])]
    if (files.length > 0 && s.tool.now !== 'note') todo.addPictures(s, files)
  }
  const over = (e: DragEvent) => e.preventDefault()

  addEventListener('keydown', press)
  document.addEventListener('copy', copy)
  document.addEventListener('cut', copy)
  document.addEventListener('paste', paste)
  canvas.stage.addEventListener('drop', drop)
  canvas.stage.addEventListener('dragover', over)
  return () => {
    removeEventListener('keydown', press)
    document.removeEventListener('copy', copy)
    document.removeEventListener('cut', copy)
    document.removeEventListener('paste', paste)
  }
}
