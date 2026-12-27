/** How one frame gives way to the next. `back` is the way home, which is quieter. */
export type Motion = { kind: string; ms: number; back: boolean }

/** Reads what a link has, such as `from-right 350`. */
export const motionOf = (text: string | null | undefined): Motion | undefined => {
  const [kind = '', ms = ''] = (text ?? '').split(' ')
  return kind ? { kind, ms: Number(ms) || 350, back: false } : undefined
}

/** One curve for all that travels, so that a frame and what is in it feel like one thing: quick to start, long to settle. */
export const EASE = 'cubic-bezier(0.32,0.72,0,1)'
const EASE_OUT = 'cubic-bezier(0.23,1,0.32,1)'
/** The old words are gone at this part of the time, and the new ones start here. */
const GONE = 0.3
const COMES = 0.22
/** The layers that move are drawn one by one, so there are not too many of them. */
const MOST_MOVING = 150
/** So many layers come in one after the other, and the rest with the last one. */
const MOST_STEPS = 6

/** Where each frame comes from, as a part of its width and height. */
const SIDES: Record<string, [number, number]> = {
  'from-right': [1, 0],
  'from-left': [-1, 0],
  'from-bottom': [0, 1],
  'from-top': [0, -1],
}

const was = (name: string) => `::view-transition-old(${name})`
const is = (name: string) => `::view-transition-new(${name})`
const pair = (name: string) => `::view-transition-image-pair(${name})`
const group = (name: string) => `::view-transition-group(${name})`

/** The new frame slides over the old one, which goes a part of the way with it and gets a little darker. */
const slide = (
  [x, y]: [number, number],
  { back, ms }: Motion,
  { round, ground }: { round: string; ground: string },
) => {
  const [over, under] = back ? [was('root'), is('root')] : [is('root'), was('root')]
  // Far enough for its shadow, too. The one below gets an edge of its own colour, so that no gap opens between them.
  const edge = /^rgb\(/.test(ground) ? 48 : 0
  const far = (n: number) => `calc(${n * 100}% + ${n * edge}px)`
  const away = `transform:translate(${far(x)},${far(y)})`
  const behind = `transform:translate(${x * -28}%,${y * -10}%);opacity:0.8`
  const way = back ? 'to' : 'from'
  return `@keyframes over{${way}{${away}}}@keyframes under{${back ? 'from' : 'to'}{${behind}}}
${pair('root')}{overflow:clip;border-radius:${round};background:#000}
${over},${under}{animation-duration:${ms}ms;animation-timing-function:${EASE}}${over}{animation-name:over;z-index:1;box-shadow:0 0 48px rgb(0 0 0/0.22)}${under}{animation-name:under;outline:${edge}px solid ${edge ? ground : '#000'};outline-offset:-1px}`
}

type Box = { x: number; y: number; w: number; h: number }
type Layer = {
  el: HTMLElement
  box: Box
  /** Where the letters are, for a layer that has some of its own. */
  ink?: Box
  text: string
  size: number
  font: string
  colour: string
  round: string
  shadow: string
  /** What fills it, when nothing shows through. `plain` is one colour. */
  ground: string
  plain: boolean
  /** A picture has nothing in it that could be read. */
  picture: string
  middle: boolean
}
const boxOf = ({ x, y, width, height }: DOMRect): Box => ({ x, y, w: width, h: height })
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.03)

const layerOf = (el: HTMLElement, view: Window & typeof globalThis): Layer => {
  const look = view.getComputedStyle(el)
  const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
  let ink: Box | undefined
  if (own) {
    const range = el.ownerDocument.createRange()
    range.selectNodeContents(el)
    ink = boxOf(range.getBoundingClientRect())
  }
  const plain = look.backgroundImage === 'none'
  const filled = look.opacity === '1' && (!plain || /^rgb\(/.test(look.backgroundColor))
  const text = el.textContent?.trim() ?? ''
  return {
    el,
    box: boxOf(el.getBoundingClientRect()),
    ink,
    text,
    size: Number.parseFloat(look.fontSize) || 16,
    font: [look.fontFamily, look.fontWeight, look.fontStyle, look.textTransform, look.textDecorationLine].join(),
    colour: look.color,
    round: look.borderRadius || '0px',
    shadow: look.boxShadow,
    ground: filled ? (plain ? look.backgroundColor : look.background) : '',
    plain,
    picture:
      el instanceof view.HTMLImageElement
        ? el.currentSrc || el.src
        : filled && !plain && !el.childElementCount && !text
          ? look.backgroundImage
          : '',
    middle: look.textAlign === 'center' || (look.display.includes('flex') && look.justifyContent === 'center'),
  }
}

const FRAME = 'the-frame'
/** A layer is known by its class. It comes from the name, and each is there once in a page. */
const nameOf = (el: Element, page: Document) => (el.parentElement === page.body ? FRAME : el.classList[0])
const namesIn = (page: Document) =>
  new Set([...page.querySelectorAll('body [data-id]')].map((el) => nameOf(el, page) ?? ''))
/** The layers that somebody can see. */
const layersIn = (page: Document) => {
  const all = new Map<string, Layer>()
  const view = page.defaultView as (Window & typeof globalThis) | null
  for (const el of page.querySelectorAll<HTMLElement>('body [data-id]')) {
    const name = nameOf(el, page)
    if (!view || !name || all.has(name) || el.getClientRects().length === 0) continue
    if (all.size >= MOST_MOVING) break
    all.set(name, layerOf(el, view))
  }
  return all
}

/** Shows only the new one of two that look the same. */
const one = (name: string) => `${was(name)}{animation-name:none;opacity:0}${is(name)}{animation-name:none}`
/** The old one goes, and then the new one comes. What can be read is never there twice. */
const through = (name: string, ms: number) =>
  `${was(name)}{animation-name:gone;animation-duration:${ms * GONE}ms;animation-timing-function:${EASE_OUT}}
${is(name)}{animation-name:comes;animation-delay:${ms * COMES}ms;animation-duration:${ms * 0.5}ms;animation-timing-function:${EASE_OUT}}`

/** The same words in both, with the same line breaks. */
const sameWords = (old: Layer, fresh: Layer) =>
  old.ink !== undefined &&
  fresh.ink !== undefined &&
  old.text === fresh.text &&
  old.font === fresh.font &&
  near(old.ink.w / old.size, fresh.ink.w / fresh.size) &&
  near(old.ink.h / old.size, fresh.ink.h / fresh.size)

/** The letters travel and grow as one picture. Only `transform` changes, so nothing is measured on the way. */
const wordsCss = (name: string, old: Layer, fresh: Layer, ms: number) => {
  const [a, b] = [old.ink ?? old.box, fresh.ink ?? fresh.box]
  const k = old.size / fresh.size
  const x = a.x + a.w / 2 - k * (b.x + b.w / 2 - fresh.box.x)
  const y = a.y - k * (b.y - fresh.box.y)
  let css = `@keyframes ${name}-way{from{transform:translate(${x}px,${y}px) scale(${k})}}${group(name)}{animation-name:${name}-way;transform-origin:0 0}`
  if (k <= 1.01 && old.colour === fresh.colour) return css + one(name)
  // The old letters are larger or have another colour. They lie on the new ones exactly, and give way halfway.
  const left = b.x + b.w / 2 - fresh.box.x - (a.x + a.w / 2 - old.box.x) / k
  const top = b.y - fresh.box.y - (a.y - old.box.y) / k
  css += `${was(name)}{width:${old.box.w}px;height:${old.box.h}px;transform-origin:0 0;transform:translate(${left}px,${top}px) scale(${1 / k});animation-name:gone}
${is(name)}{animation-name:comes}${was(name)},${is(name)}{mix-blend-mode:plus-lighter;animation-delay:${ms * 0.1}ms;animation-duration:${ms * 0.35}ms;animation-timing-function:linear}`
  return css
}

/** The corners and the shadow go from one to the other, and the group cuts off what is too large. */
const shellCss = (name: string, old: Layer, fresh: Layer, more = '', also = '') => {
  const at = (l: Layer) => `border-radius:${l.round};box-shadow:${l.shadow}`
  return `@keyframes ${name}-shell{from{${at(old)}}to{${at(fresh)}}}${pair(name)}{overflow:clip;animation-name:${name}-shell${also};${more}}`
}

const pictureCss = (name: string, old: Layer, fresh: Layer, ms: number) => {
  // The group has the corners. Those of the picture would grow with it.
  fresh.el.style.borderRadius = '0'
  return `${shellCss(name, old, fresh)}${was(name)},${is(name)}{height:100%;object-fit:cover}
${old.picture === fresh.picture ? one(name) : `${was(name)}{z-index:1;animation-duration:${ms * 0.6}ms}${is(name)}{animation-name:none}`}`
}

/** Something filled, with things in it: they keep their size and give way to each other, and the ground around them grows. */
const thingCss = (name: string, old: Layer, fresh: Layer, ms: number) => {
  const alike =
    name !== FRAME &&
    old.text === fresh.text &&
    old.font === fresh.font &&
    old.colour === fresh.colour &&
    old.size === fresh.size &&
    near(old.box.w, fresh.box.w) &&
    near(old.box.h, fresh.box.h)
  const place = fresh.middle && old.middle ? 'left:50%;top:50%;translate:-50% -50%' : 'left:0;top:0'
  const own = (l: Layer) => `{width:${l.box.w}px;height:${l.box.h}px;${place}}`
  // The ground lies in the group alone, so nobody sees where the new things end. It changes when the old ones are gone.
  fresh.el.style.background = 'none'
  const mixes = old.plain && fresh.plain
  const shell = mixes
    ? `@keyframes ${name}-ground{from{background-color:${old.ground}}}${shellCss(name, old, fresh, `background:${fresh.ground};animation-delay:0s,${ms * COMES}ms;animation-duration:${ms}ms,${ms * 0.4}ms`, `,${name}-ground`)}`
    : shellCss(name, old, fresh, `background:${fresh.ground}`)
  return `${shell}${was(name)}${own(old)}${is(name)}${own(fresh)}${alike ? one(name) : through(name, ms)}`
}

const between = (a: Box, b: Box, p: number): Box => ({
  x: a.x + (b.x - a.x) * p,
  y: a.y + (b.y - a.y) * p,
  w: a.w + (b.w - a.w) * p,
  h: a.h + (b.h - a.h) * p,
})
const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const WAY = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]

/** Where the words or the picture of a layer are: what other words must not cross. */
const solidOf = (l: Layer) => l.ink ?? (l.picture ? l.box : undefined)

/** Whether words get to their new place without crossing something that can be read or looked at. */
const freeWay = (layer: string, before: Map<string, Layer>, after: Map<string, Layer>) => {
  const [from, to] = [before.get(layer)?.ink, after.get(layer)?.ink]
  if (!from || !to) return false
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    if (name === layer) continue
    const [old, fresh] = [before.get(name), after.get(name)]
    const [a, b] = [old && solidOf(old), fresh && solidOf(fresh)]
    // What lies below them at the start or at the end belongs together with them.
    if ((a && meet(from, a)) || (b && meet(to, b))) continue
    for (const p of WAY) {
      const me = between(from, to, p)
      if (a && b ? meet(me, between(a, b, p)) : (a && p < 0.7 && meet(me, a)) || (b && p > 0.5 && meet(me, b)))
        return false
    }
  }
  return true
}

/** The new layers that have no partner, from the top: they come in one after the other. */
const comersIn = (el: HTMLElement, partners: Set<Element>, view: Window & typeof globalThis): HTMLElement[] => {
  const inside = [...el.children].filter(
    (c): c is HTMLElement => c instanceof view.HTMLElement && c.dataset.id !== undefined && !partners.has(c),
  )
  return inside.flatMap((c) => {
    if (c.getClientRects().length === 0) return []
    const look = view.getComputedStyle(c)
    const bare = look.backgroundImage === 'none' && /, 0\)$/.test(look.backgroundColor) && look.boxShadow === 'none'
    return bare && c.querySelector(':scope > [data-id]') ? comersIn(c, partners, view) : [c]
  })
}

/** Names the layers of the new frame, and writes how each gets to its place. */
const paired = (before: Map<string, Layer>, page: Document, { kind, ms, back }: Motion, shift: [number, number]) => {
  let css = `${was('root')}{display:none}${is('root')}{animation-name:none}`
  const after = layersIn(page)
  const partners = new Set<Element>()
  for (const [layer, fresh] of after) {
    const old = before.get(layer)
    if (!old || (kind !== 'move' && layer !== FRAME)) continue
    const name = layer === FRAME ? FRAME : `l-${layer}`
    let own = ''
    if (old.picture && fresh.picture) own = pictureCss(name, old, fresh, ms)
    else if (layer === FRAME || (old.ground && fresh.ground)) own = thingCss(name, old, fresh, ms)
    else if (sameWords(old, fresh) && freeWay(layer, before, after)) own = wordsCss(name, old, fresh, ms)
    // Anything else goes where it was, and comes where it will be.
    if (!own) continue
    css += own
    partners.add(fresh.el)
    fresh.el.style.viewTransitionName = name
  }
  const frame = after.get(FRAME)?.el
  const view = page.defaultView as (Window & typeof globalThis) | null
  if (kind !== 'move' || back || !frame || !view) {
    // All of it comes at once, from the side of the link or from a little closer.
    const [x, y] = back ? shift.map((n) => -n) : shift
    const from =
      x || y ? `translate(${(x ?? 0) * 40}px,${(y ?? 0) * 40}px)` : back || kind === 'move' ? 'none' : 'scale(0.985)'
    return `${css}@keyframes frame-comes{from{opacity:0;transform:${from}}}${is(FRAME)}{animation-name:frame-comes}`
  }
  const comers = comersIn(frame, partners, view).slice(0, MOST_MOVING)
  comers.forEach((el, i) => {
    const name = `n-${i}`
    el.style.viewTransitionName = name
    // The steps between them get shorter, so that they come as a wave and all are there in time.
    const step = Math.min(i, MOST_STEPS) / Math.max(1, Math.min(comers.length - 1, MOST_STEPS))
    const late = COMES + 0.24 * (1 - (1 - step) ** 2) * Math.min(1, comers.length / 4)
    css += `${is(name)}{animation-name:rises;animation-delay:${ms * late}ms;animation-duration:${ms * 0.54}ms;animation-timing-function:${EASE_OUT}}`
  })
  return css
}

/** Takes away what only a motion needed. */
const tidy = (page: Document) => {
  for (const rules of page.querySelectorAll('style[data-motion]')) rules.remove()
  for (const el of page.querySelectorAll<HTMLElement>('body [data-id]')) {
    if (!el.style.viewTransitionName) continue
    el.style.viewTransitionName = ''
    el.style.borderRadius = ''
    el.style.background = ''
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const drawn = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))

export const canMove = (page: Document | null | undefined): page is Document =>
  page?.body != null && typeof page.startViewTransition === 'function'

/** A frame that is about to come, and when all that it needs is there. */
export type Ahead = { html: string; next: Document; there: Promise<unknown> }

/** Gets the typefaces and pictures of the next frame while the one before is still there. */
export const prepare = (page: Document, html: string): Ahead => {
  const next = new DOMParser().parseFromString(html, 'text/html')
  const known = new Set([...page.querySelectorAll('link')].map((link) => link.href))
  const links = [...next.querySelectorAll('link')]
    .map((link) => page.importNode(link))
    .filter((link) => !known.has(link.href))
    .map((link) => {
      page.head.append(link)
      return new Promise((done) => {
        link.onload = done
        link.onerror = done
      })
    })
  const pictures = [...next.querySelectorAll('img')].map((img) => {
    const early = new Image()
    early.src = img.src
    return early.decode().catch(() => undefined)
  })
  const fonts = Promise.all(links).then(() => {
    const families = new Set([...page.fonts].map((face) => face.family.replaceAll(/^["']|["']$/g, '')))
    const weights = new Set(['400', ...[...html.matchAll(/font-weight:\s*(\d{3})/g)].map((found) => found[1])])
    const words = next.body.textContent ?? ''
    const asks = [...families].flatMap((family) =>
      html.includes(family) ? [...weights].map((weight) => page.fonts.load(`${weight} 16px "${family}"`, words)) : [],
    )
    return Promise.allSettled(asks)
  })
  return { html, next, there: Promise.all([fonts, ...pictures]) }
}

/** What a motion needs to know from the place where it runs. */
export type Stage = {
  /** The page has another size on the way than before. */
  sized: boolean
  /** The frames have different sizes, so one grows into the other. */
  differ: boolean
  /** The next page is in. It wires links and gives the frame its size. */
  put: () => void
  /** Everything starts now. Gives the motion of the page itself, if it has one. */
  start: () => Animation | undefined
  isOver: () => boolean
  scroll: number
}

/** A motion that runs. `turn` makes it go the other way from where it is, and says whether that worked. */
export type Running = { turn: (home: Ahead) => boolean; done: Promise<void> }

/** Puts another page of the engine into the place of the one that is there, with a motion between both. */
export const moveTo = (page: Document, ahead: Ahead, asked: Motion, stage: Stage): Running => {
  // Who asked for less motion gets a short fade: nothing travels.
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches
  const motion = quiet ? { kind: 'fade', ms: Math.min(asked.ms, 150), back: true } : asked
  const { ms } = motion
  const side = SIDES[motion.kind]
  const slides = side !== undefined && !stage.differ
  const left = page.defaultView?.scrollY ?? 0
  let all: Animation[] = []
  let home: Ahead | undefined

  const swap = ({ next }: Ahead, scroll: number) => {
    const style = next.head.querySelector('style')
    if (style) page.querySelector('style:not([data-motion])')?.replaceWith(page.importNode(style, true))
    if (next.body.dataset.theme) page.body.dataset.theme = next.body.dataset.theme
    else delete page.body.dataset.theme
    page.body.replaceChildren(...[...next.body.childNodes].map((node) => page.importNode(node, true)))
    stage.put()
    page.defaultView?.scrollTo(0, scroll)
  }

  const run = async () => {
    await Promise.race([Promise.all([ahead.there, stage.sized && drawn()]), wait(250)])
    if (stage.isOver()) return
    tidy(page)
    const rules = page.createElement('style')
    rules.dataset.motion = ''
    const every = [was('*'), is('*'), group('*'), pair('*')].join()
    rules.textContent = `::view-transition{pointer-events:none}${every}{animation-duration:${ms}ms;animation-timing-function:${EASE};animation-fill-mode:both}
${was('*')},${is('*')}{mix-blend-mode:normal}${was('*')}{animation-name:gone;animation-duration:${ms * GONE}ms;animation-timing-function:${EASE_OUT}}
@keyframes gone{to{opacity:0}}@keyframes comes{from{opacity:0}}@keyframes rises{from{opacity:0;transform:translateY(14px)}}`
    let before = new Map<string, Layer>()
    const lookNow = () => {
      const top = page.body.querySelector('[data-id]')
      const look = top && page.defaultView?.getComputedStyle(top)
      return { round: look?.borderRadius ?? '0px', ground: look?.backgroundColor ?? '' }
    }
    const looked = lookNow()
    if (!slides) {
      before = layersIn(page)
      const names = motion.kind === 'move' ? namesIn(ahead.next) : new Set([FRAME])
      for (const [name, { el }] of before)
        if (names.has(name)) el.style.viewTransitionName = name === FRAME ? FRAME : `l-${name}`
    }
    page.head.append(rules)

    const move = page.startViewTransition(async () => {
      swap(ahead, stage.scroll)
      // Asks for a layout, so that the page knows which fonts it needs. They are there, so this takes no time.
      void page.body.offsetHeight
      await Promise.race([page.fonts.ready, wait(100)])
      // On the way back the new frame is the one below.
      if (slides) rules.textContent += slide(side, motion, motion.back ? lookNow() : looked)
      else rules.textContent += paired(before, page, motion, quiet ? [0, 0] : (side ?? [0, 0]))
    })
    move.finished.catch(() => undefined)
    try {
      await move.ready
      const own = stage.start()
      all = page.getAnimations().filter((a) => {
        const at = a.effect instanceof (page.defaultView ?? window).KeyframeEffect ? a.effect.pseudoElement : ''
        return at?.startsWith('::view-transition')
      })
      if (own) all.push(own)
      await Promise.all(all.map((a) => a.finished))
      // Turned round: the page that was there comes back before the browser shows what lies below.
      if (home && !stage.isOver()) {
        swap(home, left)
        move.skipTransition()
      }
    } catch {
      // The browser gave the motion up, and the new page is there.
    }
    // Safari keeps those that ended early.
    for (const a of all) a.cancel()
    all = []
    await move.finished.catch(() => undefined)
    if (!stage.isOver()) tidy(page)
  }

  return {
    turn: (to) => {
      if (all.length === 0) return false
      const at = Math.max(...all.map((a) => Number(a.currentTime ?? 0)))
      const rate = home ? 1 : -1
      home = home ? undefined : to
      for (const a of all) {
        a.playbackRate = rate
        a.currentTime = at
      }
      return true
    },
    done: run(),
  }
}
