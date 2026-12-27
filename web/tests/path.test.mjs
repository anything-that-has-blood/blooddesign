// The paths that people draw, without a browser: node --test tests
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  attrOf,
  boundsOf,
  fitted,
  lined,
  newDrawing,
  readDrawing,
  readPath,
  resized,
  steady,
  straightOf,
  strandsOf,
  thickened,
  withAttr,
  writeDrawing,
  writePath,
} from '../src/editor/path.ts'

const line = (from, to, heads = {}) => newDrawing(strandsOf({ from, to, start: false, end: false, ...heads }, 2))
const again = (drawing) => readDrawing(writeDrawing(drawing).text)
const icon = (d, more = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"${more}><path d="${d}"/></svg>`

test('a path comes back as it was, whichever commands it was written with', () => {
  for (const [d, is] of [
    ['M0 0L10 0L10 10Z', 'M0 0L10 0L10 10Z'],
    ['m1 1 l9,0v9H1z', 'M1 1L10 1L10 10L1 10Z'],
    ['M1 1 10 1 10 10', 'M1 1L10 1L10 10'],
    ['M0 0C0 5 5 10 10 10s10-5 10-10', 'M0 0C0 5 5 10 10 10C15 10 20 5 20 0'],
    ['M0 0Q15 0 15 15', 'M0 0C10 0 15 5 15 15'],
    ['M0 0q3 0 3 3t3 3', 'M0 0C2 0 3 1 3 3C3 5 4 6 6 6'],
    ['M0 0L5 5M9 9l-1-.5.25.25', 'M0 0L5 5M9 9L8 8.5L8.25 8.75'],
    ['M0 0C5 0 10 5 10 10C10 15 0 15 0 0Z', 'M0 0C5 0 10 5 10 10C10 15 0 15 0 0Z'],
    ['M0 0L1e1 0', 'M0 0L10 0'],
  ])
    assert.equal(writePath(readPath(d)), is, d)
})

test('a path that would lose something is not read', () => {
  for (const d of ['', 'L1 1', 'M0 0A5 5 0 0 1 10 10', 'M0 0L5', 'M0 0Z5', 'M0 0L1 1ZL2 2', 'M0 0X1', 'M0 0L1e999 0', `M0 0${'L1 1'.repeat(500)}`])
    assert.equal(readPath(d), undefined, d.slice(0, 40))
})

test('only a drawing of one path is offered, and everything it says is kept', () => {
  const text = icon('M4 12L20 12', ' opacity="0.5" id="a&amp;b"')
  assert.equal(writeDrawing(readDrawing(text)).text, text)
  for (const other of [
    '<svg viewBox="0 0 24 24"><path d="M0 0L1 1"/><path d="M0 0L1 1"/></svg>',
    '<svg viewBox="0 0 24 24"><g><path d="M0 0L1 1"/></g></svg>',
    '<svg viewBox="0 0 24 24"><circle r="4"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M0 0L1 1" transform="scale(2)"/></svg>',
    '<svg viewBox="0 0 24 24" preserveAspectRatio="xMinYMin slice"><path d="M0 0L1 1"/></svg>',
    '<svg><path d="M0 0L1 1"/></svg>',
    '<svg viewBox="0 0 0 24"><path d="M0 0L1 1"/></svg>',
    '',
  ])
    assert.equal(readDrawing(other), undefined, other)
})

test('a line and an arrow are known again', () => {
  for (const heads of [{}, { end: true }, { start: true }, { start: true, end: true }]) {
    const made = line({ x: 10, y: 90 }, { x: 213, y: 17 }, heads)
    const read = straightOf(again(made))
    assert.deepEqual(read, { from: { x: 10, y: 90 }, to: { x: 213, y: 17 }, start: false, end: false, ...heads })
  }
  // An icon of a line has room around it, and stays an icon.
  assert.equal(straightOf(readDrawing(icon('M5 12h14'))), undefined)
  assert.equal(straightOf(again(newDrawing(readPath('M0 0L50 50L90 10')))), undefined)
})

test('the box holds the line, its thickness and its heads', () => {
  assert.deepEqual(line({ x: 0, y: 5 }, { x: 100, y: 5 }).view, { x: -1, y: 4, w: 102, h: 2 })
  const thick = thickened(line({ x: 0, y: 5 }, { x: 100, y: 5 }, { end: true }), 6)
  assert.equal(attrOf(thick, 'stroke-width'), '6')
  assert.ok(thick.view.h > 30 && straightOf(again(thick)).end)
  const { y, h } = boundsOf(readPath('M0 0C0 40 100 40 100 0'))
  assert.deepEqual([y, h], [0, 30])
})

test('another size moves the points and leaves the thickness', () => {
  const wide = resized(line({ x: 0, y: 0 }, { x: 100, y: 0 }, { end: true }), 202, 30)
  assert.equal(wide.width, 2)
  const { from, to, end } = straightOf(again(wide))
  assert.deepEqual([Math.round(to.x - from.x), Math.round(to.y - from.y), end], [200, 0, true])
  const path = resized(newDrawing(readPath('M0 0L98 0L98 48')), 200, 100)
  assert.equal(writePath(path.strands), 'M1 1L199 1L199 99')
})

test('an icon keeps the room around it, and grows only as far as it must', () => {
  const was = readDrawing(icon('M4 12L20 12', ' stroke-linejoin="round"'))
  assert.equal(was.tight, false)
  const inside = fitted({ ...was, strands: readPath('M4 6L20 12') }, was)
  assert.deepEqual(inside.view, { x: 0, y: 0, w: 24, h: 24 })
  const outside = fitted({ ...was, strands: readPath('M4 12L30 12') }, was)
  assert.deepEqual(outside.view, { x: 0, y: 0, w: 31, h: 24 })
})

test('steps of 45 degrees end on whole pixels, the same way in both directions', () => {
  assert.deepEqual(steady({ x: 0, y: 0 }, { x: 50, y: 3 }), { x: 50, y: 0 })
  assert.deepEqual(steady({ x: 10, y: 10 }, { x: 31, y: -8 }), { x: 30, y: -10 })
})

test('an attribute cannot end early', () => {
  const made = withAttr(line({ x: 0, y: 0 }, { x: 9, y: 9 }), 'fill', '"><script>x</script>')
  const { text } = writeDrawing(made)
  assert.ok(!text.includes('<script') && text.includes('fill="&quot;&gt;&lt;script&gt;'))
  assert.equal(attrOf(readDrawing(text), 'fill'), '"><script>x</script>')
  assert.equal(lined(made, straightOf(made)).strands.length, 1)
})
