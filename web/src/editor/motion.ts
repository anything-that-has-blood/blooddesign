/** How one frame gives way to the next. `back` is the same motion the other way round. */
export type Motion = { kind: string; ms: number; back: boolean }

/** Reads what a link has, such as `from-right 350`. */
export const motionOf = (text: string | null | undefined): Motion | undefined => {
  const [kind = '', ms = ''] = (text ?? '').split(' ')
  return kind ? { kind, ms: Number(ms) || 350, back: false } : undefined
}

const SIDES: Record<string, string> = {
  'from-right': '100% 0',
  'from-left': '-100% 0',
  'from-bottom': '0 100%',
  'from-top': '0 -100%',
}
const other = (at: string) => at.replace(/-?100%/, (n) => (n === '100%' ? '-100%' : '100%'))

const slide = ({ kind, back }: Motion, side: string) => {
  const [old, fresh] = ['::view-transition-old(root)', '::view-transition-new(root)']
  const still = 'animation:none;mix-blend-mode:normal;opacity:1'
  // From the sides both move, as one long page. From above and below the new one lies on top.
  if (kind === 'from-right' || kind === 'from-left') {
    const [from, to] = back ? [other(side), side] : [side, other(side)]
    return `@keyframes come{from{translate:${from}}}@keyframes leave{to{translate:${to}}}${old}{animation-name:leave;mix-blend-mode:normal}${fresh}{animation-name:come;mix-blend-mode:normal}`
  }
  return back
    ? `@keyframes leave{to{translate:${side}}}${old}{animation-name:leave;mix-blend-mode:normal;z-index:1}${fresh}{${still}}`
    : `@keyframes come{from{translate:${side}}}${old}{${still}}${fresh}{animation-name:come;mix-blend-mode:normal}`
}

export const EASE = 'cubic-bezier(0.3,0,0.1,1)'
/** The layers that move are drawn one by one, so there are not too many of them. */
const MOST_MOVING = 150

type Layer = { el: HTMLElement; size: number; round: string; words: boolean; solid: boolean; align: string }
/** The layers that somebody can see, by their class. It comes from the name, and each is there once in a page. */
const layersIn = (page: Document) => {
  const all = new Map<string, Layer>()
  const view = page.defaultView
  for (const el of page.querySelectorAll<HTMLElement>('body [data-id]')) {
    const name = el.parentElement === page.body ? 'the-frame' : el.classList[0]
    if (!view || !name || all.has(name) || el.getClientRects().length === 0) continue
    const look = view.getComputedStyle(el)
    all.set(name, {
      el,
      size: Number.parseFloat(look.fontSize) || 16,
      round: look.borderRadius || '0px',
      words: [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()),
      // Something that lets nothing through, and has nothing around it that a clip would cut off.
      solid:
        look.boxShadow === 'none' &&
        look.opacity === '1' &&
        (el instanceof view.HTMLImageElement || look.backgroundImage !== 'none' || /^rgb\(/.test(look.backgroundColor)),
      align: look.textAlign,
    })
  }
  return all
}

const FADES = '@keyframes out{to{opacity:0}}@keyframes in{from{opacity:0}}'

/** Words grow by the size of their letters, so that the old and the new ones lie on each other all the way. */
const wordsCss = (name: string, old: Layer, fresh: Layer) => {
  const [was, is] = [`::view-transition-old(${name})`, `::view-transition-new(${name})`]
  const k = fresh.size / old.size
  const side = /right|end/.test(fresh.align) ? 'right' : fresh.align === 'center' ? 'center' : 'left'
  const place =
    side === 'left'
      ? 'left:0;right:auto'
      : side === 'right'
        ? 'left:auto;right:0'
        : 'left:50%;right:auto;translate:-50% 0'
  return `@keyframes ${name}-out{to{scale:${k}}}@keyframes ${name}-in{from{scale:${1 / k}}}::view-transition-image-pair(${name}){isolation:isolate}${was},${is}{width:auto;height:auto;${place};transform-origin:${side} top;mix-blend-mode:plus-lighter}${was}{animation-name:out,${name}-out}${is}{animation-name:in,${name}-in}`
}

/** The new one lies below, and the old one fades above it. The group has the corners, so none of them is stretched. */
const solidCss = (name: string, old: Layer, fresh: Layer, fit: string) => {
  const [was, is] = [`::view-transition-old(${name})`, `::view-transition-new(${name})`]
  return `@keyframes ${name}-round{from{border-radius:${old.round}}to{border-radius:${fresh.round}}}::view-transition-image-pair(${name}){overflow:clip;animation-name:${name}-round;border-radius:${fresh.round}}${was},${is}{height:100%;object-fit:${fit};object-position:0 0;mix-blend-mode:normal}${was}{z-index:1;animation-name:out}${is}{animation-name:none;opacity:1}`
}

/** Names the layers that are there on both sides, and writes how each gets from one place to the other. */
const paired = (before: Map<string, Layer>, after: Map<string, Layer>) => {
  let css = FADES
  let left = MOST_MOVING
  for (const [layer, fresh] of after) {
    const old = before.get(layer)
    if (!old || left-- <= 0) continue
    const name = `l-${layer}`
    fresh.el.style.viewTransitionName = name
    if (fresh.words && old.words && !fresh.solid && !old.solid) css += wordsCss(name, old, fresh)
    else if (fresh.solid) {
      css += solidCss(name, old, fresh, layer === 'the-frame' ? 'none' : 'fill')
      fresh.el.style.borderRadius = '0'
    } else css += `::view-transition-old(${name}),::view-transition-new(${name}){height:100%}`
  }
  return css
}

/** Takes away what only a motion needed. */
const tidy = (page: Document) => {
  for (const rules of page.querySelectorAll('style[data-motion]')) rules.remove()
  for (const el of page.querySelectorAll<HTMLElement>('body [data-id]')) {
    if (!el.style.viewTransitionName) continue
    el.style.viewTransitionName = ''
    el.style.borderRadius = ''
  }
}

const slow = (ms: number) => new Promise((done) => setTimeout(done, ms))
const drawn = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))

export const canMove = (page: Document | null | undefined): page is Document =>
  page?.body != null &&
  typeof page.startViewTransition === 'function' &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Puts another page of the engine into the place of the one that is there, with a motion between both. `put` runs as
 * soon as the new one is in: it wires links and gives the frame its size.
 */
export const moveTo = async (page: Document, html: string, motion: Motion, put: () => void, isOver: () => boolean) => {
  const next = new DOMParser().parseFromString(html, 'text/html')
  // What the next frame needs is there before anything moves.
  const known = new Set([...page.querySelectorAll('link')].map((link) => link.href))
  const loads = [...next.querySelectorAll('link')]
    .map((link) => page.importNode(link))
    .filter((link) => !known.has(link.href))
    .map((link) => {
      page.head.append(link)
      return new Promise((done) => {
        link.onload = done
        link.onerror = done
      })
    })
  await Promise.race([Promise.all([...loads, drawn()]), slow(600)])
  if (isOver()) return

  tidy(page)
  const rules = page.createElement('style')
  rules.dataset.motion = ''
  const side = SIDES[motion.kind]
  const base = `::view-transition-group(*),::view-transition-image-pair(*),::view-transition-old(*),::view-transition-new(*){animation-duration:${motion.ms}ms;animation-timing-function:${EASE}}`
  rules.textContent = base + (side ? slide(motion, side) : '')
  const moves = motion.kind === 'move'
  const before = moves ? layersIn(page) : new Map<string, Layer>()
  // The names of both sides are only known when both are there, and those of layers that are left alone do no harm.
  page.head.append(rules)
  if (moves) {
    const names = namesIn(next)
    for (const [name, { el }] of before) if (names.has(name)) el.style.viewTransitionName = `l-${name}`
  }

  const move = page.startViewTransition(async () => {
    page
      .querySelector('style:not([data-motion])')
      ?.replaceWith(page.importNode(next.head.querySelector('style') ?? rules, true))
    if (next.body.dataset.theme) page.body.dataset.theme = next.body.dataset.theme
    else delete page.body.dataset.theme
    page.body.replaceChildren(...[...next.body.childNodes].map((node) => page.importNode(node, true)))
    page.defaultView?.scrollTo(0, 0)
    put()
    // Asks for a layout, so that the page knows which fonts it needs.
    void page.body.offsetHeight
    await Promise.race([page.fonts.ready, slow(600)])
    if (moves) rules.textContent += paired(before, layersIn(page))
  })
  move.ready.catch(() => undefined)
  await move.finished.catch(() => undefined)
  if (isOver()) return
  tidy(page)
}

const namesIn = (page: Document) =>
  new Set([
    'the-frame',
    ...[...page.querySelectorAll('body [data-id]')]
      .filter((el) => el.parentElement !== page.body)
      .map((el) => el.classList[0]),
  ])
