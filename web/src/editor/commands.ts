import { keepPicture } from '../api'
import { accent } from '../brand'
import { track } from '../insights'
import { isFont } from '../typeface'
import { copyText, tell, tellWhy } from '../ui'
import { isDesign } from '../waiting'
import { sourceOf } from '../webfile'
import { around, type Box, bottom, right } from './canvas'
import { isWindow } from './crop'
import { type DesignNode, type Op, px, round, type Style, type Way } from './engine'
import { answerFonts, placeLayers, readCopied } from './figfile'
import { inside, reachable } from './files'
import { type Hold, type Holds, holdsOf, isPinned, type Place, pinned } from './pins'
import { type Studio, setOp } from './studio'

const css = (n: number) => `${round(n, 100)}px`

/** Whether a frame lays out its children itself. An empty one without a layout leaves them where they are put. */
export const flows = (el: Element): boolean => {
  const { display } = getComputedStyle(el)
  return display.includes('flex') || display.includes('grid')
}
export const isLoose = (el: Element) => getComputedStyle(el).position === 'absolute'

/** Only the outermost of the picked nodes that a command can move about. */
export const roots = (s: Studio, ids = s.picked.now): string[] =>
  ids.filter((id) => {
    if (id.includes('/')) return false
    const holders = s.canvas.chain(id).slice(0, -1)
    return !holders.some((h) => ids.includes(h))
  })

/** The same nodes from back to front, as they lie in the design. */
export const inOrder = (s: Studio, ids: string[]): string[] =>
  [...ids].sort((a, b) => {
    const one = s.canvas.el(a)
    const other = s.canvas.el(b)
    return one && other && one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  })

export const pageOf = (s: Studio) => s.about.now.page

/** Where the inner edge of a frame is, from which its children are placed. */
export const origin = (s: Studio, parent: string): { x: number; y: number } => {
  const el = s.canvas.el(parent)
  const box = s.canvas.box(parent)
  return el && box ? { x: box.x + el.clientLeft, y: box.y + el.clientTop } : { x: 0, y: 0 }
}

export const styleOf = (el: HTMLElement): Style =>
  Object.fromEntries(
    ['left', 'top', 'right', 'bottom', 'width', 'height', 'translate'].map((k) => [k, el.style.getPropertyValue(k)]),
  )

/** The size of a frame inside its border. */
export const roomOf = (s: Studio, parent: string): { w: number; h: number } => {
  const el = s.canvas.el(parent)
  return { w: el?.clientWidth ?? 0, h: el?.clientHeight ?? 0 }
}

/** The styles that put a node at a place of the canvas, held by the same edges as before, or by those that `want` names. */
export const placeStyle = (s: Studio, id: string, box: Place, want?: Holds): Style => {
  const el = s.canvas.el(id)
  const parent = s.canvas.parent(id)
  const from = origin(s, parent)
  const at = { ...box, x: box.x - from.x, y: box.y - from.y }
  const style = el ? styleOf(el) : {}
  const holds = want ?? holdsOf(style)
  if (parent && isPinned(want ? { x: 'end', y: 'end' } : holds)) return pinned(style, at, roomOf(s, parent), holds)
  const place: Style = { left: css(at.x), top: css(at.y) }
  if (style.right) place.right = ''
  if (style.bottom) place.bottom = ''
  return place
}

const styleOps = (id: string, style: Style): Op[] =>
  Object.entries(style).map(([k, value]) => ({ op: 'set', id, key: `style.${k}`, value }))

/** In another frame a node is held by its left and top again. */
const cornerOps = (id: string, left: string, top: string): Op[] =>
  styleOps(id, { left, top, right: '', bottom: '', translate: '' })

/** The changes that put a node at a place, whichever edges it is held by. */
export const placeOps = (s: Studio, id: string, to: { x: number; y: number }): Op[] => {
  const box = s.canvas.box(id)
  return styleOps(id, placeStyle(s, id, { w: box?.w ?? 0, h: box?.h ?? 0, ...to }))
}

/** Lets a node keep its distance to other edges of its frame, and leaves it where it is. */
export const pin = (s: Studio, axis: 'x' | 'y', to: Hold) => {
  s.change(
    roots(s).flatMap((id) => {
      const el = s.canvas.el(id)
      const box = s.canvas.box(id)
      if (!el || !box || !isLoose(el) || !s.canvas.parent(id)) return []
      const { x, y, w, h } = box
      // The middle is where one means to have it, and not a few pixels beside it.
      const parent = s.canvas.parent(id)
      const at = { x, y, w, h }
      const long = axis === 'x' ? 'w' : 'h'
      if (to === 'middle') at[axis] = origin(s, parent)[axis] + (roomOf(s, parent)[long] - at[long]) / 2
      return styleOps(id, placeStyle(s, id, at, { ...holdsOf(styleOf(el)), [axis]: to }))
    }),
  )
}

export const add = (s: Studio, node: Omit<DesignNode, 'id'>, before = ''): string => {
  const id = s.fresh()
  track('draw', { kind: node.kind })
  s.change([{ op: 'add', node: { ...node, id }, before }], `new ${id}`)
  return id
}

export const remove = (s: Studio) => {
  const ids = s.picked.now
  const [first] = ids
  if (!first) return
  const parent = s.canvas.parent(first)
  s.change(ids.map((id) => (id.includes('/') ? setOp(id, 'hidden', 'true') : { op: 'remove', id })))
  s.pick(parent && !first.includes('/') && s.canvas.chain(parent).length > 1 ? [parent] : [])
}

const next = (s: Studio, id: string): string => {
  const after = s.canvas.el(id)?.nextElementSibling
  return after instanceof HTMLElement ? (after.dataset.id ?? '') : ''
}

export const duplicate = (s: Studio) => {
  track('duplicate')
  const made: string[] = []
  for (const id of inOrder(s, roots(s))) {
    const el = s.canvas.el(id)
    const box = s.canvas.box(id)
    const parent = s.canvas.parent(id) || pageOf(s)
    if (!el || !box || !s.may) continue
    const [copy] = s.engine('paste', { nodes: s.engine('copy', { ids: [id] }), parent, before: next(s, id) })
    if (!copy) continue
    made.push(copy)
    s.changed()
    if (isLoose(el)) {
      const top = parent === pageOf(s)
      const at = { ...box, x: box.x + (top ? box.w + 80 : 12), y: box.y + (top ? 0 : 12) }
      s.change(styleOps(copy, placeStyle(s, id, at)))
    }
  }
  s.drawNow()
  if (made.length > 0) s.pick(made)
}

// ── The clipboard ──

const HEAD = 'blooddesign:'
export const copied = (s: Studio): string => HEAD + JSON.stringify(s.engine('copy', { ids: inOrder(s, roots(s)) }))

/** Where new things go: into the picked frame, or next to what is picked, or on the page. */
const landing = (s: Studio): { parent: string; before: string } => {
  const [id] = roots(s)
  if (!id) return { parent: pageOf(s), before: '' }
  const el = s.canvas.el(id)
  if (el?.dataset.kind === 'frame' && !isWindow(el)) return { parent: id, before: '' }
  return { parent: s.canvas.parent(id) || pageOf(s), before: next(s, id) }
}

/** Puts new nodes into the middle of what is seen, or leaves them to the layout of their frame. */
const settle = (s: Studio, ids: string[], parent: string, group = '') => {
  s.changed()
  s.drawNow()
  const holder = s.canvas.el(parent)
  if (!(holder && flows(holder))) {
    s.change(
      ids.filter((id) => !isLooseId(s, id)).map((id) => ({ op: 'set', id, key: 'style.position', value: 'absolute' })),
      group,
    )
    s.drawNow()
  }
  const [corner, ...rest] = s.canvas.boxesOf(ids)
  // Screens that were drawn together say nothing about their places, so they stand side by side.
  if (corner && rest.length > 0 && parent === pageOf(s) && rest.every((b) => b.x === corner.x && b.y === corner.y)) {
    let x = corner.x
    s.change(
      ids.flatMap((id) => {
        const box = s.canvas.box(id)
        if (!box) return []
        const ops = placeOps(s, id, { x, y: box.y })
        x += box.w + 80
        return ops
      }),
      group,
    )
    s.drawNow()
  }
  const boxes = s.canvas.boxesOf(ids)
  if (boxes.length > 0 && !(holder && flows(holder))) {
    const all = around(boxes)
    const home = s.canvas.box(parent)
    const { width, height } = s.canvas.size
    const { x, y, z } = s.canvas.view
    const middle = home
      ? { x: home.x + home.w / 2, y: home.y + home.h / 2 }
      : { x: (width / 2 - x) / z, y: (height / 2 - y) / z }
    let dx = Math.round(middle.x - all.x - all.w / 2)
    let dy = Math.round(middle.y - all.y - all.h / 2)
    const tops = s.canvas.tops().map((el) => el.dataset.id ?? '')
    const others = home ? [] : s.canvas.boxesOf(tops.filter((id) => !ids.includes(id)))
    const hides = (o: Box) =>
      o.x < right(all) + dx && right(o) > all.x + dx && o.y < bottom(all) + dy && bottom(o) > all.y + dy
    // A whole screen goes next to the others and not on top of them.
    if (all.w >= 200 && others.some(hides)) {
      const taken = around(others)
      dx = Math.round(right(taken) + 80 - all.x)
      dy = Math.round(taken.y - all.y)
    }
    s.change(
      ids.flatMap((id, i): Op[] => {
        const box = boxes[i]
        if (!box) return []
        return placeOps(s, id, { x: box.x + dx, y: box.y + dy })
      }),
      group,
    )
  } else if (holder) {
    s.change(ids.flatMap((id) => looseOps(id)))
  }
  s.drawNow()
  s.pick(ids)
  const now = s.canvas.boxesOf(ids)
  if (now.length > 0) {
    const all = around(now)
    const { width, height } = s.canvas.size
    if (all.w * s.canvas.view.z > width || all.h * s.canvas.view.z > height) s.canvas.fit(all)
    else s.canvas.reveal(all)
  }
  s.draw()
}

const looseOps = (id: string): Op[] =>
  ['position', 'left', 'top', 'right', 'bottom', 'translate'].map(
    (k): Op => ({ op: 'set', id, key: `style.${k}`, value: '' }),
  )

export const paste = (s: Studio, text: string, html = '') => {
  if (!s.may) return
  if (html.includes('(figma)')) {
    pasteFigma(s, html)
    return
  }
  if (text.trim() === '') return
  track('paste')
  if (text.startsWith(HEAD)) {
    const nodes: DesignNode[] = JSON.parse(text.slice(HEAD.length))
    const [first] = nodes
    const [picked] = roots(s)
    // A copy of what is picked goes next to it, and not into it.
    const beside = first && picked === first.id
    const { parent, before } = beside
      ? { parent: s.canvas.parent(picked) || pageOf(s), before: next(s, picked) }
      : landing(s)
    settle(s, s.engine('paste', { nodes, parent, before }), parent)
    return
  }
  const { parent, before } = landing(s)
  if (/<script[\s>]/i.test(text)) {
    settle(s, [addLive(s, text, parent, before)], parent)
    return
  }
  if (/^\s*<[a-z!]/i.test(text)) {
    draw(s, text, parent, before)
    return
  }
  const words = document.createElement('i')
  words.textContent = text.trim()
  const node = { kind: 'text' as const, parent, text: words.innerHTML.replaceAll('\n', '<br>'), style: {} }
  settle(s, [add(s, node, before)], parent)
}

/** Pastes layers that somebody copied in Figma. */
const pasteFigma = async (s: Studio, html: string) => {
  track('paste from figma')
  const slow = setTimeout(() => tell('Reading what you copied in Figma…'), 500)
  try {
    const held = await readCopied(s, html)
    const put = () => {
      const { parent, before } = landing(s)
      const holder = s.canvas.el(parent)
      const { ids, notes, group } = placeLayers(s, held, {
        parent,
        before,
        flows: holder instanceof Element && flows(holder),
      })
      settle(s, ids, parent, group)
      if (notes[0]) tell(notes[0])
    }
    const answered = (google: boolean) => {
      answerFonts(s, held, google)
      try {
        put()
      } catch (error) {
        tellWhy(error)
      }
    }
    if (held.fonts.length > 0) s.strange.set({ fonts: held.fonts, go: answered })
    else put()
  } catch (error) {
    tellWhy(error)
  } finally {
    clearTimeout(slow)
  }
}

const addLive = (s: Studio, code: string, parent: string, before = '') =>
  add(
    s,
    { kind: 'live', parent, text: code, style: { width: '390px', height: '600px', 'background-color': '#ffffff' } },
    before,
  )

const start = () => `<style>
  body { display: grid; place-content: center; height: 100vh; gap: 12px; text-align: center }
  button { padding: 10px 20px; border: 0; border-radius: 8px; background: ${accent()}; color: #fff; font: inherit }
</style>
<p>Pressed <b id="count">0</b> times</p>
<button>Press</button>
<script>
  let times = 0
  document.querySelector('button').onclick = () => {
    document.getElementById('count').textContent = ++times
  }
</script>`

/** A small mock that works, to begin with. */
export const startLive = (s: Studio) => {
  track('live frame')
  const { parent, before } = landing(s)
  settle(s, [addLive(s, start(), parent, before)], parent)
}

/** Puts a live frame with the same look in the place of what is picked, so that code can make it work. */
export const makeLive = (s: Studio) => {
  const [id] = roots(s)
  const box = id && s.canvas.box(id)
  const seen = id && s.engine('seen', { id })
  if (!box || !seen) return
  const page = new DOMParser().parseFromString(
    s.engine('html', { ids: [id], title: '', theme: '', use: 'code' }),
    'text/html',
  )
  const look = [...page.querySelectorAll('style')].map((one) => one.textContent).join('\n')
  const code = `<style>${look}</style>\n${page.body.innerHTML.trim()}`
  const parent = s.canvas.parent(id) || pageOf(s)
  const place = ['position', 'left', 'top', 'flex-grow', 'align-self'].flatMap((k) => {
    const value = seen.look[k]
    return value ? [[k, value]] : []
  })
  const style = { ...Object.fromEntries(place), width: css(box.w), height: css(box.h) }
  const made = add(s, { kind: 'live', parent, name: seen.title, text: code, style }, id)
  s.change([{ op: 'remove', id }])
  s.pick([made])
}

/** Draws the markup of a live frame as layers. Its scripts stay behind. */
export const makeLayers = (s: Studio, id: string, code: string) => {
  const { w, h } = s.canvas.box(id) ?? { w: 390, h: 600 }
  const page = new DOMParser().parseFromString(code, 'text/html')
  const look = [...page.querySelectorAll('style')]
    .map((one) => one.textContent)
    .join('\n')
    .replace(/\bbody\b(?=[^{}]*\{)/g, '.live-body')
    .replaceAll('100vh', '100%')
    .replaceAll('100vw', '100%')
  for (const one of page.querySelectorAll('style, script')) one.remove()
  const size = `position:relative;width:${css(w)};height:${css(h)};overflow:hidden;background-color:#ffffff`
  const html = `<style>.live-body{${size}}${look}</style><div class="live-body" style="width:${css(w)};height:${css(h)}">${page.body.innerHTML}</div>`
  const parent = s.canvas.parent(id) || pageOf(s)
  const { ids, left_out } = s.engine('import', { html, parent, before: '', instead: id })
  s.changed()
  s.drawNow()
  s.pick(ids)
  tellLeftOut(left_out)
}

const tellLeftOut = (things: string[]) => {
  if (things.length === 0) return
  const more = things.length > 3 ? ` and ${things.length - 3} more` : ''
  tell(`Left out: ${things.slice(0, 3).join('; ')}${more}.`)
}

export const draw = (s: Studio, html: string, parent = pageOf(s), before = '') => {
  const { ids, left_out } = s.engine('import', { html, parent, before, instead: '' })
  if (ids.length > 0) settle(s, ids, parent)
  else tell('There was nothing to draw in that.')
  tellLeftOut(left_out)
}

export const place = (s: Studio, component: string) => {
  track('place component')
  const parent = landing(s).parent
  const inside = parent === component || s.canvas.chain(parent).includes(component)
  const to = inside ? pageOf(s) : parent
  settle(s, [add(s, { kind: 'instance', parent: to, of: component, style: {} })], to)
}

const measured = async (file: File): Promise<{ w: number; h: number }> => {
  const bitmap = await createImageBitmap(file)
  const size = { w: bitmap.width, h: bitmap.height }
  bitmap.close()
  return size
}

/** Asks what of a Figma file or of web pages to take. */
export const importFile = async (s: Studio, file: File) => {
  try {
    const source = await sourceOf(file)
    if (source === 'web') s.web.set(file)
    else if (!source) tell('This file has neither a web page nor a Figma design in it.')
    else if (s.stays) s.figma.set(file)
    else tell('Importing from Figma needs an account, because the pictures of the file have to be kept somewhere.')
  } catch (error) {
    tellWhy(error)
  }
}

export const addPictures = async (s: Studio, all: File[]) => {
  if (!s.may) return
  const letters = all.filter(isFont)
  if (letters.length > 0) s.bring.set({ files: letters })
  const design = all.find(isDesign)
  if (design) importFile(s, design)
  const files = all.filter((file) => !isFont(file) && !isDesign(file))
  if (files.length === 0) return
  track('add pictures', { files: files.length })
  for (const file of files) {
    if (file.type === 'image/svg+xml') {
      draw(s, await file.text())
      continue
    }
    if (!file.type.startsWith('image/')) {
      tell('Only pictures can go on the canvas.')
      continue
    }
    try {
      const { w, h } = await measured(file)
      const src = s.stays ? await keepPicture(s.opened.card.workspace, file) : await inside(file)
      const k = Math.min(1, 1200 / Math.max(w, h))
      const { parent, before } = landing(s)
      const style: Style = { width: css(w * k), height: css(h * k), 'object-fit': 'cover' }
      settle(s, [add(s, { kind: 'image', parent, src, name: file.name.replace(/\.\w+$/, ''), style }, before)], parent)
    } catch (error) {
      tellWhy(error)
    }
  }
}

// ── Frames ──

/** The style that lays out children as they lie now: in a row or a column, with the gap and the edges that they have. */
const layoutOf = (all: Box[], home?: Box): { style: Style; column: boolean } => {
  const byY = [...all].sort((a, b) => a.y - b.y)
  const column = all.length < 2 || byY.every((b, i) => i === 0 || b.y >= bottom(byY[i - 1] ?? b) - 1)
  const list = column ? byY : [...all].sort((a, b) => a.x - b.x)
  const gaps = list.slice(1).map((b, i) => {
    const last = list[i] ?? b
    return column ? b.y - bottom(last) : b.x - right(last)
  })
  const gap = gaps.length > 0 ? Math.max(0, Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)) : 12
  const box = around(all)
  const start = (b: Box) => (column ? b.x - box.x : b.y - box.y)
  const end = (b: Box) => (column ? right(box) - right(b) : bottom(box) - bottom(b))
  const align = all.every((b) => start(b) < 2) ? 'flex-start' : all.every((b) => end(b) < 2) ? 'flex-end' : 'center'
  const style: Style = {
    display: 'flex',
    'flex-direction': column ? 'column' : 'row',
    'align-items': align,
    gap: css(gap),
  }
  if (home) {
    style['padding-top'] = css(Math.max(0, Math.round(box.y - home.y)))
    style['padding-left'] = css(Math.max(0, Math.round(box.x - home.x)))
    style['padding-right'] = css(Math.max(0, Math.round(Math.min(right(home) - right(box), box.x - home.x))))
    style['padding-bottom'] = css(Math.max(0, Math.round(Math.min(bottom(home) - bottom(box), box.y - home.y))))
  }
  return { style, column }
}

const along = (column: boolean, s: Studio) => (a: string, b: string) => {
  const one = s.canvas.box(a)
  const other = s.canvas.box(b)
  return one && other ? (column ? one.y - other.y : one.x - other.x) : 0
}

/** Puts a frame around what is picked. With `laid` the frame lays it out. */
export const group = (s: Studio, laid = false) => {
  const ids = inOrder(s, roots(s))
  const [first] = ids
  if (!first || !s.may) return
  track('group')
  const parent = s.canvas.parent(first) || pageOf(s)
  const boxes = s.canvas.boxesOf(ids)
  const box = around(boxes)
  const holder = s.canvas.el(parent)
  const inFlow = holder !== null && flows(holder) && ids.every((id) => !isLooseId(s, id))
  const id = s.fresh()
  const from = origin(s, parent)
  const place: Style = inFlow ? {} : { position: 'absolute', left: css(box.x - from.x), top: css(box.y - from.y) }
  const lay = laid || inFlow ? layoutOf(boxes) : undefined
  const style: Style = lay ? { ...place, ...lay.style } : { ...place, width: css(box.w), height: css(box.h) }
  const kids = lay ? [...ids].sort(along(lay.column, s)) : ids
  const ops: Op[] = [{ op: 'add', node: { id, kind: 'frame', parent, style }, before: next(s, ids.at(-1) ?? first) }]
  for (const kid of kids) {
    const at = s.canvas.box(kid)
    ops.push({ op: 'move', id: kid, parent: id })
    if (lay) ops.push(...looseOps(kid))
    else if (at)
      ops.push(
        { op: 'set', id: kid, key: 'style.position', value: 'absolute' },
        ...cornerOps(kid, css(at.x - box.x), css(at.y - box.y)),
      )
  }
  s.change(ops)
  s.drawNow()
  s.pick([id])
}

/** Whether two or more things are picked and all of them are shapes: boxes, ovals and drawings. */
export const canCombine = (s: Studio, ids = s.picked.now): boolean =>
  s.may &&
  ids.length > 1 &&
  ids.every((id) => {
    const el = s.canvas.el(id)
    const kind = el?.dataset.kind
    return !id.includes('/') && (kind === 'svg' || (kind === 'frame' && el?.childElementCount === 0))
  })

/** Makes one drawing of the shapes that are picked. It lies where the front one was, and looks like the one at the back. */
export const combine = (s: Studio, how: Way) => {
  if (!canCombine(s)) return
  const ids = inOrder(s, roots(s))
  const front = ids.at(-1) ?? ''
  const parent = s.canvas.parent(front) || pageOf(s)
  const holder = s.canvas.el(parent)
  const from = origin(s, parent)
  const shapes = ids.flatMap((id) => {
    const el = s.canvas.el(id)
    const box = s.canvas.box(id)
    if (!el || !box) return []
    const look = getComputedStyle(el)
    const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left']
    return {
      id,
      ...box,
      corners: corners.map((c) => look.getPropertyValue(`border-${c}-radius`)),
      rim: ['left', 'top', 'right', 'bottom'].map(
        (side) => px(look.getPropertyValue(`border-${side}-width`)) + px(look.getPropertyValue(`padding-${side}`)),
      ),
    }
  })
  const laid = holder !== null && flows(holder) && ids.every((id) => !isLooseId(s, id))
  const { id, trouble } = s.engine('combine', { how, shapes, parent, before: next(s, front), ...from, laid })
  if (trouble) {
    tell(`These shapes were not combined: ${trouble}.`)
    return
  }
  track('combine', { how })
  s.changed()
  s.drawNow()
  s.pick([id])
}

const isLooseId = (s: Studio, id: string) => {
  const el = s.canvas.el(id)
  return el !== null && isLoose(el)
}

const kidsOf = (s: Studio, id: string): string[] =>
  s.canvas.el(id)?.dataset.kind === 'frame'
    ? [...(s.canvas.el(id)?.children ?? [])].flatMap((el) =>
        el instanceof HTMLElement && el.dataset.id ? [el.dataset.id] : [],
      )
    : []

export { kidsOf }

export const ungroup = (s: Studio) => {
  const out: string[] = []
  const ops: Op[] = []
  for (const id of roots(s)) {
    const kids = kidsOf(s, id)
    if (kids.length === 0) continue
    const parent = s.canvas.parent(id) || pageOf(s)
    const holder = s.canvas.el(parent)
    const from = origin(s, s.canvas.parent(id))
    for (const kid of kids) {
      const box = s.canvas.box(kid)
      ops.push({ op: 'move', id: kid, parent, before: id })
      // A share of the frame that is gone would now be one of another frame.
      if (box && isWindow(s.canvas.el(id))) ops.push(...styleOps(kid, { width: css(box.w), height: css(box.h) }))
      if (holder && flows(holder) && !isLooseId(s, id)) ops.push(...looseOps(kid))
      else if (box)
        ops.push(
          { op: 'set', id: kid, key: 'style.position', value: 'absolute' },
          ...cornerOps(kid, css(box.x - from.x), css(box.y - from.y)),
          { op: 'set', id: kid, key: 'style.width', value: css(box.w) },
        )
      out.push(kid)
    }
    ops.push({ op: 'remove', id })
  }
  s.change(ops)
  s.drawNow()
  if (out.length > 0) s.pick(out)
}

/** Lets a frame lay out what is in it, or puts such a frame around what is picked. */
export const layOut = (s: Studio) => {
  const [id] = roots(s)
  const el = id ? s.canvas.el(id) : null
  if (!id || !el) return
  track('lay out')
  if (roots(s).length > 1 || el.dataset.kind !== 'frame') {
    group(s, true)
    return
  }
  if (flows(el)) return
  const kids = kidsOf(s, id)
  const boxes = s.canvas.boxesOf(kids)
  const { style, column } =
    boxes.length > 0
      ? layoutOf(boxes, s.canvas.box(id))
      : { style: { display: 'flex', 'flex-direction': 'column', gap: '12px' }, column: true }
  s.change([
    ...Object.entries(style).map(([k, value]): Op => ({ op: 'set', id, key: `style.${k}`, value })),
    ...[...kids].sort(along(column, s)).flatMap((kid): Op[] => [{ op: 'move', id: kid, parent: id }, ...looseOps(kid)]),
  ])
}

/** Stops a frame from laying out what is in it: everything stays where it is. */
export const freeze = (s: Studio, id: string) => {
  const from = origin(s, id)
  const box = s.canvas.box(id)
  const ops: Op[] = kidsOf(s, id).flatMap((kid): Op[] => {
    const at = s.canvas.box(kid)
    if (!at) return []
    return [
      { op: 'set', id: kid, key: 'style.position', value: 'absolute' },
      ...cornerOps(kid, css(at.x - from.x), css(at.y - from.y)),
      { op: 'set', id: kid, key: 'style.width', value: css(at.w) },
      { op: 'set', id: kid, key: 'style.height', value: css(at.h) },
      { op: 'set', id: kid, key: 'style.flex-grow', value: '' },
    ]
  })
  for (const k of ['display', 'flex-direction', 'align-items', 'justify-content', 'flex-wrap', 'gap', 'padding'])
    ops.push({ op: 'set', id, key: `style.${k}`, value: '' })
  if (box)
    ops.push(
      { op: 'set', id, key: 'style.width', value: css(box.w) },
      { op: 'set', id, key: 'style.height', value: css(box.h) },
    )
  s.change(ops)
}

// ── Order and place ──

export const order = (s: Studio, way: 'front' | 'forward' | 'backward' | 'back') => {
  const ops = roots(s).flatMap((id): Op[] => {
    const parent = s.canvas.parent(id) || pageOf(s)
    const mates = [...(s.canvas.el(id)?.parentElement?.children ?? [])].flatMap((el) =>
      el instanceof HTMLElement && el.dataset.id ? [el.dataset.id] : [],
    )
    const at = mates.indexOf(id)
    if (way === 'front') return [{ op: 'move', id, parent }]
    if (way === 'back') return at === 0 ? [] : [{ op: 'move', id, parent, before: mates[0] ?? '' }]
    if (way === 'forward')
      return at === mates.length - 1 ? [] : [{ op: 'move', id, parent, before: mates[at + 2] ?? '' }]
    return at === 0 ? [] : [{ op: 'move', id, parent, before: mates[at - 1] ?? '' }]
  })
  s.change(ops)
}

/** Moves by keyboard. In a layout the arrows change the order. */
export const nudge = (s: Studio, dx: number, dy: number) => {
  const ids = roots(s)
  const ops: Op[] = []
  for (const id of ids) {
    const el = s.canvas.el(id)
    const box = s.canvas.box(id)
    if (!el || !box) continue
    if (isLoose(el)) ops.push(...placeOps(s, id, { x: box.x + dx, y: box.y + dy }))
    else {
      order(s, dx > 0 || dy > 0 ? 'forward' : 'backward')
      return
    }
  }
  s.change(ops, 'nudge')
  s.drawNow()
}

export type Edge = 'left' | 'middle' | 'right' | 'top' | 'center' | 'bottom'
/** Aligns one node in its frame, or several with each other. */
export const align = (s: Studio, edge: Edge) => {
  track('align', { edge })
  const ids = roots(s).filter((id) => isLooseId(s, id))
  const boxes = s.canvas.boxesOf(ids)
  const [only] = ids
  if (!only) return
  const parent = s.canvas.box(s.canvas.parent(only))
  const to = ids.length > 1 ? around(boxes) : parent
  if (!to) return
  s.change(
    ids.flatMap((id, i) => {
      const b = boxes[i]
      if (!b) return []
      const x = { left: to.x, middle: to.x + (to.w - b.w) / 2, right: right(to) - b.w }
      const y = { top: to.y, center: to.y + (to.h - b.h) / 2, bottom: bottom(to) - b.h }
      const at = { x: b.x, y: b.y }
      if (edge === 'left' || edge === 'middle' || edge === 'right') at.x = x[edge]
      else at.y = y[edge]
      return placeOps(s, id, at)
    }),
  )
}

export const spread = (s: Studio, upright: boolean) => {
  const start = (b: Box) => (upright ? b.y : b.x)
  const size = (b: Box) => (upright ? b.h : b.w)
  const list = roots(s)
    .filter((id) => isLooseId(s, id))
    .flatMap((id) => {
      const box = s.canvas.box(id)
      return box ? [{ id, box }] : []
    })
    .sort((a, b) => start(a.box) - start(b.box))
  if (list.length < 3) return
  const all = around(list.map((l) => l.box))
  const gap = (size(all) - list.reduce((sum, l) => sum + size(l.box), 0)) / (list.length - 1)
  let at = start(all)
  s.change(
    list.flatMap(({ id, box }) => {
      const to = upright ? { x: box.x, y: at } : { x: at, y: box.y }
      at += size(box) + gap
      return placeOps(s, id, to)
    }),
  )
}

// ── Components ──

export const makeComponent = (s: Studio) => {
  const [id] = roots(s)
  const el = id ? s.canvas.el(id) : null
  if (!id || !el) return
  track('make component')
  if (roots(s).length > 1 || el.dataset.kind !== 'frame') group(s, true)
  s.set('component', 'true')
  tell('It is a component now. Take copies of it from the Library.')
}

/** Another component of the same family next to this one, to change. */
export const addVariant = (s: Studio) => {
  const [id] = roots(s)
  const node = id ? s.engine('seen', { id }) : null
  if (!id || !node) return
  track('add variant')
  const family = node.node.family || node.title
  const count = s.about.now.components.filter((c) => c.family === family && c.origin === '').length || 1
  if (!node.node.family) s.change([setOp(id, 'family', family), setOp(id, 'variant', 'variant=1')])
  duplicate(s)
  const [made] = s.picked.now
  if (!made || made === id) return
  const rest = (node.node.variant ?? '')
    .split(',')
    .slice(1)
    .map((part) => `,${part}`)
  const name = (node.node.variant || 'variant=1').split('=')[0]?.trim()
  s.change([setOp(made, 'family', family), setOp(made, 'variant', `${name}=${count + 1}${rest.join('')}`)])
}

export const detach = (s: Studio) => {
  track('detach component')
  const ids = roots(s).flatMap((id) => (s.may ? s.engine('detach', { id }) : []))
  if (ids.length === 0) return
  s.changed()
  s.drawNow()
  s.pick(ids)
}

export const flip = (s: Studio, key: 'hidden' | 'locked', ids = s.picked.now) => {
  const [first = ''] = ids
  const layer = s.layers.now.find((l) => l.id === first)
  const on = key === 'hidden' ? layer?.hidden : layer?.locked
  s.set(key, on ? '' : 'true', '', ids)
}

export const copyCode = (s: Studio, kind: 'html' | 'react' | 'css') => {
  const [id] = roots(s)
  if (!id) return
  track('copy code', { kind })
  if (kind === 'react') {
    const { name, jsx, css: sheet } = s.engine('react', { id })
    copyText(reachable(`// ${name}.tsx\n${jsx}\n/* ${name}.css */\n${sheet}`), 'The component is on the clipboard.')
  } else if (kind === 'html') {
    copyText(
      reachable(s.engine('html', { ids: [id], title: s.opened.card.name, theme: '', use: 'code' })),
      'The page is on the clipboard.',
    )
  } else {
    const look = s.engine('seen', { id })?.look ?? {}
    copyText(
      Object.entries(look)
        .map(([k, v]) => `${k}: ${v};`)
        .join('\n'),
      'The styles are on the clipboard.',
    )
  }
}

export const showAll = (s: Studio) => {
  s.follow('')
  const all = s.canvas.boxesSeen()
  if (all.length > 0) s.canvas.fit(around(all))
  s.draw()
}
export const showPicked = (s: Studio, most = 2) => {
  s.follow('')
  const all = s.canvas.boxesOf(s.picked.now)
  if (all.length > 0) s.canvas.fit(around(all), most)
  s.draw()
}
export const zoomTo = (s: Studio, z: number, at?: { clientX: number; clientY: number }) => {
  s.follow('')
  s.canvas.zoomAt(z, at)
  s.draw()
}
/** Even steps, so that zooming in and out passes 100% and ends where it began. */
export const zoomBy = (s: Studio, steps: number) =>
  zoomTo(s, 1.25 ** (Math.round(Math.log(s.canvas.view.z) / Math.log(1.25)) + steps))
export const sizeOf = (s: Studio, id: string) => {
  const box = s.canvas.box(id)
  return { w: box?.w ?? 0, h: box?.h ?? 0, x: px(s.canvas.el(id)?.style.left), y: px(s.canvas.el(id)?.style.top) }
}

/** Takes nodes to another place in the list of layers. They stay where they are on the screen, if the new frame lets them. */
export const takeTo = (s: Studio, ids: string[], parent: string, before: string) => {
  const holder = s.canvas.el(parent)
  const laid = holder !== null && flows(holder)
  const from = origin(s, parent)
  const ops = inOrder(s, ids).flatMap((id): Op[] => {
    const was = s.canvas.parent(id) || pageOf(s)
    const box = s.canvas.box(id)
    const move: Op = { op: 'move', id, parent, before }
    if (was === parent || !box) return [move]
    if (laid) return [move, ...looseOps(id)]
    return [
      move,
      { op: 'set', id, key: 'style.position', value: 'absolute' },
      ...cornerOps(id, css(box.x - from.x), css(box.y - from.y)),
      ...(isLooseId(s, id) ? [] : [{ op: 'set' as const, id, key: 'style.width', value: css(box.w) }]),
    ]
  })
  s.change(ops)
  s.drawNow()
  s.pick(ids)
}
