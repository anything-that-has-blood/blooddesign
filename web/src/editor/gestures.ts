import { tell } from '../ui'
import {
  around,
  type Box,
  bottom,
  clamp,
  clampZoom,
  type Handle,
  isHandle,
  type Line,
  type Point,
  right,
  type View,
} from './canvas'
import {
  add,
  duplicate,
  flows,
  inOrder,
  isLoose,
  origin,
  pageOf,
  paste,
  placeOps,
  placeStyle,
  roots,
  styleOf,
} from './commands'
import { asOne, crop, imageOf, isWindow } from './crop'
import { type Op, px, round, type Style } from './engine'
import { holdsOf, isPinned } from './pins'
import { Shapes, sizer, thinAt } from './shapes'
import { type Studio, setOp } from './studio'
import { Words } from './words'

/** Something that goes on while a button is held down. */
type Drag = { move: (e: PointerEvent) => void; end: (e: PointerEvent) => void; drop?: () => void }

/** How far a finger may move, in pixels, and still count as one that rests. */
const SHAKE = 8

const css = (n: number) => `${round(n, 100)}px`

// ── Snapping ──

type Stops = { x: number[]; y: number[]; boxes: Box[] }

const stopsOf = (boxes: Box[]): Stops => ({
  x: boxes.flatMap((b) => [b.x, b.x + b.w / 2, right(b)]),
  y: boxes.flatMap((b) => [b.y, b.y + b.h / 2, bottom(b)]),
  boxes,
})

const nearest = (stops: number[], mine: number[], reach: number): number | undefined => {
  let best: number | undefined
  for (const at of mine)
    for (const stop of stops) {
      const way = stop - at
      if (Math.abs(way) <= reach && (best === undefined || Math.abs(way) < Math.abs(best))) best = way
    }
  return best
}

/** The lines that show what a box now lines up with. */
const guides = (stops: Stops, box: Box): Line[] => {
  const lines: Line[] = []
  const near = (a: number, b: number) => Math.abs(a - b) < 0.05
  const xs = [box.x, box.x + box.w / 2, right(box)]
  const ys = [box.y, box.y + box.h / 2, bottom(box)]
  for (const x of xs) {
    const mates = stops.boxes.filter((b) => near(b.x, x) || near(b.x + b.w / 2, x) || near(right(b), x))
    if (mates.length === 0) continue
    const all = around([box, ...mates])
    lines.push({ x, y: all.y, length: all.h, upright: true })
  }
  for (const y of ys) {
    const mates = stops.boxes.filter((b) => near(b.y, y) || near(b.y + b.h / 2, y) || near(bottom(b), y))
    if (mates.length === 0) continue
    const all = around([box, ...mates])
    lines.push({ x: all.x, y, length: all.w, upright: false })
  }
  return lines
}

/** How far two boxes are from each other, or a box from the edges of the one around it. */
const distances = (a: Box, b: Box): Line[] => {
  const out: Line[] = []
  const across = (from: number, to: number, y: number) => {
    if (to - from > 0.5) out.push({ x: from, y, length: to - from, upright: false, text: String(round(to - from, 10)) })
  }
  const down = (from: number, to: number, x: number) => {
    if (to - from > 0.5) out.push({ x, y: from, length: to - from, upright: true, text: String(round(to - from, 10)) })
  }
  const holds = (o: Box, i: Box) => o.x <= i.x && o.y <= i.y && right(o) >= right(i) && bottom(o) >= bottom(i)
  const [outer, inner] = holds(a, b) ? [a, b] : holds(b, a) ? [b, a] : []
  if (outer && inner) {
    across(outer.x, inner.x, inner.y + inner.h / 2)
    across(right(inner), right(outer), inner.y + inner.h / 2)
    down(outer.y, inner.y, inner.x + inner.w / 2)
    down(bottom(inner), bottom(outer), inner.x + inner.w / 2)
    return out
  }
  const y = clamp(b.y + b.h / 2, a.y, bottom(a))
  const x = clamp(b.x + b.w / 2, a.x, right(a))
  across(right(a), b.x, y)
  across(right(b), a.x, y)
  down(bottom(a), b.y, x)
  down(bottom(b), a.y, x)
  return out
}

// ── Picking ──

/** What a click means: a node next to what is picked, or in it, and otherwise the outermost one in its artboard. */
const choose = (s: Studio, chain: string[], deep: boolean): string => {
  if (deep) return chain.at(-1) ?? ''
  const open = new Set<string>()
  for (const id of s.picked.now) for (const holder of s.canvas.chain(id).slice(0, -1)) open.add(holder)
  let best = chain[Math.min(1, chain.length - 1)] ?? ''
  chain.forEach((id, i) => {
    const holder = chain[i - 1]
    if (holder && open.has(holder)) best = id
  })
  return best
}

/** What a comment is about: the innermost layer there. The server keeps no longer names than this. */
const noteOn = (chain: string[]) => chain.findLast((id) => id.length <= 80) ?? ''

/** What Safari on a Mac tells of two fingers on a trackpad. Other browsers send a wheel with Ctrl. */
const isPinch = (e: Event): e is Event & { scale: number; clientX: number; clientY: number } =>
  'scale' in e && 'clientX' in e

export const takeGestures = (s: Studio, onNote: (at: Point, node: string) => void): (() => void) => {
  const { canvas } = s
  const { stage } = canvas
  let drag: Drag | undefined
  let space = false
  let last: { clientX: number; clientY: number } = { clientX: 0, clientY: 0 }

  /** What lies below the pointer. The browser has found it already, so nothing is searched again. */
  const chainAt = (e: MouseEvent) => {
    const hit = e.target instanceof Element && canvas.world.contains(e.target) ? e.target : null
    const el = hit?.closest<HTMLElement>('[data-id]') ?? canvas.under(e.clientX, e.clientY)
    return el ? asOne(s, canvas.chain(el.dataset.id ?? '')) : []
  }

  const clear = () => {
    s.marquee = undefined
    s.home = ''
    s.lines = []
    s.busy = false
    s.trial.set({})
    s.draw()
  }

  // ── The view ──

  const pan = (e: PointerEvent): Drag => {
    s.follow('')
    const from = { ...canvas.view }
    const x = e.clientX
    const y = e.clientY
    canvas.holdView(e.pointerId)
    return {
      move: (m) => {
        canvas.look({ x: from.x + m.clientX - x, y: from.y + m.clientY - y, z: from.z })
        s.draw()
      },
      end: () => canvas.letViewGo(),
      drop: () => canvas.letViewGo(),
    }
  }

  const fingers = new Map<number, Point>()
  let pinch: { x: number; y: number; gap: number; view: View } | undefined
  let before: string[] = []

  /** The middle of the first two fingers, and how far they are from each other. */
  const spread = () => {
    const [a, b] = [...fingers.values()]
    return a && b
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) }
      : undefined
  }

  let press = 0
  let rested: Point = { x: 0, y: 0 }
  /** A finger that rests on something opens its menu, because it has no second button. */
  const rest = (e: PointerEvent) => {
    clearTimeout(press)
    rested = { x: e.clientX, y: e.clientY }
    if (s.tool.now !== 'move' || !(e.target instanceof Element) || e.target.closest('.live-note, .handle, .turn'))
      return
    const chain = chainAt(e)
    press = window.setTimeout(() => {
      if (!drag || canvas.typing) return
      // What is picked stays so, also when it is many. Something else gets picked, as with a tap.
      if (chain.some((id) => s.picked.now.includes(id))) stop()
      else up(e)
      const { clientX, clientY } = e
      stage.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }))
    }, 500)
  }

  /** A second finger moves and zooms the view instead of whatever the first one began. */
  const touch = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return
    if (e.type === 'pointerdown') {
      if (e.isPrimary) {
        // The end of a touch gets lost when the finger was on something that is gone by then.
        fingers.clear()
        pinch = undefined
        before = s.picked.now
        rest(e)
      } else clearTimeout(press)
      // A third finger does nothing.
      if (fingers.size < 2) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const at = spread()
      if (!at) return
      if (!pinch) {
        stop()
        s.follow('')
        s.pick(before)
      }
      // Also when one of them was lifted and is back: the view goes on from where it is.
      pinch = { ...at, view: canvas.view }
      stage.setPointerCapture(e.pointerId)
    } else if (e.type === 'pointermove') {
      if (Math.hypot(rested.x - e.clientX, rested.y - e.clientY) > SHAKE) clearTimeout(press)
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const at = spread()
      if (!pinch) return
      if (at) {
        const { left, top } = canvas.size
        const z = clampZoom((pinch.view.z * at.gap) / pinch.gap)
        const k = z / pinch.view.z
        canvas.look({
          x: at.x - left - (pinch.x - left - pinch.view.x) * k,
          y: at.y - top - (pinch.y - top - pinch.view.y) * k,
          z,
        })
        s.draw()
      }
    } else {
      clearTimeout(press)
      const known = fingers.delete(e.pointerId)
      if (!pinch) return
      // The finger that is left does nothing until it is lifted, too.
      if (known && fingers.size === 0) pinch = undefined
    }
    e.stopImmediatePropagation()
    e.preventDefault()
  }

  let began = 1
  /** Two fingers on a trackpad, in Safari. */
  const trackpad = (e: Event) => {
    // The page itself stays as it is, also when the fingers are over a panel: its bars would be out of reach.
    e.preventDefault()
    if (!isPinch(e) || fingers.size > 0 || !(e.target instanceof Node && stage.contains(e.target))) return
    if (e.type === 'gesturestart') {
      began = canvas.view.z
      s.follow('')
    }
    canvas.zoomAt(began * e.scale, e)
    s.draw()
  }
  const keepPage = (e: WheelEvent) => {
    if (e.ctrlKey) e.preventDefault()
  }

  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    // Fingers that only rest on a trackpad move nothing, and whoever follows somebody goes on.
    if (e.deltaX === 0 && e.deltaY === 0) return
    s.follow('')
    const unit = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? innerHeight : 1
    if (e.ctrlKey || e.metaKey) {
      canvas.zoomAt(canvas.view.z * Math.exp(-clamp(e.deltaY * unit, -40, 40) * 0.0095), e)
    } else {
      const { x, y, z } = canvas.view
      const flat = e.shiftKey && e.deltaX === 0
      canvas.look({ x: x - (flat ? e.deltaY : e.deltaX) * unit, y: y - (flat ? 0 : e.deltaY) * unit, z })
    }
    s.draw()
  }

  // ── Picking many ──

  const lasso = (e: PointerEvent, home: string): Drag => {
    const from = canvas.point(e)
    const kept = e.shiftKey ? s.picked.now : []
    const list = home
      ? [...(canvas.el(home)?.children ?? [])]
      : canvas.tops().flatMap((top) => (top.dataset.kind === 'frame' && top.children.length > 0 ? [top] : [top]))
    const boxes = list.flatMap((el) => {
      const id = el instanceof HTMLElement ? (el.dataset.id ?? '') : ''
      const box = canvas.box(id)
      return box ? [{ id, box }] : []
    })
    return {
      move: (m) => {
        const at = canvas.point(m)
        const box = {
          x: Math.min(at.x, from.x),
          y: Math.min(at.y, from.y),
          w: Math.abs(at.x - from.x),
          h: Math.abs(at.y - from.y),
          turn: 0,
        }
        s.marquee = box
        const hit = boxes.filter(
          ({ box: b }) => b.x < right(box) && right(b) > box.x && b.y < bottom(box) && bottom(b) > box.y,
        )
        s.pick([...new Set([...kept, ...hit.map((h) => h.id)])])
        s.draw()
      },
      end: () => undefined,
    }
  }

  // ── Moving ──

  /** The place between the children of a frame that lays them out. */
  const gapAt = (holder: HTMLElement, at: Point, moving: Set<string>): { before: string; line: Line } | undefined => {
    const id = holder.dataset.id ?? ''
    const home = canvas.box(id)
    if (!home) return undefined
    const look = getComputedStyle(holder)
    const row = look.display.includes('grid') || look.flexDirection.startsWith('row')
    const kids = [...holder.children].flatMap((el) => {
      const kid = el instanceof HTMLElement ? (el.dataset.id ?? '') : ''
      const box = kid && !moving.has(kid) && el instanceof HTMLElement && !isLoose(el) ? canvas.box(kid) : undefined
      return box ? [{ id: kid, box }] : []
    })
    const wraps = look.flexWrap !== 'nowrap' || look.display.includes('grid')
    const mates = wraps && row ? kids.filter(({ box }) => at.y < bottom(box)) : kids
    const next = mates.find(({ box }) =>
      row ? at.x < box.x + box.w / 2 && (!wraps || at.y > box.y) : at.y < box.y + box.h / 2,
    )
    const near = next ?? (wraps ? mates[0] : undefined)
    const before = next?.id ?? (wraps && near && at.y < near.box.y ? near.id : '')
    const i = before ? kids.findIndex((k) => k.id === before) : kids.length
    const prev = kids[i - 1]?.box
    const then = kids[i]?.box
    const mate = then ?? prev
    if (row) {
      const x =
        then && prev && prev.y < bottom(then) && bottom(prev) > then.y
          ? (right(prev) + then.x) / 2
          : then
            ? then.x - 2
            : prev
              ? right(prev) + 2
              : home.x + px(look.paddingLeft)
      return {
        before,
        line: {
          x,
          y: mate?.y ?? home.y + px(look.paddingTop),
          length: mate?.h ?? Math.max(16, home.h - 2 * px(look.paddingTop)),
          upright: true,
        },
      }
    }
    const y =
      then && prev
        ? (bottom(prev) + then.y) / 2
        : then
          ? then.y - 2
          : prev
            ? bottom(prev) + 2
            : home.y + px(look.paddingTop)
    return {
      before,
      line: {
        x: home.x + px(look.paddingLeft),
        y,
        length: Math.max(16, home.w - px(look.paddingLeft) - px(look.paddingRight)),
        upright: false,
      },
    }
  }

  const carry = (e: PointerEvent): Drag => {
    if (e.altKey) duplicateInPlace()
    const ids = inOrder(s, roots(s))
    const moving = new Set(ids)
    const things = ids.flatMap((id) => {
      const el = canvas.el(id)
      const box = canvas.box(id)
      return el && box
        ? [
            {
              id,
              el,
              box,
              css: el.getAttribute('style') ?? '',
              move: el.style.transform,
              loose: isLoose(el),
              holds: holdsOf(styleOf(el)),
              parent: canvas.parent(id),
            },
          ]
        : []
    })
    const from = canvas.point(e)
    const whole = around(things.map((t) => t.box))
    const homes = new Set(things.map((t) => t.parent))
    const [first] = things
    const mates = first
      ? [...(first.el.parentElement?.children ?? [])].flatMap((el) => {
          const id = el instanceof HTMLElement ? (el.dataset.id ?? '') : ''
          const box = id && !moving.has(id) ? canvas.box(id) : undefined
          return box ? [box] : []
        })
      : []
    const parentBox = first && canvas.box(first.parent)
    const stops = stopsOf(parentBox ? [...mates, parentBox] : mates)
    let shift = { x: 0, y: 0 }
    let target: { parent: string; before: string; laid: boolean } | undefined
    s.busy = true

    const holderAt = (m: PointerEvent): HTMLElement | null =>
      canvas.under(m.clientX, m.clientY, (el) => {
        const id = el.dataset.id ?? ''
        if (el.dataset.kind !== 'frame' || isWindow(el) || canvas.chain(id).some((one) => moving.has(one))) return true
        const box = canvas.box(id)
        return !homes.has(id) && box !== undefined && (box.w < whole.w * 0.8 || box.h < Math.min(whole.h * 0.8, 200))
      })

    return {
      move: (m) => {
        const at = canvas.point(m)
        let dx = at.x - from.x
        let dy = at.y - from.y
        if (m.shiftKey && Math.abs(dx) > Math.abs(dy)) dy = 0
        else if (m.shiftKey) dx = 0
        const holder = m.ctrlKey || m.metaKey ? null : holderAt(m)
        const parent = holder?.dataset.id ?? ''
        const stays = things.every((t) => t.loose && t.parent === parent) || m.ctrlKey || m.metaKey
        const laid = holder !== null && flows(holder) && !stays
        s.lines = []
        if (laid && holder) {
          const gap = gapAt(holder, at, moving)
          target = { parent, before: gap?.before ?? '', laid: true }
          if (gap) s.lines = [gap.line]
        } else {
          target = m.ctrlKey || m.metaKey ? undefined : { parent: parent || pageOf(s), before: '', laid: false }
          const reach = 6 / canvas.view.z
          const box = { ...whole, x: whole.x + dx, y: whole.y + dy }
          const sx = nearest(stops.x, [box.x, box.x + box.w / 2, right(box)], reach)
          const sy = nearest(stops.y, [box.y, box.y + box.h / 2, bottom(box)], reach)
          dx = sx === undefined ? Math.round(whole.x + dx) - whole.x : dx + sx
          dy = sy === undefined ? Math.round(whole.y + dy) - whole.y : dy + sy
          if (homes.has(parent)) s.lines = guides(stops, { ...whole, x: whole.x + dx, y: whole.y + dy })
        }
        s.home = homes.has(parent) && !laid ? '' : parent
        shift = { x: dx, y: dy }
        const [only] = things
        if (only?.loose && things.length === 1 && !laid) {
          const home = origin(s, only.parent === pageOf(s) ? '' : only.parent)
          if (!isPinned(only.holds))
            s.trial.set({ left: css(only.box.x + dx - home.x), top: css(only.box.y + dy - home.y) })
        }
        for (const t of things) {
          t.el.style.transform = `translate(${dx}px, ${dy}px) ${t.move}`
          t.el.style.pointerEvents = 'none'
          t.el.style.zIndex = '9999'
        }
        canvas.moved(ids, dx, dy)
        s.draw()
      },
      end: () => {
        for (const t of things) t.el.setAttribute('style', t.css)
        canvas.touched(things.map((t) => t.el))
        if (shift.x === 0 && shift.y === 0) return
        const to = target
        const ops: Op[] = []
        for (const t of things) {
          const parent = t.parent || pageOf(s)
          if (to?.laid) {
            ops.push({ op: 'move', id: t.id, parent: to.parent, before: to.before })
            if (t.loose)
              for (const k of ['position', 'left', 'top', 'right', 'bottom', 'translate'])
                ops.push({ op: 'set', id: t.id, key: `style.${k}`, value: '' })
            continue
          }
          const place = { x: t.box.x + shift.x, y: t.box.y + shift.y }
          if (!to || to.parent === parent) {
            if (t.loose) ops.push(...placeOps(s, t.id, place))
            continue
          }
          const home = origin(s, to.parent === pageOf(s) ? '' : to.parent)
          ops.push({ op: 'move', id: t.id, parent: to.parent })
          const style: Style = {
            position: 'absolute',
            left: css(place.x - home.x),
            top: css(place.y - home.y),
            right: '',
            bottom: '',
            translate: '',
          }
          if (!t.loose || !t.el.style.width.endsWith('px')) style.width = css(t.box.w)
          if (!t.loose && t.el.dataset.kind !== 'text') style.height = css(t.box.h)
          for (const [k, value] of Object.entries(style)) ops.push({ op: 'set', id: t.id, key: `style.${k}`, value })
        }
        s.change(ops)
        s.drawNow()
      },
      drop: () => {
        for (const t of things) t.el.setAttribute('style', t.css)
        canvas.touched(things.map((t) => t.el))
      },
    }
  }

  /** Leaves a copy where the picked nodes were, and goes on with the copies. */
  const duplicateInPlace = () => {
    const places = roots(s).map((id) => canvas.box(id))
    duplicate(s)
    const ids = s.picked.now
    s.change(
      ids.flatMap((id, i) => {
        const box = places[i]
        const el = canvas.el(id)
        return box && el && isLoose(el) ? placeOps(s, id, box) : []
      }),
    )
    s.drawNow()
  }

  // ── Size and turn ──

  const stretch = (e: PointerEvent, handle: Handle): Drag => {
    const [id = ''] = s.picked.now
    const el = canvas.el(id)
    const box = canvas.box(id)
    if (!el || !box) return pan(e)
    const kept = el.getAttribute('style') ?? ''
    const from = canvas.point(e)
    const loose = isLoose(el)
    const home = origin(s, canvas.parent(id))
    const mates = [...(el.parentElement?.children ?? [])].flatMap((mate) => {
      const other = mate instanceof HTMLElement && mate !== el ? canvas.box(mate.dataset.id ?? '') : undefined
      return other ? [other] : []
    })
    const parent = canvas.box(canvas.parent(id))
    const stops = stopsOf(parent ? [...mates, parent] : mates)
    const west = handle.includes('w')
    const east = handle.includes('e')
    const north = handle.includes('n')
    const south = handle.includes('s')
    const held = loose && canvas.parent(id) !== '' && isPinned(holdsOf(styleOf(el)))
    const grows = getComputedStyle(el).flexGrow !== '0' && !loose
    let set: Style = {}
    const drawn = sizer(s, id)
    const was = el.innerHTML
    s.busy = true
    return {
      move: (m) => {
        const at = canvas.point(m)
        let dx = at.x - from.x
        let dy = at.y - from.y
        if (box.turn) {
          const a = (-box.turn * Math.PI) / 180
          ;[dx, dy] = [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]
        }
        const reach = box.turn ? 0 : 6 / canvas.view.z
        const edgeX = west ? box.x + dx : right(box) + dx
        const edgeY = north ? box.y + dy : bottom(box) + dy
        if (west || east) dx += nearest(stops.x, [edgeX], reach) ?? Math.round(edgeX) - edgeX
        if (north || south) dy += nearest(stops.y, [edgeY], reach) ?? Math.round(edgeY) - edgeY
        const both = m.altKey ? 2 : 1
        let w = box.w + (west ? -dx : east ? dx : 0) * both
        let h = box.h + (north ? -dy : south ? dy : 0) * both
        const square = m.shiftKey || (el.dataset.kind === 'image' && handle.length === 2)
        if (square && box.w > 0 && box.h > 0) {
          const k =
            handle === 'n' || handle === 's'
              ? h / box.h
              : handle.length === 1
                ? w / box.w
                : Math.max(w / box.w, h / box.h)
          w = box.w * k
          h = box.h * k
        }
        w = Math.max(1, w)
        h = Math.max(1, h)
        const next = {
          x: m.altKey ? box.x + (box.w - w) / 2 : west ? right(box) - w : box.x,
          y: m.altKey ? box.y + (box.h - h) / 2 : north ? bottom(box) - h : box.y,
          w,
          h,
          turn: box.turn,
        }
        set = {}
        if (west || east || square) set.width = css(w)
        if (north || south || square) set.height = css(h)
        if (held) Object.assign(set, placeStyle(s, id, next))
        else if (loose && (west || m.altKey)) set.left = css(next.x - home.x)
        if (!held && loose && (north || m.altKey)) set.top = css(next.y - home.y)
        if (grows) {
          set['flex-grow'] = '0'
          set['flex-basis'] = 'auto'
        }
        for (const [k, v] of Object.entries(set)) el.style.setProperty(k, v)
        if (drawn) el.innerHTML = drawn(w, h)
        s.trial.set(set)
        canvas.touched([el])
        s.lines = box.turn ? [] : guides(stops, next)
        s.draw()
      },
      end: () => {
        el.setAttribute('style', kept)
        if (drawn) el.innerHTML = was
        canvas.touched([el])
        const { width, height } = set
        const text = (width || height) && drawn?.(width ? px(width) : box.w, height ? px(height) : box.h)
        s.change([
          ...Object.entries(set).map(([k, v]) => setOp(id, `style.${k}`, v)),
          ...(text ? [setOp(id, 'text', text)] : []),
        ])
        s.drawNow()
      },
      drop: () => {
        el.setAttribute('style', kept)
        if (drawn) el.innerHTML = was
      },
    }
  }

  const turn = (e: PointerEvent): Drag => {
    const [id = ''] = s.picked.now
    const el = canvas.el(id)
    const box = canvas.box(id)
    if (!el || !box) return pan(e)
    const middle = { x: box.x + box.w / 2, y: box.y + box.h / 2 }
    const angle = (p: Point) => (Math.atan2(p.y - middle.y, p.x - middle.x) * 180) / Math.PI
    const start = angle(canvas.point(e))
    const was = el.style.rotate
    let to = box.turn
    return {
      move: (m) => {
        const raw = box.turn + angle(canvas.point(m)) - start
        const step = m.shiftKey ? 15 : 1
        to = ((((Math.round(raw / step) * step) % 360) + 540) % 360) - 180
        el.style.rotate = to ? `${to}deg` : ''
        canvas.stale([id])
        s.draw()
      },
      end: () => {
        el.style.rotate = was
        s.set('style.rotate', to ? `${to}deg` : '')
        s.drawNow()
      },
      drop: () => {
        el.style.rotate = was
      },
    }
  }

  // ── New things ──

  const holderFor = (e: PointerEvent): HTMLElement | null =>
    canvas.under(
      e.clientX,
      e.clientY,
      (el) => el.dataset.kind !== 'frame' || isWindow(el) || (el.dataset.id ?? '').includes('/'),
    )

  const create = (e: PointerEvent): Drag => {
    const tool = s.tool.now
    const from = canvas.point(e)
    // The layers of a size are those of its frame, so a new one begins there.
    const top = canvas.under(e.clientX, e.clientY, (el) => (el.dataset.id ?? '').includes('/'))?.dataset.id
    if (top && s.layers.now.some((l) => l.id === top && l.size)) {
      s.tool.set('move')
      tell('Draw it on Desktop. It then shows at every size, and you can hide it here.')
      return { move: () => {}, end: () => {} }
    }
    const holder = tool === 'frame' && !e.shiftKey && !holderFor(e) ? null : holderFor(e)
    const parent = holder?.dataset.id ?? pageOf(s)
    const stops = stopsOf([])
    let box: Box = { x: from.x, y: from.y, w: 0, h: 0, turn: 0 }
    s.busy = true
    return {
      move: (m) => {
        const at = canvas.point(m)
        let w = at.x - from.x
        let h = at.y - from.y
        if (m.shiftKey) {
          const side = Math.max(Math.abs(w), Math.abs(h))
          w = Math.sign(w) * side
          h = Math.sign(h) * side
        }
        box = {
          x: Math.round(Math.min(from.x, from.x + w)),
          y: Math.round(Math.min(from.y, from.y + h)),
          w: Math.round(Math.abs(w)),
          h: Math.round(Math.abs(h)),
          turn: 0,
        }
        s.marquee = box
        s.lines = guides(stops, box)
        s.draw()
      },
      end: (up) => {
        const drawn = box.w > 3 && box.h > 3
        const at = drawn ? box : { ...box, w: tool === 'frame' ? 320 : 100, h: tool === 'frame' ? 240 : 100 }
        const laid = holder && flows(holder) ? gapAt(holder, canvas.point(up), new Set()) : undefined
        const home = origin(s, holder ? parent : '')
        const place: Style = laid ? {} : { position: 'absolute', left: css(at.x - home.x), top: css(at.y - home.y) }
        const size: Style = { width: css(at.w), height: css(at.h) }
        const looks: Partial<Record<typeof tool, Style>> = {
          frame: { ...size, 'background-color': '#ffffff', ...(parent === pageOf(s) ? { overflow: 'hidden' } : {}) },
          box: { ...size, 'background-color': '#d6dad8' },
          oval: { ...size, 'background-color': '#d6dad8', 'border-radius': '50%' },
          text: drawn ? { width: size.width ?? '' } : laid ? {} : { width: 'max-content' },
        }
        const id = add(
          s,
          {
            kind: tool === 'text' ? 'text' : 'frame',
            parent,
            text: tool === 'text' ? 'Text' : '',
            name: tool === 'box' ? 'Box' : tool === 'oval' ? 'Oval' : '',
            style: { ...place, ...looks[tool] },
          },
          laid?.before ?? '',
        )
        s.drawNow()
        s.pick([id])
        s.tool.set('move')
        if (tool === 'text') write(s, id, true)
      },
    }
  }

  /** Where a line that begins here goes, as with everything else that is drawn. */
  const shapes = new Shapes(s, (e) => {
    const holder = holderFor(e)
    const parent = holder?.dataset.id ?? pageOf(s)
    const laid = holder && flows(holder) ? gapAt(holder, canvas.point(e), new Set()) : undefined
    return { parent, laid: laid !== undefined, before: laid?.before ?? '', home: origin(s, holder ? parent : '') }
  })
  s.shapes = shapes

  // ── The pointer ──

  /** Waits until the pointer has moved a little before it becomes a drag. */
  const patient = (e: PointerEvent, start: () => Drag, click: () => void): Drag => {
    let real: Drag | undefined
    const least = e.pointerType === 'touch' ? SHAKE : 3
    return {
      move: (m) => {
        if (!real && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > least) real = start()
        real?.move(m)
      },
      end: (m) => (real ? real.end(m) : click()),
      drop: () => real?.drop?.(),
    }
  }

  const pickOrMove = (e: PointerEvent): Drag => {
    const thin = thinAt(s, e)
    const chain = thin ? canvas.chain(thin) : chainAt(e)
    const deep = e.ctrlKey || e.metaKey
    const id = choose(s, chain, deep)
    const held = chain.some((one) => s.picked.now.includes(one))
    const top = chain[0] ?? ''
    const board =
      chain.length === 1 &&
      !isWindow(canvas.el(top)) &&
      canvas.el(top)?.dataset.kind === 'frame' &&
      (canvas.el(top)?.childElementCount ?? 0) > 0
    if (!id || (board && !s.picked.now.includes(top)))
      return patient(
        e,
        () => lasso(e, id),
        () => s.pick(id ? [id] : []),
      )
    if (e.shiftKey)
      return patient(
        e,
        () => lasso(e, ''),
        () => s.pick(s.picked.now.includes(id) ? s.picked.now.filter((one) => one !== id) : [...s.picked.now, id]),
      )
    if (!held) s.pick([id])
    const start = () => (s.may && roots(s).length > 0 ? carry(e) : lasso(e, ''))
    return patient(e, start, () => s.pick([id]))
  }

  const down = (e: PointerEvent) => {
    if (canvas.typing) {
      if (canvas.el(canvas.typing)?.contains(e.target instanceof Node ? e.target : null)) return
      if (e.target instanceof Element && e.target.closest('.word-bar')) return
      stage.focus({ preventScroll: true })
    }
    if (drag || !(e.target instanceof Element) || e.target.closest('.live-note')) return
    if (canvas.using) canvas.use('')
    stage.focus({ preventScroll: true })
    const tool = s.tool.now
    const onMark = e.button === 0 && !space && tool === 'move' && s.may ? shapes.grab(e) : undefined
    if (e.button === 1 || tool === 'hand' || (e.button === 0 && space)) drag = pan(e)
    else if (e.button !== 0) return
    else if (onMark) drag = onMark
    else if (e.target instanceof HTMLElement && isHandle(e.target.dataset.handle) && s.may)
      drag = stretch(e, e.target.dataset.handle)
    else if (e.target instanceof HTMLElement && e.target.dataset.turn && s.may) drag = turn(e)
    else if (tool === 'note') {
      // Nothing can be changed here: a drag moves the view, and only a tap is a comment.
      const node = e.target.closest<HTMLElement>('.label')?.dataset.of ?? noteOn(chainAt(e))
      drag = patient(
        e,
        () => pan(e),
        () => onNote(canvas.point(e), node),
      )
    } else if (tool === 'pen' && s.may) drag = shapes.pen(e)
    else if ((tool === 'line' || tool === 'arrow') && s.may) drag = shapes.line(e, tool === 'arrow')
    else if (tool !== 'move' && s.may) drag = create(e)
    else {
      const label = e.target.closest<HTMLElement>('.label')?.dataset.of
      if (label) {
        if (!s.picked.now.includes(label)) s.pick(e.shiftKey ? [...s.picked.now, label] : [label])
        drag = patient(
          e,
          () => (s.may ? carry(e) : pan(e)),
          () => undefined,
        )
      } else drag = pickOrMove(e)
    }
    e.preventDefault()
    s.point('')
    if (!canvas.holdsView) stage.setPointerCapture(e.pointerId)
  }

  const move = (e: PointerEvent) => {
    last = e
    s.sayHere(false, canvas.point(e))
    if (drag) {
      drag.move(e)
      return
    }
    shapes.hover(e)
    if (s.tool.now === 'note' && !space && e.pointerType !== 'touch') {
      s.point(noteOn(chainAt(e)))
      return
    }
    if (canvas.typing || s.tool.now !== 'move' || space) {
      s.point('')
      return
    }
    const label = e.target instanceof Element ? e.target.closest<HTMLElement>('.label')?.dataset.of : undefined
    s.point(label ?? choose(s, chainAt(e), e.ctrlKey || e.metaKey))
    const [one] = canvas.boxesOf(s.picked.now)
    const other = e.altKey && s.hover.now ? canvas.box(s.hover.now) : undefined
    const lines = one && other && !s.picked.now.includes(s.hover.now) ? distances(one, other) : []
    if (lines.length > 0 || s.lines.length > 0) {
      s.lines = lines
      s.draw()
    }
  }

  const up = (e: PointerEvent) => {
    const done = drag
    drag = undefined
    done?.end(e)
    if (done) clear()
  }

  const stop = () => {
    const done = drag
    drag = undefined
    done?.drop?.()
    if (done) clear()
    return done !== undefined
  }

  const twice = (e: MouseEvent) => {
    // In a text that somebody writes in, it selects a word.
    if (s.tool.now !== 'move' || canvas.typing) return
    const thin = thinAt(s, e)
    const chain = thin ? canvas.chain(thin) : chainAt(e)
    const [picked = ''] = s.picked.now
    const id = chain[chain.indexOf(picked) + 1] ?? chain.at(-1)
    const last = chain.at(-1) ?? ''
    if (shapes.twice(e, last === picked || last === id ? last : '') || !id) return
    if (canvas.el(last)?.dataset.kind === 'live' && (last === picked || last === id)) {
      s.pick([last])
      canvas.use(last)
    } else if (chain.includes(picked) && isText(s, picked)) write(s, picked)
    else if (s.may && id === last && imageOf(s, id)) crop(s, id)
    else {
      s.pick([id])
      if (chain.at(-1) === id && isText(s, id)) write(s, id)
    }
  }

  const held = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && drag && stop()) e.stopImmediatePropagation()
    if (e.code !== 'Space' || isField(e.target)) return
    space = e.type === 'keydown'
    stage.classList.toggle('grab', space)
    if (e.target === stage || e.target === document.body) e.preventDefault()
  }
  const leave = () => s.point('')
  /** A link in a text is something to design here, and leads nowhere. */
  const stay = (e: MouseEvent) => e.target instanceof Element && e.target.closest('.world a') && e.preventDefault()
  const focused = () => canvas.using && canvas.use('')
  const dropFiles = (e: DragEvent) => {
    e.preventDefault()
    const text = e.dataTransfer?.getData('text/plain')
    if (s.tool.now !== 'note' && text && !e.dataTransfer?.files.length) paste(s, text)
  }

  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const)
    stage.addEventListener(type, touch, true)
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, trackpad, { passive: false })
  document.addEventListener('wheel', keepPage, { passive: false })
  stage.addEventListener('pointerdown', down)
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointerup', up)
  stage.addEventListener('pointercancel', stop)
  stage.addEventListener('pointerleave', leave)
  stage.addEventListener('dblclick', twice)
  stage.addEventListener('click', stay)
  stage.addEventListener('wheel', wheel, { passive: false })
  stage.addEventListener('drop', dropFiles)
  stage.addEventListener('focus', focused)
  addEventListener('keydown', held, true)
  addEventListener('keyup', held, true)
  s.lastPointer = () => last
  return () => {
    clearTimeout(press)
    removeEventListener('keydown', held, true)
    removeEventListener('keyup', held, true)
    for (const type of ['gesturestart', 'gesturechange']) document.removeEventListener(type, trackpad)
    document.removeEventListener('wheel', keepPage)
  }
}

export const isField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

/** The canvas does not know of what kind the things in a copy of a component are, but the engine does. */
export const isText = (s: Studio, id: string) =>
  s.canvas.el(id)?.dataset.kind === 'text' || (id.includes('/') && s.engine('seen', { id })?.node.kind === 'text')

/** Lets somebody type in a text, right where it is. */
export const write = (s: Studio, id: string, fresh = false) => {
  const el = s.canvas.el(id)
  if (!s.may || !isText(s, id)) return
  if (!el || el.querySelector('[data-id]')) return
  const { canvas } = s
  s.words.now?.end()
  const was = el.innerHTML
  canvas.typing = id
  canvas.bringWorld()
  el.contentEditable = 'true'
  el.classList.add('typing')
  canvas.mix()
  el.focus({ preventScroll: true })
  getSelection()?.selectAllChildren(el)
  s.draw()
  const grow = new ResizeObserver(() => {
    canvas.stale()
    s.draw()
    words.show()
  })
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (words.key(e)) e.preventDefault()
    else if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault()
      canvas.stage.focus({ preventScroll: true })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      words.remember()
      document.execCommand('insertLineBreak')
    }
  }
  const plain = (e: ClipboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    words.remember()
    document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '')
  }
  const done = () => {
    grow.disconnect()
    el.removeEventListener('keydown', keys)
    el.removeEventListener('paste', plain)
    el.removeAttribute('contenteditable')
    el.classList.remove('typing')
    canvas.mix()
    getSelection()?.removeAllRanges()
    canvas.typing = ''
    const same = el.innerHTML === was
    const { html: now, style } = same ? { html: was, style: [] } : words.written()
    const looks = style.map(([key, value]) => setOp(id, `style.${key}`, value))
    // What a new text says belongs to the step that made it.
    const step = fresh ? `new ${id}` : ''
    if (now === '' && !id.includes('/')) s.change([{ op: 'remove', id }], step)
    else if (now !== was || looks.length > 0 || fresh) s.change([setOp(id, 'text', now), ...looks], step)
    s.drawNow()
  }
  el.addEventListener('keydown', keys)
  el.addEventListener('paste', plain)
  const words = new Words(s, el, done)
  s.words.set(words)
  grow.observe(el)
}
