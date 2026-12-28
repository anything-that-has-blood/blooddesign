import { track } from '../insights'
import { download, tell } from '../ui'
import { rgbaOf } from './color'
import { px, round } from './engine'
import type { Studio } from './studio'

/** What a drawing takes from the design around it, and what each is when nobody says anything. */
const lines = { fill: 'rgb(0, 0, 0)', stroke: 'none', 'stroke-width': '1px' }
const letters = ['font-family', 'font-size', 'font-weight', 'letter-spacing']

/** Writes what a browser made of a value of the design, in a way that other programs read, too. */
const settle = (from: Element, to: Element, name: string) => {
  const look = getComputedStyle(from)
  const value = look.getPropertyValue(name)
  // A value of the design can lead to a picture on the web. A file asks for nothing.
  if (value === '' || /url\(/i.test(value)) to.removeAttribute(name)
  else if (CSS.supports('color', value)) {
    const [r, g, b, a] = rgbaOf(value)
    to.setAttribute(name, `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`)
    const share = `${name.replace(/-color$/, '')}-opacity`
    if (a < 1) to.setAttribute(share, String(round(a * Number.parseFloat(look.getPropertyValue(share) || '1'), 1000)))
  } else to.setAttribute(name, /^[\d.]+px$/.test(value) ? String(px(value)) : value)
}

/** The drawing on the canvas as a file of its own. */
export const svgOf = (s: Studio, id: string): string | undefined => {
  const from = s.canvas.el(id)?.querySelector('svg')
  return from ? standing(from) : undefined
}

/** A drawing that needs nothing around it: the shapes that `clean_svg` let in, with the colours that they show. */
export const standing = (from: SVGSVGElement): string => {
  const copy = document.importNode(from, true)
  const was = [from, ...from.querySelectorAll('*')]
  const now = [copy, ...copy.querySelectorAll('*')]
  was.forEach((one, i) => {
    const to = now[i]
    for (const { name, value } of [...one.attributes])
      if (to && /var\(|currentcolor/i.test(value)) settle(one, to, name)
  })
  const look = getComputedStyle(from)
  for (const [name, usual] of Object.entries(lines))
    if (!copy.hasAttribute(name) && look.getPropertyValue(name) !== usual) settle(from, copy, name)
  if (copy.querySelector('text'))
    for (const name of letters)
      if (!copy.hasAttribute(name) && look.getPropertyValue(name) !== 'normal') settle(from, copy, name)
  for (const side of ['width', 'height']) copy.setAttribute(side, String(round(px(look.getPropertyValue(side)), 100)))
  return `${new XMLSerializer().serializeToString(copy)}\n`
}

/** Whether a drawing has something around it that belongs to its frame, and so is not in its file. */
const isDressed = (el: HTMLElement) => {
  const look = getComputedStyle(el)
  return (
    rgbaOf(look.backgroundColor)[3] > 0 ||
    look.backgroundImage !== 'none' ||
    px(look.borderTopWidth) > 0 ||
    look.boxShadow !== 'none' ||
    look.filter !== 'none' ||
    look.opacity !== '1' ||
    look.rotate !== 'none'
  )
}

export const isDrawing = (s: Studio, id: string) => s.canvas.el(id)?.dataset.kind === 'svg'

export const saveSvg = (s: Studio, id: string) => {
  const el = s.canvas.el(id)
  const svg = svgOf(s, id)
  if (!el || !svg) return
  const title = s.engine('seen', { id })?.title || 'Drawing'
  download(`${title}.svg`, svg, 'image/svg+xml')
  track('export', { format: 'svg', frames: 1 })
  tell(isDressed(el) ? 'Saved. The file has the drawing, without its fill, border and effects.' : 'Saved.')
}
