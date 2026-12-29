import { ArrowLeft, ArrowRight, ChevronDown, X } from 'bloodicons/nodes'
import { createEffect, createSignal, onSettled, Show } from 'solid-js'
import { Icon } from '../ui'
import { placed } from './engine'
import { type Option, Pick } from './fields'
import { Runner } from './live'
import { type Ahead, canMove, canOpen, EASE, type Motion, motionOf, moveTo, prepare, type Running } from './motion'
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

/** Where somebody can tap: a line inside the edge, so that nothing moves and nothing cuts it off. It comes at once and
 * goes slowly. */
const HINT_MS = 1600
const HINTS = `
:is([data-link], a[href]) { outline: 2px solid transparent !important; outline-offset: -2px !important; transition: outline-color 400ms ease; }
.hinted :is([data-link], a[href]) { outline-color: rgb(47 128 237 / 65%) !important; transition-duration: 120ms; }
@media (hover: hover) and (pointer: fine) { :is([data-link], a[href]):hover { outline-color: rgb(47 128 237 / 65%) !important; transition-duration: 120ms; } }
`

/** Plays the design: one frame at a time, and links lead from one to the next. The page inside has no scripts but
 * those of live frames, which run in frames of their own. */
export function Play(props: { s: Studio; first: string; close: () => void }) {
  const { s } = props
  /** The frames of all pages: links may lead to any of them, although the canvas has only one page. */
  const everywhere = s.engine('screens', null)
  const far = (id: string) => everywhere.find((f) => f.id === id || f.sizes?.some((v) => v.id === id))
  /** The frames on the page of the one that shows. */
  const boards = (): { id: string; title: string }[] => {
    const page = far(now())?.page ?? s.about.now.page
    if (page !== s.about.now.page) return everywhere.filter((f) => f.page === page)
    return s.layers.now.filter((l) => l.depth === 0 && !l.hidden && !l.size).reverse()
  }
  const isThere = (id: string) => s.canvas.el(id) !== null || far(id) !== undefined
  /** A version for another size is played as its frame, on a screen of that size. */
  const { first } = props
  const asked = s.layers.now.find((l) => l.id === first && l.size)
  const homeOf = (id: string) => s.layers.now.find((l) => l.id === id && l.size)?.of ?? far(id)?.id ?? id
  /** The frames that led here, how each came, and how far somebody had scrolled in it. */
  type Visit = { id: string; motion?: Motion; scroll?: number }
  const opened = s.layers.now.findLast((l) => l.depth === 0 && !l.hidden && !l.size)?.id ?? everywhere[0]?.id
  const [trail, setTrail] = createSignal<Visit[]>([{ id: first ? homeOf(first) : (opened ?? '') }])
  const now = () => trail().at(-1)?.id ?? ''
  const sized = () => versionsOf(s.layers.now, now()).length > 0 || (far(now())?.sizes?.length ?? 0) > 0
  const [screen, setScreen] = createSignal(
    asked?.size === 'tablet' ? TABLET : asked || (sized() && innerWidth < 768) ? PHONE : '',
  )
  let frame: HTMLIFrameElement | undefined
  let box: HTMLDivElement | undefined
  let runner: Runner | undefined

  /** How the frame that is about to show comes in. */
  let coming: Motion | undefined
  /** Counts the changes of the frame, so that a motion knows when it is out of date. */
  let turn = 0
  let moving = false
  /** The motion that runs, and the frames at both ends of it. */
  let running: (Running & { ends: string[] }) | undefined
  let shown = ''
  /** The frame behind a link that somebody presses: it gets ready while the button is still down. */
  let ahead: Ahead | undefined

  const go = (to: string, motion?: Motion) => {
    if (to === 'back') {
      const last = trail().at(-1)?.motion
      coming = motion ?? (last && { ...last, back: true })
      setTrail((all) => (all.length > 1 ? all.slice(0, -1) : all))
    } else if (isThere(to) && homeOf(to) !== now()) {
      coming = motion
      const scroll = frame?.contentWindow?.scrollY
      setTrail((all) => [...all.slice(0, -1), { ...(all.at(-1) as Visit), scroll }, { id: homeOf(to), motion }])
    }
  }
  const step = (by: number) => {
    const list = boards()
    const next = list[list.findIndex((l) => l.id === now()) + by]
    coming = undefined
    if (next) setTrail((all) => [...all, { id: next.id }])
  }

  /** The size of the frame, or that of the screen on which somebody wants to see it. */
  const sizeNow = () => {
    const [w = 0, h = 0] = screen().split('x').map(Number)
    return w > 0 ? { w, h } : (s.canvas.box(now()) ?? farSize())
  }
  /** The size of a frame on another page: what is played knows it, and until it is there the design does. */
  const farSize = () => {
    const top = frame?.contentDocument?.querySelector<HTMLElement>(`[data-id="${now()}"]`)
    const known = far(now())
    const size = { w: known?.w || top?.offsetWidth || 1280, h: known?.h || top?.offsetHeight || 800 }
    return known && size
  }
  /** Gives the frame its size, and says where it lies in the room. */
  const measure = () => {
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
    if (!frame || !size || !room) return undefined
    const tall = size.h > size.w * 1.4 && size.w > 700
    const k = tall
      ? Math.min(1, room.width / size.w)
      : Math.min(size.w > 700 ? 4 : 1, room.width / size.w, room.height / size.h)
    return {
      w: size.w,
      h: tall ? room.height / k : size.h,
      k,
      left: (room.width - size.w * k) / 2,
      top: tall ? 0 : Math.max(0, (room.height - size.h * k) / 2),
    }
  }
  type Place = NonNullable<ReturnType<typeof measure>>
  let place: Place | undefined
  const lay = (to: Place, { w, h }: { w: number; h: number } = to) => {
    if (!frame) return
    frame.style.width = `${w}px`
    frame.style.height = `${h}px`
    frame.style.transform = `translate(${to.left}px, ${to.top}px) scale(${to.k})`
  }
  const fit = () => {
    place = measure()
    if (place && !moving) lay(place)
  }

  /** The pages that listen already. */
  const listening = new WeakSet<Document>()
  /** Links work as soon as the frame is there. Its fonts and pictures can take much longer. */
  let waits = 0
  const soon = (old: Document | null | undefined) => {
    cancelAnimationFrame(waits)
    const look = () => {
      const page = frame?.contentDocument
      if (page && page !== old && page.readyState !== 'loading' && page.querySelector('[data-id]')) ready()
      else waits = requestAnimationFrame(look)
    }
    waits = requestAnimationFrame(look)
  }
  const ready = () => {
    const page = frame?.contentDocument
    if (!page?.defaultView) return
    fit()
    if (listening.has(page) || !page.querySelector('[data-id]')) return
    listening.add(page)
    wire(page)
    hint(page)
    page.addEventListener('click', (e) => {
      const hit =
        page.defaultView && e.target instanceof page.defaultView.Element
          ? e.target.closest('[data-link], a[href]')
          : null
      if (!hit) return hint(page)
      e.preventDefault()
      page.documentElement.classList.remove('hinted')
      const link = hit.getAttribute('data-link') ?? hit.getAttribute('href')
      if (link?.startsWith('#') || link === 'back')
        go(
          link.replace(/^#/, ''),
          motionOf(
            hit.getAttribute('data-motion'),
            canOpen(hit) ? (hit.getAttribute('data-id') ?? undefined) : undefined,
          ),
        )
      else open(hit.getAttribute('href') ?? '', '_blank', 'noopener')
    })
    page.addEventListener('pointerdown', (e) => {
      const at = page.defaultView && e.target instanceof page.defaultView.Element ? e.target : null
      const link = at?.closest('[data-link]')
      const to = link?.getAttribute('data-link') ?? ''
      const id = to === 'back' ? trail().at(-2)?.id : homeOf(to.replace(/^#/, ''))
      const moves = to === 'back' ? trail().at(-1)?.motion : link?.getAttribute('data-motion')
      if (id && moves && isThere(id) && canMove(page)) ahead = prepare(page, htmlOf(id))
    })
    page.addEventListener('keydown', keys)
  }
  /** Shows for a moment where somebody can tap. */
  let hinting = 0
  const hint = (page: Document) => {
    if (!page.getElementById('hints')) {
      const style = page.createElement('style')
      style.id = 'hints'
      style.textContent = HINTS
      page.head.append(style)
    }
    clearTimeout(hinting)
    page.documentElement.classList.add('hinted')
    hinting = setTimeout(() => page.documentElement.classList.remove('hinted'), HINT_MS)
  }
  /** Lets the live frames of a page run. */
  const wire = (page: Document) => {
    if (!page.defaultView) return
    runner?.end()
    runner = new Runner(page.defaultView, props.close)
    for (const live of page.querySelectorAll<HTMLIFrameElement>('iframe[srcdoc]')) {
      const code = live.srcdoc
      runner.run(live, () => ({ code, theme: s.dark.now ? 'dark' : 'light' }))
    }
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') props.close()
    if (e.key === 'ArrowRight' || e.key === ' ') step(1)
    if (e.key === 'ArrowLeft') step(-1)
  }

  const htmlOf = (id: string) =>
    placed(s.engine('html', { ids: [id], title: 'Play', theme: s.dark.now ? 'dark' : '', use: 'play' }))
  createEffect(trail, (all) => {
    const { id = '', scroll = 0 } = all.at(-1) ?? {}
    if (!frame || !id) return
    const html = htmlOf(id)
    const motion = coming
    const page = frame.contentDocument
    const from = shown
    shown = id
    coming = undefined
    if (page && motion && place && canMove(page)) {
      const next = ahead?.html === html ? ahead : prepare(page, html)
      ahead = undefined
      // Whoever changes their mind on the way sees the motion turn round, and not a jump.
      if (running?.ends.includes(id) && running.turn(next)) return
      turn += 1
      running = undefined
      show(page, next, motion, { ...place, id: from }, turn, id, scroll)
      return
    }
    turn += 1
    running = undefined
    moving = false
    frame.classList.remove('moving')
    frame.srcdoc = html
    soon(page)
    fit()
  })
  /**
   * Moves on to the next frame. A browser gives up a motion when the page changes its size meanwhile, so the page is
   * large enough for both frames until the end, and only its place in the room moves.
   */
  const show = async (
    page: Document,
    next: Ahead,
    motion: Motion,
    from: Place & { id: string },
    mine: number,
    id: string,
    scroll: number,
  ) => {
    moving = true
    const to = measure() ?? from
    const both = { w: Math.max(from.w, to.w), h: Math.max(from.h, to.h) }
    const differ = Math.abs(from.w - to.w) > 1 || Math.abs(from.h - to.h) > 1
    frame?.classList.add('moving')
    lay(from, both)
    const at = (p: Place) => ({ transform: `translate(${p.left}px, ${p.top}px) scale(${p.k})` })
    const run = moveTo(page, next, motion, {
      sized: both.w !== from.w || both.h !== from.h,
      differ,
      scroll,
      isOver: () => mine !== turn,
      put: () => {
        wire(page)
        place = measure() ?? to
      },
      // The room and the page start in the same moment.
      start: () => {
        const end = place ?? to
        lay(end, both)
        return at(from).transform === at(end).transform
          ? undefined
          : frame?.animate([at(from), at(end)], { duration: motion.ms, easing: EASE, fill: 'both' })
      },
    })
    running = { ...run, ends: [from.id, id] }
    await run.done
    if (mine !== turn) return
    running = undefined
    moving = false
    for (const a of frame?.getAnimations() ?? []) a.cancel()
    frame?.classList.remove('moving')
    fit()
    hint(page)
  }
  createEffect(screen, fit)
  onSettled(() => {
    addEventListener('resize', fit)
    addEventListener('keydown', keys)
    fit()
    box?.focus()
    return () => {
      cancelAnimationFrame(waits)
      clearTimeout(hinting)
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
        <span class="play-name">{boards()[at()]?.title}</span>
        <Show when={boards().length > 1}>
          <span class="play-count">
            {at() + 1} of {boards().length}
          </span>
        </Show>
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
          <Icon of={ChevronDown} size={14} />
        </div>
        <button
          type="button"
          class="btn plain icon small play-end"
          aria-label="Stop playing"
          onClick={() => props.close()}
        >
          <Icon of={X} />
        </button>
      </div>
      <div class="play-room" ref={box} tabindex="-1">
        <iframe ref={frame} title="The design" onLoad={ready} />
      </div>
    </div>
  )
}
