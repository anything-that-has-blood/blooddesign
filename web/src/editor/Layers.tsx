import type { IconNode } from 'bloodicons/nodes'
import {
  ChevronRight,
  Component,
  Diamond,
  Eye,
  EyeOff,
  Frame,
  Image,
  Lock,
  LockOpen,
  PenTool,
  Search,
  Type,
  Zap,
} from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { Icon, openMenu } from '../ui'
import * as todo from './commands'
import type { Kind, Layer } from './engine'
import { nodeMenu } from './menus'
import { sizeOf } from './Sizes'
import type { Studio } from './studio'

const ROW = 28
const icons: Record<Kind, IconNode> = {
  frame: Frame,
  text: Type,
  image: Image,
  svg: PenTool,
  instance: Diamond,
  live: Zap,
}

export function Layers(props: { s: Studio }) {
  const { s } = props
  return (
    <div class="layers">
      <Tree s={s} />
    </div>
  )
}

export function Naming(props: { value: string; done: (name: string) => void }) {
  let box: HTMLInputElement | undefined
  onSettled(() => box?.select())
  return (
    <input
      ref={box}
      class="naming"
      aria-label="Name"
      value={props.value}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') props.done('')
      }}
      onBlur={(e) => props.done(e.currentTarget.value.trim())}
    />
  )
}

type Drop = { id: string; way: 'before' | 'after' | 'in' }

/** The nodes of the page. Only the lines in sight are in the page, however large the design is. */
function Tree(props: { s: Studio }) {
  const { s } = props
  const [open, setOpen] = createSignal<ReadonlySet<string>>(new Set())
  const [want, setWant] = createSignal('')
  const [top, setTop] = createSignal(0)
  const [height, setHeight] = createSignal(600)
  const [naming, setNaming] = createSignal('')
  const [drop, setDrop] = createSignal<Drop>()
  let box: HTMLDivElement | undefined

  const rows = createMemo<Layer[]>(() => {
    const all = s.layers.see()
    const text = want().trim().toLowerCase()
    if (text) return all.filter((l) => l.title.toLowerCase().includes(text) || l.kind === text)
    const shown = open()
    const out: Layer[] = []
    let closed = Number.POSITIVE_INFINITY
    for (const l of all) {
      if (l.depth > closed) continue
      closed = l.kids > 0 && !shown.has(l.id) ? l.depth : Number.POSITIVE_INFINITY
      out.push(l)
    }
    return out
  })
  const first = createMemo(() => Math.max(0, Math.floor(top() / ROW) - 6))
  const window = createMemo(() => rows().slice(first(), first() + Math.ceil(height() / ROW) + 12))
  const picked = createMemo(() => new Set(s.picked.see()))

  const flip = (id: string) => {
    const next = new Set(open())
    if (!next.delete(id)) next.add(id)
    setOpen(next)
  }

  onSettled(() => {
    if (!box) return
    const see = new ResizeObserver(() => setHeight(box?.clientHeight ?? 600))
    see.observe(box)
    return () => see.disconnect()
  })

  // What gets picked on the canvas comes into sight here.
  createEffect(
    () => s.picked.see(),
    (ids) => {
      const [id] = ids
      if (!id || id.includes('/')) return
      const holders = s.canvas.chain(id).slice(0, -1)
      if (holders.some((h) => !open().has(h))) setOpen(new Set([...open(), ...holders]))
      requestAnimationFrame(() => {
        const at = rows().findIndex((l) => l.id === id) * ROW
        if (box && at >= 0 && (at < box.scrollTop || at > box.scrollTop + box.clientHeight - ROW))
          box.scrollTop = at - box.clientHeight / 3
      })
    },
  )

  const pick = (e: MouseEvent, id: string) => {
    if (e.ctrlKey || e.metaKey)
      s.pick(picked().has(id) ? s.picked.now.filter((one) => one !== id) : [...s.picked.now, id])
    else if (e.shiftKey && s.picked.now[0]) {
      const list = rows().map((l) => l.id)
      const a = list.indexOf(s.picked.now[0])
      const b = list.indexOf(id)
      s.pick(list.slice(Math.min(a, b), Math.max(a, b) + 1))
    } else s.pick([id])
    const at = s.canvas.box(id)
    if (at) s.canvas.reveal(at)
    s.draw()
  }

  const walk = (e: KeyboardEvent) => {
    const all = rows()
    const at = all.findIndex((l) => l.id === s.picked.now[0])
    const line = all[at]
    const to = (next: Layer | undefined) => next && s.pick([next.id])
    if (naming()) return
    if (e.key === 'ArrowDown') to(all[at + 1])
    else if (e.key === 'ArrowUp') to(all[Math.max(0, at - 1)])
    else if (e.key === 'ArrowRight' && line && line.kids > 0) open().has(line.id) ? to(all[at + 1]) : flip(line.id)
    else if (e.key === 'ArrowLeft' && line)
      open().has(line.id) && line.kids > 0 ? flip(line.id) : to(all.find((l) => l.id === line.parent))
    else if (e.key === 'F2' && line && s.may) setNaming(line.id)
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  /** Takes lines to another place. In the list the first line is the one in front, so “before” means “above”. */
  const drag = (e: PointerEvent & { currentTarget: HTMLElement }, id: string) => {
    if (e.button !== 0 || !s.may || naming()) return
    const from = e.clientY
    const el = e.currentTarget
    let to: Drop | undefined
    const move = (m: PointerEvent) => {
      if (Math.abs(m.clientY - from) < 5 && !to) return
      if (!el.hasPointerCapture(m.pointerId)) el.setPointerCapture(m.pointerId)
      const at = box?.getBoundingClientRect()
      if (!at || !box) return
      const y = m.clientY - at.top + box.scrollTop
      const line = rows()[Math.floor(y / ROW)]
      const part = (y % ROW) / ROW
      const holds = line?.kind === 'frame'
      to = line && { id: line.id, way: holds && part > 0.25 && part < 0.75 ? 'in' : part < 0.5 ? 'before' : 'after' }
      const moving = picked().has(id) ? s.picked.now : [id]
      if (to && s.canvas.chain(to.id).some((one) => moving.includes(one))) to = undefined
      setDrop(to)
    }
    const end = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      setDrop(undefined)
      if (!to) return
      const moving = picked().has(id) ? todo.roots(s) : [id]
      const { id: mate, way } = to
      const parent = way === 'in' ? mate : s.canvas.parent(mate) || todo.pageOf(s)
      const after = s.canvas.el(mate)?.nextElementSibling
      const before =
        way === 'in' ? '' : way === 'after' ? mate : after instanceof HTMLElement ? (after.dataset.id ?? '') : ''
      todo.takeTo(s, moving, parent, before)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
  }

  return (
    <section class="tree">
      <header>
        <label class="find">
          <Icon of={Search} size={14} />
          <input
            placeholder="Find a layer"
            aria-label="Find a layer"
            value={want()}
            onKeyDown={(e) => e.stopPropagation()}
            onInput={(e) => setWant(e.currentTarget.value)}
          />
        </label>
      </header>
      <div
        class="lines-box"
        ref={box}
        onScroll={(e) => setTop(e.currentTarget.scrollTop)}
        onPointerLeave={() => s.point('')}
        onKeyDown={walk}
        tabindex="0"
        role="tree"
        aria-activedescendant={s.picked.see()[0] ? `line-${s.picked.see()[0]}` : undefined}
        aria-label="Layers"
      >
        <div style={{ height: `${rows().length * ROW}px`, position: 'relative' }}>
          <For each={window()} keyed={(l) => l.id}>
            {(l, i) => (
              <div
                role="treeitem"
                id={`line-${l().id}`}
                tabindex="-1"
                aria-selected={picked().has(l().id) ? 'true' : 'false'}
                class={[
                  'line',
                  {
                    on: picked().has(l().id),
                    off: l().hidden,
                    part: l().component || l().kind === 'instance',
                    [`to-${drop()?.way}`]: drop()?.id === l().id,
                  },
                ]}
                style={{
                  transform: `translateY(${(first() + i()) * ROW}px)`,
                  'padding-left': `${6 + (want() ? 0 : l().depth * 14)}px`,
                }}
                onPointerDown={(e) => drag(e, l().id)}
                onPointerEnter={() => s.point(l().id)}
                onClick={(e) => pick(e, l().id)}
                onKeyDown={(e) => e.key === ' ' && s.pick([l().id])}
                onDblClick={() => s.may && setNaming(l().id)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (!picked().has(l().id)) s.pick([l().id])
                  openMenu(e.clientX, e.clientY, nodeMenu(s))
                }}
              >
                <button
                  type="button"
                  class={open().has(l().id) ? 'turn-open open' : 'turn-open'}
                  style={{ visibility: l().kids > 0 && !want() ? 'visible' : 'hidden' }}
                  tabindex="-1"
                  aria-label="Open or close"
                  onClick={(e) => {
                    e.stopPropagation()
                    flip(l().id)
                  }}
                >
                  <Icon of={ChevronRight} size={13} />
                </button>
                <Icon of={l().component ? Component : (sizeOf(l().size)?.icon ?? icons[l().kind])} size={14} />
                <Show when={naming() === l().id} fallback={<span class="title">{l().title}</span>}>
                  <Naming
                    value={l().title}
                    done={(name) => {
                      setNaming('')
                      if (name && name !== l().title) s.set('name', name, '', [l().id])
                    }}
                  />
                </Show>
                <Show when={s.may}>
                  <span class="acts">
                    <button
                      type="button"
                      tabindex="-1"
                      class={l().locked ? 'stay' : ''}
                      aria-label="Lock or unlock"
                      onClick={(e) => {
                        e.stopPropagation()
                        todo.flip(s, 'locked', [l().id])
                      }}
                    >
                      <Icon of={l().locked ? Lock : LockOpen} size={13} />
                    </button>
                    <button
                      type="button"
                      tabindex="-1"
                      class={l().hidden ? 'stay' : ''}
                      aria-label="Show or hide"
                      onClick={(e) => {
                        e.stopPropagation()
                        todo.flip(s, 'hidden', [l().id])
                      }}
                    >
                      <Icon of={l().hidden ? EyeOff : Eye} size={13} />
                    </button>
                  </span>
                </Show>
              </div>
            )}
          </For>
        </div>
      </div>
    </section>
  )
}
