/** The words of a text as runs that look the same, read from what the browser made of them, and written back tidily. */

export type Key = 'href' | 'color' | 'weight' | 'slope' | 'under' | 'strike'
/** An empty value is that of the whole text. Weight and slope are the name of an element, or CSS. */
type Look = Record<Key, string> & {
  /** What people cannot set here, such as `code` or a size: the elements around, as `tag css`. */
  more: string[]
}
/** A piece of text, or a break, which counts as one letter. */
export type Run = { text: string; br: boolean; look: Look; node?: Node }

const bare: Look = { href: '', color: '', weight: '', slope: '', under: '', strike: '', more: [] }
const others = ['code', 'mark', 'small', 'sub', 'sup']
export const sizeOf = (run: Run) => (run.br ? 1 : run.text.length)

const lookOf = (el: HTMLElement, around: Look): Look => {
  const look = { ...around }
  const tag = el.localName
  // A copy, to take out of it what has a place of its own.
  const rest = document.createElement('i').style
  rest.cssText = el.getAttribute('style') ?? ''
  const take = (name: string) => {
    const value = rest.getPropertyValue(name)
    rest.removeProperty(name)
    return value
  }
  if (tag === 'a') look.href = el.getAttribute('href') || look.href
  if (tag === 'b' || tag === 'strong') look.weight = tag
  if (tag === 'i' || tag === 'em') look.slope = tag
  if (tag === 'u') look.under = tag
  if (tag === 's' || tag === 'del') look.strike = tag
  // It has a colour for its letters.
  if (tag === 'mark') look.color = ''
  look.color = take('color') || look.color
  look.weight = take('font-weight') || look.weight
  look.slope = take('font-style') || look.slope
  const lines = take('text-decoration')
  if (/^(underline|line-through|none| )*$/.test(lines)) {
    if (lines.includes('underline')) look.under ||= 'u'
    if (lines.includes('line-through')) look.strike ||= 's'
  } else rest.setProperty('text-decoration', lines)
  const known = others.includes(tag)
  if (known || rest.length > 0) {
    const more = `${known ? tag : 'span'} ${rest.cssText}`.trim()
    if (more !== look.more.at(-1) || rest.length > 0) look.more = [...look.more, more]
  }
  return look
}

export const read = (el: HTMLElement): Run[] => {
  const out: Run[] = []
  const walk = (at: Node, look: Look) => {
    for (const node of at.childNodes) {
      if (node instanceof Text) {
        if (node.data) out.push({ text: node.data, br: false, look, node })
      } else if (node instanceof HTMLBRElement) out.push({ text: '', br: true, look, node })
      else if (node instanceof HTMLElement) {
        // A browser may put a new line into a block of its own.
        if (/^(div|p)$/.test(node.localName) && out.length > 0 && !out.at(-1)?.br)
          out.push({ text: '', br: true, look })
        walk(node, lookOf(node, look))
      }
    }
  }
  walk(el, bare)
  return out
}

/** The runs between two places, and those around them. Runs that reach over a place are cut there. */
export const cut = (runs: Run[], from: number, to: number) => {
  const parts: { before: Run[]; inside: Run[]; after: Run[] } = { before: [], inside: [], after: [] }
  let at = 0
  for (const run of runs) {
    const end = at + sizeOf(run)
    const put = (list: Run[], a: number, b: number) => {
      if (b <= a) return
      list.push(run.br ? run : { ...run, text: run.text.slice(a - at, b - at) })
    }
    put(parts.before, at, Math.min(end, from))
    put(parts.inside, Math.max(at, from), Math.min(end, to))
    put(parts.after, Math.max(at, to), end)
    at = end
  }
  return parts
}

// ── Writing ──

const CSS_OF = 'css '
/** The elements that a look needs, each as text. The first ones have to be outside. */
const layersOf = (look: Look): string[] => {
  const css = (name: string, value: string) => `${CSS_OF}${name}: ${value};`
  const out: string[] = []
  if (look.href) out.push(`a ${look.href}`)
  out.push(...look.more.map((one) => `more ${one}`))
  if (look.color) out.push(css('color', look.color))
  if (look.weight) out.push(/^(b|strong)$/.test(look.weight) ? look.weight : css('font-weight', look.weight))
  if (look.slope) out.push(/^(i|em)$/.test(look.slope) ? look.slope : css('font-style', look.slope))
  if (look.under) out.push(look.under)
  if (look.strike) out.push(look.strike)
  return out
}

/** Those of the elements that may be the outermost. A line takes the colour of where it is, so it goes into the colour. */
const outer = (left: string[]): string[] => {
  const [first = ''] = left
  if (/^(a|more) /.test(first)) return [first]
  return left.some((one) => one.startsWith(`${CSS_OF}color:`)) ? left.filter((one) => !/^(u|s|del)$/.test(one)) : left
}

type Left = { run: Run; left: string[] }

const build = (all: Left[], into: ParentNode) => {
  for (let i = 0; i < all.length; ) {
    const [now] = all.slice(i, i + 1)
    if (!now) return
    if (now.left.length === 0) {
      into.append(now.run.br ? document.createElement('br') : now.run.text)
      i += 1
      continue
    }
    // The one that reaches the furthest goes around the others.
    const reach = outer(now.left).map((layer) => {
      let end = i
      while (end < all.length && outer(all[end]?.left ?? []).includes(layer)) end += 1
      return { layer, end }
    })
    const end = Math.max(...reach.map((r) => r.end))
    const layer = reach.find((r) => r.end === end)?.layer ?? ''
    const gone = layer.startsWith(CSS_OF)
      ? reach.filter((r) => r.end === end && r.layer.startsWith(CSS_OF)).map((r) => r.layer)
      : [layer]
    const [kind = '', ...words] = layer.split(' ')
    let el: HTMLElement
    if (kind === 'css') {
      el = document.createElement('span')
      el.setAttribute('style', gone.map((one) => one.slice(CSS_OF.length)).join(' '))
    } else if (kind === 'more') {
      el = document.createElement(words[0] ?? 'span')
      if (words.length > 1) el.setAttribute('style', words.slice(1).join(' '))
    } else {
      el = document.createElement(kind)
      if (kind === 'a') el.setAttribute('href', words.join(' '))
    }
    const without = (left: string[]) => {
      const rest = [...left]
      for (const one of gone) rest.splice(rest.indexOf(one), 1)
      return rest
    }
    build(
      all.slice(i, end).map(({ run, left }) => ({ run, left: without(left) })),
      el,
    )
    into.append(el)
    i = end
  }
}

/** Puts the runs into `el`, with as few elements as they need. */
export const put = (el: HTMLElement, runs: Run[]) => {
  const fresh = document.createDocumentFragment()
  build(
    runs.map((run) => ({ run, left: layersOf(run.look) })),
    fresh,
  )
  fresh.normalize()
  el.replaceChildren(fresh)
}

// ── Places ──

/** How many letters are before a place that the browser names. */
export const placeOf = (runs: Run[], node: Node, offset: number): number => {
  const next = node instanceof Text ? undefined : node.childNodes[offset]
  let at = 0
  for (const run of runs) {
    if (run.node === node) return at + offset
    if (run.node) {
      const where = (next ?? node).compareDocumentPosition(run.node)
      // Without a next one the place is the end of `node`.
      const after = next
        ? next === run.node || where & Node.DOCUMENT_POSITION_FOLLOWING
        : where === Node.DOCUMENT_POSITION_FOLLOWING
      if (after) return at
    }
    at += sizeOf(run)
  }
  return at
}

/** The range of the browser from one place to another. It begins in the run that follows and ends in the one before. */
export const rangeOf = (el: HTMLElement, runs: Run[], from: number, to: number): Range => {
  const range = document.createRange()
  range.selectNodeContents(el)
  const spot = (place: number, start: boolean) => {
    let at = 0
    for (const run of runs) {
      const end = at + sizeOf(run)
      if (run.node && (start ? place < end : place <= end)) {
        if (!run.br) return () => range[start ? 'setStart' : 'setEnd'](run.node ?? el, Math.max(0, place - at))
        const before = place <= at
        return () =>
          range[start ? (before ? 'setStartBefore' : 'setStartAfter') : before ? 'setEndBefore' : 'setEndAfter'](
            run.node ?? el,
          )
      }
      at = end
    }
    return undefined
  }
  const end = spot(to, false)
  end?.()
  if (from === to) range.collapse(false)
  else spot(from, true)?.()
  return range
}

// ── What the whole text looks like ──

/** What a text gives all of its words. */
export type Base = { weight: number; italic: boolean; lines: string }

export const baseOf = (el: HTMLElement): Base => {
  const css = getComputedStyle(el)
  return {
    weight: Number.parseFloat(css.fontWeight) || 400,
    italic: css.fontStyle !== 'normal',
    lines: css.textDecorationLine,
  }
}

/** What a browser makes of `b`. */
const bolder = (base: number) => (base < 350 ? 400 : base < 550 ? 700 : 900)

/** A value of a run as the panel of the whole text names it. */
export const shown = (look: Look, key: Key, base: Base): string => {
  const value = look[key]
  if (key === 'weight') {
    if (value === '' || value === 'normal') return String(value ? 400 : base.weight)
    if (value === 'b' || value === 'strong') return String(bolder(base.weight))
    return value === 'bold' ? '700' : value
  }
  if (key === 'slope') return (value === '' ? base.italic : value !== 'normal') ? 'italic' : ''
  if (key === 'under') return value || base.lines.includes('underline') ? 'underline' : ''
  if (key === 'strike') return value || base.lines.includes('line-through') ? 'line-through' : ''
  return value
}

/** The same run with another value, as `shown` names it. */
export const turned = (run: Run, key: Key, value: string, base: Base): Run => {
  if (shown(run.look, key, base) === value) return run
  const plain = shown(bare, key, base) === value
  let to = plain ? '' : value
  if (!plain && key === 'weight' && value === String(bolder(base.weight))) to = 'b'
  if (!plain && key === 'slope') to = value ? 'i' : 'normal'
  if (key === 'under' && value) to = 'u'
  if (key === 'strike' && value) to = 's'
  return { ...run, look: { ...run.look, [key]: to } }
}

/** What all words have in common belongs to the text itself: there the panels show it, and each export knows it. */
export const lifted = (runs: Run[], base: Base): { runs: Run[]; style: [string, string][] } => {
  const words = runs.filter((run) => !run.br)
  const style: [string, string][] = []
  const lift = (key: Key, name: string) => {
    const [first] = words
    if (!first?.look[key]) return
    const value = shown(first.look, key, base)
    if (words.some((run) => !run.look[key] || shown(run.look, key, base) !== value)) return
    style.push([name, value || 'normal'])
    runs = runs.map((run) => ({ ...run, look: { ...run.look, [key]: '' } }))
  }
  if (!words.some((run) => run.look.more.some((one) => one.startsWith('mark')))) lift('color', 'color')
  lift('weight', 'font-weight')
  lift('slope', 'font-style')
  // The panel has one line or the other. That of a link stays with it.
  const has = (key: Key) => words.some((run) => run.look[key])
  if (base.lines === 'none' && !has('href') && has('under') !== has('strike')) {
    lift('under', 'text-decoration')
    lift('strike', 'text-decoration')
  }
  return { runs, style }
}
