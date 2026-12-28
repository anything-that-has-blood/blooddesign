import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PLAIN, pptx, sizeOf } from '../src/editor/pptx.ts'

const ink = { hex: '102030', alpha: 1 }
const run = { text: 'Fish & <chips>', ink, font: 'Inter', size: 16, bold: true, italic: false, underline: false, strike: false, rise: 0, spacing: 0, link: 'https://example.com/?a=1&b=2' }
const box = { x: 10, y: 20, w: 100, h: 50, turn: 0 }
const text = { kind: 'text', name: 'Title', box, wraps: false, paragraphs: [{ align: 'ctr', size: 16, line: 24, runs: [run] }] }
const slide = (w, h, shapes = []) => ({ name: 'One', w, h, shapes })
const partsOf = (files) => new Map(files.map((f) => [f.name, new TextDecoder().decode(f.bytes)]))

test('words stay words, and a link leads out of the file', () => {
  const parts = partsOf(pptx([slide(400, 300, [text])], []))
  const page = parts.get('ppt/slides/slide1.xml')
  assert.match(page, /<a:t>Fish &amp; &lt;chips&gt;<\/a:t>/)
  assert.match(page, /sz="1200" b="1"/)
  assert.match(page, /<a:off x="95250" y="190500"\/><a:ext cx="952500" cy="476250"\/>/)
  const id = /hlinkClick r:id="(\w+)"/.exec(page)[1]
  assert.ok(parts.get('ppt/slides/_rels/slide1.xml.rels').includes(`Id="${id}"`))
  assert.match(parts.get('ppt/slides/_rels/slide1.xml.rels'), /Target="https:\/\/example\.com\/\?a=1&amp;b=2" TargetMode="External"/)
})

test('a file has the size of most slides, and the others fit into it', () => {
  assert.deepEqual(sizeOf([slide(1440, 900), slide(390, 844), slide(390, 844)]), { w: 390, h: 844 })
  assert.deepEqual(sizeOf([slide(10752, 900)]), { w: 5376, h: 450 })
  const parts = partsOf(pptx([slide(400, 300), slide(400, 300), slide(800, 300, [text])], []))
  assert.match(parts.get('ppt/slides/slide3.xml'), /<a:off x="47625" y="809625"\/>/)
})

test('corners that differ get a form of their own, and a picture is in the file once', () => {
  const shapes = [
    { kind: 'box', name: 'Sheet', box, form: { corners: [12, 12, 0, 0], oval: false }, fill: { kind: 'solid', ink } },
    { kind: 'box', name: 'Card', box, form: { corners: [5, 5, 5, 5], oval: false }, fill: { kind: 'solid', ink } },
    ...[0, 1].map(() => ({ kind: 'picture', name: 'Boat', box, form: PLAIN, alpha: 1, picture: 0, crop: { l: 0.25, t: 0, r: 0, b: 0 } })),
  ]
  const parts = partsOf(pptx([slide(400, 300, shapes)], [{ kind: 'png', bytes: new Uint8Array([1, 2]) }]))
  const page = parts.get('ppt/slides/slide1.xml')
  assert.equal(page.match(/<a:arcTo/g).length, 2)
  assert.match(page, /name="adj" fmla="val 10000"/)
  assert.match(page, /srcRect l="25000"/)
  assert.equal([...parts.keys()].filter((name) => name.startsWith('ppt/media/')).length, 1)
  assert.equal(parts.get('ppt/slides/_rels/slide1.xml.rels').match(/\/image"/g).length, 1)
})
