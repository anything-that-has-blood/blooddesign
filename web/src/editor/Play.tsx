import { ArrowLeft, ArrowRight, X } from 'lucide'
import { createEffect, createSignal, onSettled, Show } from 'solid-js'
import { Icon } from '../ui'
import { placed } from './engine'
import { type Option, Pick } from './fields'
import { Runner } from './live'
import { versionsOf } from './Sizes'
import type { Studio } from './studio'

const TABLET = '834x1194'
const PHONE = '393x852'
const own: Option = { id: '', text: 'As designed' }
const screens: Option[] = [
  own,
  { id: '1920x1080', text: '1920 × 1080' },
  { id: '2560x1440', text: '2560 × 1440' },
  { id: '3440x1440', text: '3440 × 1440, ultrawide' },
  { id: '1280x800', text: '1280 × 800, Steam Deck' },
  { id: '1024x768', text: '1024 × 768, 4:3' },
  { id: TABLET, text: '834 × 1194, tablet' },
  { id: PHONE, text: '393 × 852, phone' },
]

/** Plays the design: one frame at a time, and links lead from one to the next. The page inside has no scripts but
 * those of live frames, which run in frames of their own. */
export function Play(props: { s: Studio; first: string; close: () => void }) {
  const { s } = props
  const boards = () => s.layers.now.filter((l) => l.depth === 0 && !l.hidden && !l.size).reverse()
  /** A version for another size is played as its frame, on a screen of that size. */
  const { first } = props
  const asked = s.layers.now.find((l) => l.id === first && l.size)
  const homeOf = (id: string) => s.layers.now.find((l) => l.id === id && l.size)?.of ?? id
  const [trail, setTrail] = createSignal<string[]>([homeOf(first) || boards()[0]?.id || ''])
  const now = () => trail().at(-1) ?? ''
  const sized = () => versionsOf(s.layers.now, now()).length > 0
  const [screen, setScreen] = createSignal(
    asked?.size === 'tablet' ? TABLET : asked || (sized() && innerWidth < 768) ? PHONE : '',
  )
  let frame: HTMLIFrameElement | undefined
  let box: HTMLDivElement | undefined
  let runner: Runner | undefined

  const go = (to: string) => {
    if (to === 'back') setTrail((all) => (all.length > 1 ? all.slice(0, -1) : all))
    else if (s.canvas.el(to)) setTrail((all) => [...all, homeOf(to)])
  }
  const step = (by: number) => {
    const list = boards()
    const next = list[list.findIndex((l) => l.id === now()) + by]
    if (next) setTrail((all) => [...all, next.id])
  }

  /** The size of the frame, or that of the screen on which somebody wants to see it. */
  const sizeNow = () => {
    const [w = 0, h = 0] = screen().split('x').map(Number)
    return w > 0 ? { w, h } : s.canvas.box(now())
  }
  const fit = () => {
    const size = sizeNow()
    const top = frame?.contentDocument?.querySelector<HTMLElement>(`[data-id="${now()}"]`)
    // A page for all sizes finds its own width and height.
    if (top && !sized()) {
      top.style.width = screen() && size ? `${size.w}px` : ''
      top.style.height = screen() && size ? `${size.h}px` : ''
      for (const back of top.querySelectorAll<HTMLElement>('[data-backdrop]'))
        for (const side of ['width', 'height']) back.style.setProperty(side, screen() ? '100%' : '')
    }
    const room = box?.getBoundingClientRect()
    if (!frame || !size || !room) return
    const tall = size.h > size.w * 1.4 && size.w > 700
    const k = tall
      ? Math.min(1, room.width / size.w)
      : Math.min(size.w > 700 ? 4 : 1, room.width / size.w, room.height / size.h)
    frame.style.width = `${size.w}px`
    frame.style.height = `${tall ? room.height / k : size.h}px`
    frame.style.transform = `scale(${k})`
    frame.style.left = `${(room.width - size.w * k) / 2}px`
    frame.style.top = `${tall ? 0 : Math.max(0, (room.height - size.h * k) / 2)}px`
  }

  const ready = () => {
    const page = frame?.contentDocument
    if (!page?.defaultView) return
    fit()
    runner?.end()
    runner = new Runner(page.defaultView, props.close)
    for (const live of page.querySelectorAll<HTMLIFrameElement>('iframe[srcdoc]')) {
      const code = live.srcdoc
      runner.run(live, () => ({ code, theme: s.dark.now ? 'dark' : 'light' }))
    }
    page.addEventListener('click', (e) => {
      const hit =
        page.defaultView && e.target instanceof page.defaultView.Element
          ? e.target.closest('[data-link], a[href]')
          : null
      if (!hit) return
      e.preventDefault()
      const link = hit.getAttribute('data-link') ?? hit.getAttribute('href')
      if (link?.startsWith('#') || link === 'back') go(link.replace(/^#/, ''))
      else open(hit.getAttribute('href') ?? '', '_blank', 'noopener')
    })
    page.addEventListener('keydown', keys)
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') props.close()
    if (e.key === 'ArrowRight' || e.key === ' ') step(1)
    if (e.key === 'ArrowLeft') step(-1)
  }

  createEffect(now, (id) => {
    if (!frame || !id) return
    frame.srcdoc = placed(s.engine('html', { ids: [id], title: 'Play', theme: s.dark.now ? 'dark' : '', use: 'play' }))
    fit()
  })
  createEffect(screen, fit)
  onSettled(() => {
    addEventListener('resize', fit)
    addEventListener('keydown', keys)
    fit()
    box?.focus()
    return () => {
      runner?.end()
      removeEventListener('resize', fit)
      removeEventListener('keydown', keys)
    }
  })

  const at = () => boards().findIndex((l) => l.id === now())
  return (
    <div class="play" role="dialog" aria-label="Playing the design">
      <div class="play-bar">
        <Show when={boards().length > 1}>
          <button
            type="button"
            class="btn plain icon small"
            aria-label="Previous frame"
            disabled={at() <= 0}
            onClick={() => step(-1)}
          >
            <Icon of={ArrowLeft} />
          </button>
        </Show>
        <span>
          {boards()[at()]?.title}{' '}
          <Show when={boards().length > 1}>
            · {at() + 1} of {boards().length}
          </Show>
        </span>
        <Show when={boards().length > 1}>
          <button
            type="button"
            class="btn plain icon small"
            aria-label="Next frame"
            disabled={at() === boards().length - 1}
            onClick={() => step(1)}
          >
            <Icon of={ArrowRight} />
          </button>
        </Show>
        <div class="play-size">
          <Pick title="Show it on a screen of this size" value={screen()} options={screens} set={setScreen} />
        </div>
        <button type="button" class="btn plain icon small" aria-label="Stop playing" onClick={() => props.close()}>
          <Icon of={X} />
        </button>
      </div>
      <div class="play-room" ref={box} tabindex="-1">
        <iframe ref={frame} title="The design" onLoad={ready} />
      </div>
    </div>
  )
}
