import { createEffect, createRoot } from 'solid-js'
import { track } from '../insights'
import { tell } from '../ui'
import { clamp, type Point } from './canvas'
import { pageOf } from './commands'
import { type Op, px, round, type Style } from './engine'
import { isField } from './gestures'
import { type Studio, setOp } from './studio'

/**
 * Choosing which part of an image shows. The choice is plain CSS. As long as the image is not larger than it takes to fill its
 * place, `object-position` says it all. A larger one lies in a frame that cuts it off, with its place and size in per cent of
 * that frame: so it looks the same on the canvas, in a picture, in code and in Godot, and it follows when the frame gets
 * another size.
 */

/** How many times larger than its place an image can get. */
const MOST = 10

/** The image and its window, in the measure of the design, from the upper left corner of the window. */
type Room = { w: number; h: number }
type Lying = { x: number; y: number; w: number; h: number }

const percent = (n: number) => `${round(n * 100, 100)}%`

/** The least size with which an image fills a window. */
const filling = (room: Room, shape: number): Room =>
  room.w / room.h > shape ? { w: room.w, h: room.w / shape } : { w: room.h * shape, h: room.h }

/** Puts an image where it leaves no part of its window empty. */
export const held = (at: Lying, room: Room): Lying => ({
  ...at,
  x: clamp(at.x, room.w - at.w, 0),
  y: clamp(at.y, room.h - at.h, 0),
})

/** Makes an image larger or smaller, and keeps the point `at` of the window where it is. */
export const zoomed = (now: Lying, room: Room, shape: number, zoom: number, at: Point): Lying => {
  const least = filling(room, shape)
  const k = (least.w * clamp(zoom, 1, MOST)) / now.w
  return held({ x: at.x - (at.x - now.x) * k, y: at.y - (at.y - now.y) * k, w: now.w * k, h: now.h * k }, room)
}

/** Where `object-position` puts one side of an image. */
const offset = (words: string | undefined, room: number, size: number): number =>
  words?.endsWith('%') ? ((room - size) * px(words)) / 100 : words?.endsWith('px') ? px(words) : (room - size) / 2

/** The frame that cuts an image off, if that is all it does. */
const windowOf = (el: HTMLElement): HTMLElement | undefined => {
  const holder = el.parentElement
  if (!(el instanceof HTMLImageElement) || holder?.dataset.kind !== 'frame' || holder.childElementCount !== 1)
    return undefined
  const cuts = holder.style.overflow === 'hidden' && el.style.position === 'absolute'
  const inside = ['left', 'top', 'width', 'height'].every((k) => el.style.getPropertyValue(k).endsWith('%'))
  return cuts && inside ? holder : undefined
}

/** Whether a frame is only there to cut an image off. People take both for one thing. */
export const isWindow = (el: Element | null | undefined): boolean => {
  const only = el?.firstElementChild
  return only instanceof HTMLElement && windowOf(only) === el
}

/** The nodes that a pointer can pick, without an image whose frame stands for both. */
export const asOne = (s: Studio, chain: string[]): string[] =>
  isWindow(s.canvas.el(chain.at(-2) ?? '')) ? chain.slice(0, -1) : chain

/** The image that somebody means who has picked `id`: itself, or the only thing in a frame that cuts it off. */
export const imageOf = (s: Studio, id: string): string => {
  const el = s.canvas.el(id)
  if (el instanceof HTMLImageElement) return id
  const only = el?.firstElementChild
  return isWindow(el) && only instanceof HTMLElement ? (only.dataset.id ?? '') : ''
}

/** Where the window of an image is, and how the image lies in it now. */
const readRoom = (s: Studio, id: string, img: HTMLImageElement) => {
  const holder = windowOf(img)
  const outer = holder ?? img
  const box = s.canvas.box(holder ? (holder.dataset.id ?? '') : id)
  if (!box) return undefined
  const look = getComputedStyle(img)
  const pad = (side: string) => (holder ? 0 : px(look.getPropertyValue(`padding-${side}`)))
  const room = {
    w: box.w - (outer.offsetWidth - outer.clientWidth) - pad('left') - pad('right'),
    h: box.h - (outer.offsetHeight - outer.clientHeight) - pad('top') - pad('bottom'),
  }
  const shape = img.naturalWidth / img.naturalHeight
  if (!(room.w > 0 && room.h > 0 && shape > 0)) return undefined
  const part = (k: string, whole: number) => (px(img.style.getPropertyValue(k)) / 100) * whole
  const inner = holder
    ? { x: part('left', room.w), y: part('top', room.h), w: part('width', room.w), h: part('height', room.h) }
    : { x: 0, y: 0, ...room }
  const size = filling(inner, shape)
  const [across, down] = look.objectPosition.split(' ')
  const lying = { x: inner.x + offset(across, inner.w, size.w), y: inner.y + offset(down, inner.h, size.h), ...size }
  const zoom = size.w / filling(room, shape).w
  return {
    room,
    shape,
    holder,
    lying: zoomed(lying, room, shape, zoom, { x: 0, y: 0 }),
    place: { ...box, x: box.x + outer.clientLeft + pad('left'), y: box.y + outer.clientTop + pad('top') },
    edge: { x: outer.clientLeft + pad('left'), y: outer.clientTop + pad('top') },
    round: getComputedStyle(outer).borderRadius,
  }
}
type Read = NonNullable<ReturnType<typeof readRoom>>

const styleOps = (id: string, style: Style): Op[] =>
  Object.entries(style).map(([k, value]) => setOp(id, `style.${k}`, value))

/** What belongs to the place of an image, and goes over to the frame that it gets. The rest is about the image itself. */
const OWN = [
  'object-fit',
  'object-position',
  'display',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
]

/** Puts a frame in the place of an image, and the image into it. */
const wrapped = (s: Studio, id: string, inside: Style): { ops: Op[]; frame: string } | undefined => {
  const node = s.engine('seen', { id })?.node
  const box = s.canvas.box(id)
  if (!node || !box) return undefined
  const frame = s.fresh()
  const was = node.style ?? {}
  const style: Style = Object.fromEntries(Object.entries(was).filter(([k]) => !OWN.includes(k)))
  // An image has a size of its own where nobody gave it one, and a frame has not.
  const given = (v: string | undefined) => v !== undefined && !/^(auto|fit-content|max-content|min-content)$/.test(v)
  const [wide, high] = [round(box.w, 100), round(box.h, 100)]
  if (!given(style.height) && !given(style['aspect-ratio'])) {
    if (given(style.width)) style['aspect-ratio'] = `${wide} / ${high}`
    else style.height = `${high}px`
  }
  if (!given(style.width)) style.width = `${wide}px`
  style.overflow = 'hidden'
  const gone = [...Object.keys(was)].filter((k) => !(k in inside)).map((k) => [k, ''])
  const { hover = {}, press = {}, link = '', motion = '', theme = '', option = '', backdrop = false } = node
  const ops: Op[] = [
    {
      op: 'add',
      node: {
        id: frame,
        kind: 'frame',
        parent: s.canvas.parent(id) || pageOf(s),
        name: node.name || 'Image',
        style,
        hover,
        press,
        link,
        motion,
        theme,
        option,
        backdrop,
        hidden: node.hidden ?? false,
        locked: node.locked ?? false,
      },
      before: id,
    },
    { op: 'move', id, parent: frame },
    ...styleOps(id, { ...Object.fromEntries(gone), ...inside }),
    ...Object.keys(hover).map((k) => setOp(id, `hover.${k}`, '')),
    ...Object.keys(press).map((k) => setOp(id, `press.${k}`, '')),
    ...['link', 'motion', 'theme', 'option', 'backdrop', 'locked', 'hidden'].map((k) => setOp(id, k, '')),
  ]
  return { ops, frame }
}

/** Writes down how an image lies, as one step. */
const keep = (s: Studio, id: string, { room, shape, holder }: Read, at: Lying) => {
  const least = filling(room, shape)
  if (!holder && at.w < least.w * 1.002) {
    const share = (x: number, space: number) => (Math.abs(space) < 0.01 ? 0.5 : x / space)
    const across = percent(share(at.x, room.w - at.w))
    const down = percent(share(at.y, room.h - at.h))
    const place = across === '50%' && down === '50%' ? '' : `${across} ${down}`
    s.change(styleOps(id, { 'object-fit': 'cover', 'object-position': place }))
    return
  }
  const inside: Style = {
    position: 'absolute',
    left: percent(at.x / room.w),
    top: percent(at.y / room.h),
    width: percent(at.w / room.w),
    height: percent(at.h / room.h),
    'object-fit': 'cover',
  }
  if (holder) {
    s.change(styleOps(id, { ...inside, 'object-position': '' }))
    return
  }
  const made = wrapped(s, id, inside)
  if (!made) return
  s.change(made.ops)
  s.drawNow()
  s.pick([made.frame])
}

const make = (name: string, into: Element, tag = 'div') => {
  const el = document.createElement(tag)
  el.className = name
  into.append(el)
  return el
}

/** Lets somebody move and zoom an image in its place, until Enter, Escape or a click somewhere else. */
export const crop = (s: Studio, picked: string) => {
  const id = imageOf(s, picked)
  const img = s.canvas.el(id)
  const { stage, notes } = s.canvas
  if (!s.may || !(img instanceof HTMLImageElement) || stage.classList.contains('cropping')) return
  if (!img.complete || img.naturalWidth === 0) {
    tell('This image is not there to crop. Look at its address.')
    return
  }
  const first = readRoom(s, id, img)
  if (!first) return
  let read = first
  let now = read.lying
  let changed = false
  track('crop')
  s.pick([read.holder?.dataset.id ?? id])

  // Only an image that a frame can take in gets larger: not a part of an instance, and not a component.
  const seen = s.engine('seen', { id })?.node
  const grows = read.holder !== undefined || (!id.includes('/') && !seen?.component)

  // It lies among the notes, which follow the view by themselves.
  const over = make('note live-note crop', notes)
  const ghost = make('crop-ghost', over)
  const pane = make('crop-pane', over)
  const pictures = [ghost, pane].map((into) => {
    const one = make('', into, 'img') as HTMLImageElement
    one.alt = ''
    one.draggable = false
    one.src = img.currentSrc || img.src
    return one
  })
  const bar = make('live-note crop-bar', stage)
  bar.setAttribute('role', 'toolbar')
  bar.setAttribute('aria-label', 'Crop')
  const slider = document.createElement('input')
  if (grows) {
    Object.assign(slider, { type: 'range', min: '0', max: '1', step: 'any', title: 'Zoom of the image' })
    slider.setAttribute('aria-label', 'Zoom of the image')
    bar.append(slider)
  }
  const button = (text: string, name: string, then: () => void) => {
    const el = make(name, bar, 'button') as HTMLButtonElement
    el.type = 'button'
    el.textContent = text
    el.addEventListener('click', then)
  }

  const zoom = () => now.w / filling(read.room, read.shape).w
  let asked = 0
  /** Shows how the image lies: once for each picture of the screen, and without measuring anything. */
  const show = () => {
    asked ||= requestAnimationFrame(() => {
      asked = 0
      const { room } = read
      const at = `left:${(now.x / room.w) * 100}%;top:${(now.y / room.h) * 100}%;width:${(now.w / room.w) * 100}%;height:${(now.h / room.h) * 100}%`
      for (const one of pictures) one.style.cssText = at
      if (document.activeElement !== slider || !changed) slider.value = String(Math.log(zoom()) / Math.log(MOST))
    })
  }
  const lay = () => {
    const { place, room } = read
    const values = {
      '--x': place.x,
      '--y': place.y,
      '--w': room.w,
      '--h': room.h,
      '--turn': `${place.turn}deg`,
      '--mx': place.w / 2 - read.edge.x,
      '--my': place.h / 2 - read.edge.y,
    }
    for (const [k, v] of Object.entries(values)) over.style.setProperty(k, String(v))
    pane.style.borderRadius = read.round
    show()
  }
  const put = (to: Lying) => {
    now = to
    changed = true
    show()
  }
  const zoomTo = (to: number, at: Point = { x: read.room.w / 2, y: read.room.h / 2 }) =>
    grows && put(zoomed(now, read.room, read.shape, to, at))

  /** A place of the window of the browser, from the corner of the window of the image. */
  const inside = (e: { clientX: number; clientY: number }): Point => {
    const { x, y } = s.canvas.point(e)
    const { place, edge } = read
    const mid = { x: place.x - edge.x + place.w / 2, y: place.y - edge.y + place.h / 2 }
    const a = (-place.turn * Math.PI) / 180
    const dx = x - mid.x
    const dy = y - mid.y
    return {
      x: mid.x + dx * Math.cos(a) - dy * Math.sin(a) - place.x,
      y: mid.y + dx * Math.sin(a) + dy * Math.cos(a) - place.y,
    }
  }

  let drag: { id: number; from: Point; was: Lying; moved: boolean } | undefined
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return
    drag = { id: e.pointerId, from: inside(e), was: now, moved: false }
    over.setPointerCapture(e.pointerId)
    over.classList.add('held')
    stage.focus({ preventScroll: true })
    e.preventDefault()
  }
  const move = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return
    const at = inside(e)
    const { from, was } = drag
    drag.moved ||= Math.hypot(at.x - from.x, at.y - from.y) * s.canvas.view.z > (e.pointerType === 'touch' ? 8 : 3)
    if (!drag.moved) return
    put(held({ ...was, x: was.x + at.x - from.x, y: was.y + at.y - from.y }, read.room))
  }
  const drop = () => {
    drag = undefined
    over.classList.remove('held')
  }
  const up = () => {
    const last = drag
    drop()
    // A click beside the window ends it, also where the rest of the image lies.
    const { w, h } = read.room
    if (last && !last.moved && (last.from.x < 0 || last.from.y < 0 || last.from.x > w || last.from.y > h)) done()
  }
  const wheel = (e: WheelEvent) => {
    if (!grows || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    e.stopPropagation()
    const unit = e.deltaMode === 1 ? 20 : 1
    zoomTo(zoom() * Math.exp(-clamp(e.deltaY * unit, -40, 40) * 0.0095), inside(e))
  }

  const end = () => {
    cancelAnimationFrame(asked)
    stopWatching()
    removeEventListener('pointerdown', away, true)
    removeEventListener('keydown', keys, true)
    stage.classList.remove('cropping')
    img.classList.remove('hollow')
    over.remove()
    bar.remove()
    if (!isField(document.activeElement)) stage.focus({ preventScroll: true })
  }
  const done = () => {
    end()
    if (changed && s.canvas.el(id)) keep(s, id, read, now)
    s.drawNow()
  }
  const away = (e: PointerEvent) => {
    if (!stage.isConnected) {
      end()
      return
    }
    const on = e.target instanceof Node && (over.contains(e.target) || bar.contains(e.target))
    if (!on && e.button === 0) done()
  }
  const ways: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }
  const keys = (e: KeyboardEvent) => {
    if (!stage.isConnected) {
      end()
      return
    }
    if (e.altKey || ['Shift', 'Control', 'Meta', 'Tab', ' '].includes(e.key)) return
    const way = e.target === slider ? undefined : ways[e.key]
    // A button of the bar does what it says.
    if (e.key === 'Enter' && e.target instanceof HTMLButtonElement && bar.contains(e.target)) {
      e.stopImmediatePropagation()
      return
    }
    if (e.ctrlKey || e.metaKey) {
      if (['+', '-', '=', '0'].includes(e.key)) return
      if (e.key.toLowerCase() !== 'z') {
        done()
        return
      }
      end()
    } else if (e.key === 'Escape') end()
    else if (e.key === 'Enter') done()
    else if (e.key === '+' || e.key === '=') zoomTo(zoom() * 1.1)
    else if (e.key === '-') zoomTo(zoom() / 1.1)
    else if (way) {
      const far = e.shiftKey ? 10 : 1
      put(held({ ...now, x: now.x + way[0] * far, y: now.y + way[1] * far }, read.room))
    } else if (e.target === slider || (e.key.length > 1 && !/^(Delete|Backspace)$/.test(e.key))) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  /** Somebody else may change the design meanwhile: the window goes along, and ends when the image is gone. */
  const follow = () => {
    const still = s.canvas.el(id)
    const next = still === img ? readRoom(s, id, img) : undefined
    if (!next || !img.src || (next.holder === undefined) !== (read.holder === undefined)) {
      end()
      return
    }
    const size = zoom()
    const share = {
      x: (read.room.w / 2 - now.x) / now.w,
      y: (read.room.h / 2 - now.y) / now.h,
    }
    read = next
    if (!changed) now = next.lying
    else {
      const { w, h } = filling(next.room, next.shape)
      const to = { w: w * size, h: h * size }
      now = held({ ...to, x: next.room.w / 2 - share.x * to.w, y: next.room.h / 2 - share.y * to.h }, next.room)
    }
    for (const one of pictures) if (one.src !== img.src) one.src = img.src
    lay()
  }
  let watched = 0
  const stopWatching = createRoot((stop) => {
    createEffect(s.beat.see, () => {
      if (watched++ > 0) follow()
    })
    return stop
  })

  slider.addEventListener('input', () => zoomTo(MOST ** Number(slider.value)))
  button('Reset', 'btn small', () => {
    const { w, h } = filling(read.room, read.shape)
    put({ x: (read.room.w - w) / 2, y: (read.room.h - h) / 2, w, h })
  })
  button('Done', 'btn small main', done)
  over.addEventListener('pointerdown', down)
  over.addEventListener('pointermove', move)
  over.addEventListener('pointerup', up)
  over.addEventListener('pointercancel', drop)
  over.addEventListener('wheel', wheel, { passive: false })
  over.addEventListener('dblclick', (e) => e.stopPropagation())
  addEventListener('pointerdown', away, true)
  addEventListener('keydown', keys, true)
  stage.classList.add('cropping')
  img.classList.add('hollow')
  stage.focus({ preventScroll: true })
  lay()
}
