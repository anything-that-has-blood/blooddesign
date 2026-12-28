/** Writes slides as the parts of a PowerPoint file. All places are in pixels. No page is needed here. */
import type { Entry } from '../zip'

export type Ink = { hex: string; alpha: number }
export type Paint =
  | { kind: 'solid'; ink: Ink }
  | { kind: 'linear'; angle: number; stops: { at: number; ink: Ink }[] }
  | { kind: 'radial'; stops: { at: number; ink: Ink }[] }
export type Box = { x: number; y: number; w: number; h: number; turn: number }
/** The rounding of the corners, from the top left and clockwise. */
export type Corners = [number, number, number, number]
export type Form = { corners: Corners; oval: boolean }
export type Shadow = { ink: Ink; x: number; y: number; blur: number }
export type Edge = { ink: Ink; width: number; dash: 'solid' | 'dash' | 'sysDot' }
export type Run = {
  text: string
  ink: Ink
  mark?: Ink
  font: string
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  /** Above or below the line, as a part of the size. */
  rise: number
  spacing: number
  link: string
}
export type Paragraph = { align: 'l' | 'ctr' | 'r' | 'just'; size: number; line: number; runs: Run[] }
export type Shape = { name: string; box: Box } & (
  | { kind: 'box'; form: Form; fill?: Paint; edge?: Edge; shadow?: Shadow }
  | { kind: 'picture'; form: Form; alpha: number; picture: number; crop: Crop }
  | { kind: 'text'; wraps: boolean; paragraphs: Paragraph[] }
)
/** How much of a picture is cut off at each side, from 0 to 1. */
export type Crop = { l: number; t: number; r: number; b: number }
export type Slide = { name: string; w: number; h: number; back?: Paint; shapes: Shape[] }
export type Picture = { kind: 'png' | 'jpeg' | 'gif'; bytes: Uint8Array<ArrayBuffer> }

const EMU = 9525
/** Hundredths of a point in a pixel. */
const POINT = 75
/** PowerPoint takes slides from 1 to 56 inches. */
const [LEAST, MOST] = [96, 5376]
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const NAMES =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const TYPE = 'application/vnd.openxmlformats-officedocument.presentationml'
const EMPTY_TREE =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'

const escaped = (text: string) =>
  text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: XML knows no way to write these.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const emu = (n: number) => Math.round(n * EMU)
const part = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100_000)

const inkXml = ({ hex, alpha }: Ink) =>
  `<a:srgbClr val="${hex}">${alpha < 0.999 ? `<a:alpha val="${part(alpha)}"/>` : ''}</a:srgbClr>`
const paintXml = (paint: Paint | undefined): string => {
  if (!paint) return '<a:noFill/>'
  if (paint.kind === 'solid') return `<a:solidFill>${inkXml(paint.ink)}</a:solidFill>`
  const stops = paint.stops.map((s) => `<a:gs pos="${part(s.at)}">${inkXml(s.ink)}</a:gs>`).join('')
  const way =
    paint.kind === 'linear'
      ? `<a:lin ang="${Math.round((((paint.angle % 360) + 360) % 360) * 60_000)}" scaled="0"/>`
      : '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>'
  return `<a:gradFill rotWithShape="1"><a:gsLst>${stops}</a:gsLst>${way}</a:gradFill>`
}

type Fit = { k: number; dx: number; dy: number }

const frameXml = ({ x, y, w, h, turn }: Box, { k, dx, dy }: Fit) => {
  const angle = Math.round((((turn % 360) + 360) % 360) * 60_000)
  return `<a:xfrm${angle ? ` rot="${angle}"` : ''}><a:off x="${emu(dx + x * k)}" y="${emu(dy + y * k)}"/><a:ext cx="${Math.max(0, emu(w * k))}" cy="${Math.max(0, emu(h * k))}"/></a:xfrm>`
}
export const PLAIN: Form = { corners: [0, 0, 0, 0], oval: false }
const formXml = ({ w, h }: Box, { corners, oval }: Form, k: number) => {
  const preset = (name: string, set = '') => `<a:prstGeom prst="${name}"><a:avLst>${set}</a:avLst></a:prstGeom>`
  if (oval) return preset('ellipse')
  const [first] = corners
  const least = Math.max(1, Math.min(w, h))
  if (corners.every((c) => Math.abs(c - first) < 0.5)) {
    if (first < 0.5) return preset('rect')
    return preset('roundRect', `<a:gd name="adj" fmla="val ${Math.round(Math.min(0.5, first / least) * 100_000)}"/>`)
  }
  const [right, low] = [emu(w * k), emu(h * k)]
  const [tl = 0, tr = 0, br = 0, bl = 0] = corners.map((c) => emu(Math.min(c, least) * k))
  const at = (x: number, y: number) => `<a:pt x="${x}" y="${y}"/>`
  const line = (x: number, y: number) => `<a:lnTo>${at(x, y)}</a:lnTo>`
  const arc = (r: number, from: number) =>
    r > 0 ? `<a:arcTo wR="${r}" hR="${r}" stAng="${from * 60_000}" swAng="5400000"/>` : ''
  const way = `<a:moveTo>${at(tl, 0)}</a:moveTo>${line(right - tr, 0)}${arc(tr, 270)}${line(right, low - br)}${arc(br, 0)}${line(bl, low)}${arc(bl, 90)}${line(0, tl)}${arc(tl, 180)}<a:close/>`
  return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${right}" h="${low}">${way}</a:path></a:pathLst></a:custGeom>`
}

/** Keeps what a slide leads to: pictures and links. */
class Leads {
  readonly all: string[] = []
  private readonly known = new Map<string, string>()

  to(type: string, target: string, outside = false) {
    const had = this.known.get(target)
    if (had) return had
    const id = `rId${this.all.length + 1}`
    this.known.set(target, id)
    this.all.push(
      `<Relationship Id="${id}" Type="${REL}/${type}" Target="${escaped(target)}"${outside ? ' TargetMode="External"' : ''}/>`,
    )
    return id
  }
}
const leadsXml = (all: string[]) =>
  `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.join('')}</Relationships>`

const runXml = (r: Run, k: number, leads: Leads) => {
  const size = Math.max(100, Math.round(r.size * k * POINT))
  const set = [
    `lang="en-US" sz="${size}" b="${r.bold ? 1 : 0}" i="${r.italic ? 1 : 0}"`,
    r.underline ? 'u="sng"' : '',
    r.strike ? 'strike="sngStrike"' : '',
    r.spacing ? `spc="${Math.round(r.spacing * k * POINT)}"` : '',
    r.rise ? `baseline="${Math.round(r.rise * 100_000)}"` : '',
  ]
  const font = escaped(r.font)
  const look = [
    `<a:solidFill>${inkXml(r.ink)}</a:solidFill>`,
    r.mark ? `<a:highlight>${inkXml(r.mark)}</a:highlight>` : '',
    `<a:latin typeface="${font}"/><a:ea typeface="${font}"/><a:cs typeface="${font}"/>`,
    r.link ? `<a:hlinkClick r:id="${leads.to('hyperlink', r.link, true)}"/>` : '',
  ]
  return `<a:r><a:rPr ${set.filter(Boolean).join(' ')} dirty="0">${look.join('')}</a:rPr><a:t>${escaped(r.text)}</a:t></a:r>`
}

const paragraphXml = (p: Paragraph, exact: boolean, k: number, leads: Leads) => {
  const line = exact ? `<a:lnSpc><a:spcPts val="${Math.round(p.line * k * POINT)}"/></a:lnSpc>` : ''
  const end = `<a:endParaRPr lang="en-US" sz="${Math.max(100, Math.round(p.size * k * POINT))}" dirty="0"/>`
  return `<a:p><a:pPr algn="${p.align}">${line}<a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/></a:pPr>${p.runs.map((r) => runXml(r, k, leads)).join('')}${end}</a:p>`
}

const shapeXml = (s: Shape, id: number, fit: Fit, pictures: Picture[], leads: Leads): string => {
  const { k } = fit
  const about = `<p:cNvPr id="${id}" name="${escaped(s.name)}"/>`
  const frame = frameXml(s.box, fit)
  if (s.kind === 'picture') {
    const kind = pictures[s.picture]?.kind ?? 'png'
    const { l, t, r, b } = s.crop
    const blip = leads.to('image', `../media/image${s.picture + 1}.${kind}`)
    const faint = s.alpha < 0.999 ? `<a:alphaModFix amt="${part(s.alpha)}"/>` : ''
    return `<p:pic><p:nvPicPr>${about}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${blip}">${faint}</a:blip><a:srcRect l="${part(l)}" t="${part(t)}" r="${part(r)}" b="${part(b)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${frame}${formXml(s.box, s.form, k)}</p:spPr></p:pic>`
  }
  if (s.kind === 'text') {
    // One line goes to the middle of its place, whatever height the font has. More lines keep the distance of the design.
    const exact = s.paragraphs.length > 1 || s.wraps
    const text = s.paragraphs.map((p) => paragraphXml(p, exact, k, leads)).join('')
    return `<p:sp><p:nvSpPr>${about}<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${frame}${formXml(s.box, PLAIN, k)}<a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="${s.wraps ? 'square' : 'none'}" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/>${text}</p:txBody></p:sp>`
  }
  const { edge, shadow } = s
  const line = edge
    ? `<a:ln w="${emu(edge.width * k)}">${paintXml({ kind: 'solid', ink: edge.ink })}<a:prstDash val="${edge.dash}"/></a:ln>`
    : '<a:ln><a:noFill/></a:ln>'
  const way = shadow ? (Math.atan2(shadow.y, shadow.x) * 180) / Math.PI : 0
  const effect = shadow
    ? `<a:effectLst><a:outerShdw blurRad="${emu(shadow.blur * k)}" dist="${emu(Math.hypot(shadow.x, shadow.y) * k)}" dir="${Math.round(((way + 360) % 360) * 60_000)}" algn="ctr" rotWithShape="0">${inkXml(shadow.ink)}</a:outerShdw></a:effectLst>`
    : ''
  return `<p:sp><p:nvSpPr>${about}<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${frame}${formXml(s.box, s.form, k)}${paintXml(s.fill)}${line}${effect}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`
}

/** The size that most slides have, because a file has only one. The first of them wins when there are as many of another. */
export const sizeOf = (slides: Slide[]) => {
  const seen = new Map<string, { w: number; h: number; n: number }>()
  for (const { w, h } of slides) {
    const one = seen.get(`${w} ${h}`) ?? { w, h, n: 0 }
    seen.set(`${w} ${h}`, { ...one, n: one.n + 1 })
  }
  const { w, h } = [...seen.values()].sort((a, b) => b.n - a.n)[0] ?? { w: 1280, h: 720 }
  const k = Math.min(1, MOST / Math.max(w, h))
  return { w: Math.max(LEAST, w * k), h: Math.max(LEAST, h * k) }
}

const slideXml = (slide: Slide, size: { w: number; h: number }, pictures: Picture[], leads: Leads) => {
  const k = Math.min(size.w / slide.w, size.h / slide.h)
  const fit = { k, dx: (size.w - slide.w * k) / 2, dy: (size.h - slide.h * k) / 2 }
  const back = slide.back ? `<p:bg><p:bgPr>${paintXml(slide.back)}<a:effectLst/></p:bgPr></p:bg>` : ''
  const shapes = slide.shapes.map((s, i) => shapeXml(s, i + 2, fit, pictures, leads)).join('')
  return `${HEAD}<p:sld ${NAMES}><p:cSld name="${escaped(slide.name)}">${back}<p:spTree>${EMPTY_TREE}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
}

const MAP =
  'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"'
const MASTER = `${HEAD}<p:sldMaster ${NAMES}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap ${MAP}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`
const LAYOUT = `${HEAD}<p:sldLayout ${NAMES} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`
const colors = Object.entries({
  dk1: '111111',
  lt1: 'FFFFFF',
  dk2: '333333',
  lt2: 'F3F2F1',
  accent1: 'B81937',
  accent2: '1F6FEB',
  accent3: '2DA44E',
  accent4: 'BF8700',
  accent5: '8250DF',
  accent6: '57606A',
  hlink: '1F6FEB',
  folHlink: '8250DF',
})
const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
const thrice = (one: string) => one.repeat(3)
const THEME = `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Design"><a:themeElements><a:clrScheme name="Design">${colors
  .map(([name, hex]) => `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`)
  .join(
    '',
  )}</a:clrScheme><a:fontScheme name="Design"><a:majorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Design"><a:fillStyleLst>${thrice(solid)}</a:fillStyleLst><a:lnStyleLst>${thrice(`<a:ln w="9525">${solid}</a:ln>`)}</a:lnStyleLst><a:effectStyleLst>${thrice('<a:effectStyle><a:effectLst/></a:effectStyle>')}</a:effectStyleLst><a:bgFillStyleLst>${thrice(solid)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`

/** The files that a PowerPoint file holds. */
export const pptx = (slides: Slide[], pictures: Picture[]): Entry[] => {
  const size = sizeOf(slides)
  const files: Entry[] = []
  const write = (name: string, text: string) => files.push({ name, bytes: new TextEncoder().encode(text) })
  const over = (name: string, type: string) => `<Override PartName="/${name}" ContentType="${type}"/>`
  write(
    '[Content_Types].xml',
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${['png', 'jpeg', 'gif'].map((kind) => `<Default Extension="${kind}" ContentType="image/${kind}"/>`).join('')}${over('ppt/presentation.xml', `${TYPE}.presentation.main+xml`)}${over('ppt/slideMasters/slideMaster1.xml', `${TYPE}.slideMaster+xml`)}${over('ppt/slideLayouts/slideLayout1.xml', `${TYPE}.slideLayout+xml`)}${over('ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml')}${slides.map((_, i) => over(`ppt/slides/slide${i + 1}.xml`, `${TYPE}.slide+xml`)).join('')}</Types>`,
  )
  const root = new Leads()
  root.to('officeDocument', 'ppt/presentation.xml')
  write('_rels/.rels', leadsXml(root.all))
  const deck = new Leads()
  const master = deck.to('slideMaster', 'slideMasters/slideMaster1.xml')
  const ids = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="${deck.to('slide', `slides/slide${i + 1}.xml`)}"/>`)
  deck.to('theme', 'theme/theme1.xml')
  write(
    'ppt/presentation.xml',
    `${HEAD}<p:presentation ${NAMES}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="${master}"/></p:sldMasterIdLst><p:sldIdLst>${ids.join('')}</p:sldIdLst><p:sldSz cx="${emu(size.w)}" cy="${emu(size.h)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  )
  write('ppt/_rels/presentation.xml.rels', leadsXml(deck.all))
  write('ppt/slideMasters/slideMaster1.xml', MASTER)
  const above = new Leads()
  above.to('slideLayout', '../slideLayouts/slideLayout1.xml')
  above.to('theme', '../theme/theme1.xml')
  write('ppt/slideMasters/_rels/slideMaster1.xml.rels', leadsXml(above.all))
  write('ppt/slideLayouts/slideLayout1.xml', LAYOUT)
  const layout = new Leads()
  layout.to('slideMaster', '../slideMasters/slideMaster1.xml')
  write('ppt/slideLayouts/_rels/slideLayout1.xml.rels', leadsXml(layout.all))
  write('ppt/theme/theme1.xml', THEME)
  slides.forEach((slide, i) => {
    const leads = new Leads()
    leads.to('slideLayout', '../slideLayouts/slideLayout1.xml')
    write(`ppt/slides/slide${i + 1}.xml`, slideXml(slide, size, pictures, leads))
    write(`ppt/slides/_rels/slide${i + 1}.xml.rels`, leadsXml(leads.all))
  })
  pictures.forEach(({ kind, bytes }, i) => {
    files.push({ name: `ppt/media/image${i + 1}.${kind}`, bytes })
  })
  return files
}
