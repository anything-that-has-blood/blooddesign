import { Portal } from '@solidjs/web'
import { Check, type IconNode, Monitor, Moon, Sun, X } from 'lucide'
import type { Element as Piece } from 'solid-js'
import { createSignal, For, onSettled, Show, untrack } from 'solid-js'

export function Icon(props: { of: IconNode; size?: number }) {
  // Read here: a condition in `of` makes a memo, and Solid does not allow that in a ref.
  const parts = untrack(() => props.of)
  const draw = (svg: SVGSVGElement) => {
    for (const [tag, attrs] of parts) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v))
      svg.append(el)
    }
  }
  return (
    <svg
      ref={draw}
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      style={{ flex: 'none' }}
    />
  )
}

const [toasts, setToasts] = createSignal<{ id: number; text: string }[]>([])
let count = 0
export const tell = (text: string) => {
  const id = ++count
  setToasts((all) => [...all.slice(-2), { id, text }])
  setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), 4500)
}
export const tellWhy = (error: unknown) => tell(error instanceof Error ? error.message : 'Something went wrong.')

export function Toasts() {
  return (
    <div class="toasts" role="status">
      <For each={toasts()}>{(t) => <div class="toast">{t.text}</div>}</For>
    </div>
  )
}

export function Sheet(props: { title: string; wide?: boolean; close: () => void; children: Piece }) {
  let box: HTMLDialogElement | undefined
  onSettled(() => {
    box?.showModal()
  })
  return (
    <Portal>
      <dialog
        ref={box}
        class={props.wide ? 'sheet wide' : 'sheet'}
        onClose={() => props.close()}
        onKeyDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.target === box && box?.close()}
      >
        <h2>{props.title}</h2>
        <button type="button" class="btn plain icon shut" aria-label="Close" onClick={() => box?.close()}>
          <Icon of={X} />
        </button>
        {props.children}
      </dialog>
    </Portal>
  )
}

/** What a button says, and what it says with a spinner while it works. Both take the same room, so the button stays as it is. */
export function Doing(props: { busy: boolean; text: string; now: string; icon?: IconNode }) {
  return (
    <span class="doing">
      <span class={props.busy ? 'off' : ''}>
        <Show when={props.icon}>{(icon) => <Icon of={icon()} />}</Show>
        {props.text}
      </span>
      <span class={props.busy ? '' : 'off'} aria-live="polite">
        <i class="spin" />
        {props.now}
      </span>
    </span>
  )
}

export type Choice = {
  text: string
  icon?: IconNode
  keys?: string
  danger?: boolean
  line?: boolean
  on?: boolean
  do: () => void
}

const [menu, setMenu] = createSignal<{ x: number; y: number; items: Choice[] }>()
export const openMenu = (x: number, y: number, items: Choice[]) => setMenu({ x, y, items })
export const menuUnder = (e: { currentTarget: Element }, items: Choice[]) => {
  const at = e.currentTarget.getBoundingClientRect()
  openMenu(at.left, at.bottom + 4, items)
}

export function Menus() {
  const place = (el: HTMLDivElement) =>
    queueMicrotask(() => {
      const at = menu()
      if (!at) return
      // Below a finger that still rests, its lift would press whatever is there.
      if (matchMedia('(pointer: coarse)').matches)
        el.style.maxHeight = `min(70vh, 520px, ${Math.max(at.y - 16, innerHeight - at.y - 8)}px)`
      const box = el.getBoundingClientRect()
      el.style.left = `${Math.max(8, Math.min(at.x, innerWidth - box.width - 8))}px`
      el.style.top = `${Math.max(8, at.y + box.height > innerHeight - 8 ? Math.min(at.y, innerHeight) - box.height - 8 : at.y)}px`
      el.querySelector('button')?.focus({ preventScroll: true })
    })
  const step = (e: KeyboardEvent & { currentTarget: HTMLDivElement }) => {
    e.stopPropagation()
    if (e.key === 'Escape') setMenu(undefined)
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...e.currentTarget.querySelectorAll('button')]
    const { activeElement } = document
    const at = activeElement instanceof HTMLButtonElement ? all.indexOf(activeElement) : -1
    all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus()
  }
  addEventListener(
    'pointerdown',
    (e) => {
      if (menu() && !(e.target instanceof Element && e.target.closest('.menu'))) setMenu(undefined)
    },
    true,
  )
  return (
    <Show when={menu()} keyed>
      {(m) => (
        <div class="menu" role="menu" tabindex="-1" ref={place} onKeyDown={step}>
          <For each={m.items}>
            {(item) => (
              <>
                {item.line && <hr />}
                <button
                  type="button"
                  role="menuitem"
                  class={item.danger ? 'danger' : ''}
                  onClick={() => {
                    setMenu(undefined)
                    item.do()
                  }}
                >
                  {item.icon && <Icon of={item.icon} size={15} />}
                  {item.text}
                  {item.keys && <kbd>{item.keys}</kbd>}
                  {item.on && <Icon of={Check} size={14} />}
                </button>
              </>
            )}
          </For>
        </div>
      )}
    </Show>
  )
}

const hues = ['#1f7a5c', '#b4552d', '#3b6bb5', '#8a4fa3', '#a8801f', '#b03a5b', '#2c7f8c', '#5e6b2e']
export const colorOf = (text: string): string => {
  let sum = 0
  for (const c of text) sum = (sum * 31 + (c.codePointAt(0) ?? 0)) >>> 0
  return hues[sum % hues.length] ?? '#1f7a5c'
}

/** The colour of a name, or the next one that nobody else here has. */
export const freeColor = (name: string, taken: string[]): string => {
  const first = hues.indexOf(colorOf(name))
  const order = [...hues.slice(first), ...hues.slice(0, first)]
  return order.find((hue) => !taken.includes(hue)) ?? colorOf(name)
}

/** What this device is, for people who have a design open on more than one of their own. */
export const deviceName = (): string => {
  const { userAgent, maxTouchPoints } = navigator
  // An iPad says that it is a Mac, but no Mac has a touch screen.
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'iPad'
  return (
    ['iPhone', 'Android', 'Windows', 'Linux'].find((name) => userAgent.includes(name)) ??
    (/Mac/.test(userAgent) ? 'Mac' : 'Browser')
  )
}

export function Face(props: { name: string; color?: string }) {
  return (
    <span class="face" title={props.name} style={{ background: props.color ?? colorOf(props.name) }}>
      {props.name.trim().slice(0, 1).toUpperCase()}
    </span>
  )
}

const copyByHand = (text: string) => {
  const field = document.createElement('textarea')
  field.value = text
  const place = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  place.append(field)
  field.select()
  document.execCommand('copy')
  field.remove()
}

export const copyText = async (text: string, done = 'Copied.') => {
  await navigator.clipboard.writeText(text).catch(() => copyByHand(text))
  tell(done)
}

export const download = (name: string, data: Blob | string, kind = 'text/plain') => {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: kind }) : data)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// ── Light and dark ──

export type Look = 'light' | 'dark' | 'system'
const wish = matchMedia('(prefers-color-scheme: dark)')
const kept = localStorage.getItem('look')
const [look, setLookNow] = createSignal<Look>(kept === 'light' || kept === 'dark' ? kept : 'system')

export { look }

const paint = (to: Look) => {
  document.documentElement.dataset.look = to === 'system' ? (wish.matches ? 'dark' : 'light') : to
}
export const setLook = (to: Look) => {
  localStorage.setItem('look', to)
  setLookNow(to)
  paint(to)
}
wish.addEventListener('change', () => paint(look()))
paint(look())

/** The choices between light and dark for the whole app. */
export const looks = (): Choice[] =>
  [
    { to: 'light' as const, text: 'Light', icon: Sun },
    { to: 'dark' as const, text: 'Dark', icon: Moon },
    { to: 'system' as const, text: 'As the system', icon: Monitor },
  ].map(({ to, text, icon }) => ({ text, icon, on: look() === to, do: () => setLook(to) }))

export function LookButton() {
  return (
    <button
      type="button"
      class="btn plain icon"
      title="Light or dark"
      aria-label="Light or dark"
      onClick={(e) => menuUnder(e, looks())}
    >
      <Icon of={look() === 'system' ? Monitor : look() === 'dark' ? Moon : Sun} />
    </button>
  )
}
