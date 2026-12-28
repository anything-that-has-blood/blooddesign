import { createEffect, createSignal, onSettled } from 'solid-js'
import { placed } from './engine'
import type { Studio } from './studio'

/** As wide as a phone, for a component that fills its parent. */
const PAGE_WIDTH = 390
const ROOM = { w: 104, h: 64 }
/** How long a design has to rest before its pictures follow. */
const REST_MS = 400

/** A component as it looks, small. It is a page without scripts, made only while it is in view. */
export function ComponentPicture(props: { s: Studio; html: () => string }) {
  const { s } = props
  let room: HTMLSpanElement | undefined
  let frame: HTMLIFrameElement | undefined
  const [near, setNear] = createSignal(false)
  let shown = ''
  let later = 0
  const show = () => {
    const html = placed(props.html())
    if (!frame || html === shown) return
    shown = html
    frame.style.width = `${PAGE_WIDTH}px`
    frame.srcdoc = html
  }
  const fit = () => {
    const part = frame?.contentDocument?.querySelector('.dy > *')
    if (!frame || !part) return
    const { width, height } = part.getBoundingClientRect()
    if (width === 0 || height === 0) return
    const k = Math.min(1, ROOM.w / width, ROOM.h / height)
    frame.style.width = `${Math.max(PAGE_WIDTH, width)}px`
    frame.style.height = `${height}px`
    frame.style.transform = `translate(${(ROOM.w - width * k) / 2}px, ${(ROOM.h - height * k) / 2}px) scale(${k})`
    frame.style.opacity = '1'
  }
  onSettled(() => {
    const seer = new IntersectionObserver((all) => setNear(all.at(-1)?.isIntersecting ?? false), {
      rootMargin: '200px',
    })
    if (room) seer.observe(room)
    return () => {
      seer.disconnect()
      clearTimeout(later)
    }
  })
  createEffect(
    () => near() && [s.beat.see(), s.dark.see()],
    (due) => {
      clearTimeout(later)
      if (due) later = window.setTimeout(show, shown === '' ? 0 : REST_MS)
    },
  )
  return (
    <span class="component-picture" ref={room} aria-hidden="true">
      <iframe ref={frame} title="How it looks" tabindex="-1" sandbox="allow-same-origin" onLoad={fit} />
    </span>
  )
}
