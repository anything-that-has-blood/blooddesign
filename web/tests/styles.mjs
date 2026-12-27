// The parsers of shadows, fills and filters: `node --test tests/styles.mjs` in web/.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  blurOf,
  changesFor,
  FILL_KEYS,
  fillOf,
  looksOf,
  plainColor,
  readFills,
  readShadow,
  readShadows,
  split,
  withBlur,
  writeFills,
  writeShadow,
} from '../src/editor/styles.ts'

const kinds = { ink: 'color', gap: 'size', shadow: 'shadow' }
const kindOf = (name) => kinds[name] ?? ''

/** What a layer has after changes, as the engine makes them. */
const after = (look, changes) => {
  const all = new Map(Object.entries(look))
  for (const [key, value] of changes) {
    if (value !== '') all.set(key, value)
    else for (const name of key === 'background' ? [key, 'background-color'] : [key]) all.delete(name)
  }
  return Object.fromEntries(all)
}

test('lists are split only outside of brackets and quotes', () => {
  assert.deepEqual(split('rgba(0, 0, 0, 0.1), url("a,b)c"), red', ','), ['rgba(0, 0, 0, 0.1)', 'url("a,b)c")', 'red'])
  assert.deepEqual(split(' 0  4px rgb(0 0 0 / 10%) ', ' '), ['0', '4px', 'rgb(0 0 0 / 10%)'])
})

test('shadows are read and written', () => {
  assert.deepEqual(readShadows('0 1px 2px rgba(0,0,0,0.1), inset 0 0 0 1px red'), [
    '0 1px 2px rgba(0,0,0,0.1)',
    'inset 0 0 0 1px red',
  ])
  assert.deepEqual(readShadows('none'), [])
  assert.deepEqual(readShadow('-2px 4.5px 6px 1px rgb(0 0 0 / 10%)'), {
    inset: false,
    x: '-2px',
    y: '4.5px',
    blur: '6px',
    spread: '1px',
    color: 'rgb(0 0 0 / 10%)',
  })
  assert.equal(writeShadow(readShadow('red 0 1px inset')), 'inset 0 1px 0px 0px red')
  assert.equal(writeShadow(readShadow('0 1px')), '0 1px 0px 0px')
  assert.equal(writeShadow(readShadow('0 var(--gap) 2px var(--ink)', kindOf)), '0 var(--gap) 2px 0px var(--ink)')
})

test('a shadow that the fields cannot show is not guessed', () => {
  for (const css of ['var(--shadow)', '0 1px 2px var(--unknown)', '0 1px red 2px', '0 1px 2px red blue', '1px', '0 inset 1px red', '1px 2px 3px 4px 5px red', ''])
    assert.equal(readShadow(css, kindOf), undefined, css)
  for (const css of ['inherit', 'none, 0 1px red', '0 1px red,']) assert.equal(readShadows(css), undefined, css)
  assert.deepEqual(readShadows('var(--shadow), 0 1px red'), ['var(--shadow)', '0 1px red'])
})

test('a blur changes, and the other filters stay', () => {
  assert.equal(blurOf('saturate(1.4) blur(8px)'), '8px')
  assert.equal(blurOf('blur(var(--gap))'), 'var(--gap)')
  assert.equal(blurOf('none'), '')
  assert.equal(withBlur('saturate(1.4) blur(8px) drop-shadow(0 1px 2px rgba(0,0,0,.2))', '3px'), 'saturate(1.4) blur(3px) drop-shadow(0 1px 2px rgba(0,0,0,.2))')
  assert.equal(withBlur('saturate(1.4)', '3px'), 'saturate(1.4) blur(3px)')
  assert.equal(withBlur('blur(3px)', ''), '')
  assert.equal(withBlur('blur(3px) contrast(2)', ''), 'contrast(2)')
  for (const css of ['inherit', 'blur(1px) blur(2px)', 'var(--filter', 'none blur(2px)']) {
    assert.equal(blurOf(css), undefined, css)
    assert.equal(withBlur(css, '5px'), css)
  }
})

test('fills are read from the long and from the short form', () => {
  const gradient = 'linear-gradient(90deg, var(--ink), rgba(0, 0, 0, 0))'
  assert.deepEqual(readFills({}), [])
  assert.deepEqual(readFills({ background: gradient }), [{ image: gradient, size: '', position: '', repeat: '' }])
  assert.deepEqual(readFills({ background: `url("/assets/a") center / cover no-repeat, ${gradient}` }), [
    { image: 'url("/assets/a")', size: 'cover', position: 'center', repeat: 'no-repeat' },
    { image: gradient, size: '', position: '', repeat: '' },
  ])
  const long = { 'background-image': `url(/assets/a), ${gradient}, url(/assets/b)`, 'background-size': 'cover, auto' }
  assert.deepEqual(readFills(long).map((f) => f.size), ['cover', 'auto', 'cover'])
  // The short form took the size away.
  assert.equal(readFills({ 'background-size': 'cover', background: 'url(/assets/a)' })[0].size, '')
  assert.equal(readFills({ background: 'url(/assets/a)', 'background-size': 'cover' })[0].size, 'cover')
})

test('fills that cannot be told apart are not guessed', () => {
  for (const look of [
    { background: 'red url(/assets/a)' },
    { background: 'url(/assets/a) fixed' },
    { background: 'url(/assets/a) / cover' },
    { background: 'inherit' },
    { background: 'linear-gradient(red, blue)', 'background-image': 'url(/assets/a)' },
    { 'background-image': 'url(/assets/a), none' },
    { 'background-image': 'url(/assets/a)', 'background-size': 'var(--size)' },
    { 'background-image': 'var(--a), url(/assets/a)', 'background-size': 'auto, cover' },
  ])
    assert.equal(readFills(look), undefined, JSON.stringify(look))
})

test('fills keep their size when they change places', () => {
  const look = { 'background-image': 'url(/assets/a), linear-gradient(red, blue)', 'background-size': 'cover, auto' }
  const to = writeFills(readFills(look).reverse())
  assert.equal(to['background-image'], 'linear-gradient(red, blue), url(/assets/a)')
  assert.equal(to['background-size'], 'auto, cover')
  assert.equal(to['background-repeat'], '')
  assert.deepEqual(readFills(to), [
    { image: 'linear-gradient(red, blue)', size: 'auto', position: '', repeat: '' },
    { image: 'url(/assets/a)', size: 'cover', position: '', repeat: '' },
  ])
})

test('a plain colour as a fill', () => {
  for (const color of ['#ff0000', 'var(--ink)', 'rgba(0, 0, 0, 0.5)']) assert.equal(plainColor(fillOf(color)), color)
  for (const image of ['linear-gradient(red, blue)', 'linear-gradient(90deg, red, red)', 'url(/assets/a)', 'var(--x)'])
    assert.equal(plainColor(image), '')
})

test('changes leave the colour below the fills, and take away what is old', () => {
  const keys = ['background-color', ...FILL_KEYS]
  const look = { background: 'linear-gradient(red, blue)', 'background-color': '#ffffff', width: '10px' }
  const to = { 'background-color': '#ffffff', ...writeFills(readFills(look)) }
  assert.deepEqual(after(look, changesFor(look, keys, to, false)), {
    width: '10px',
    'background-color': '#ffffff',
    'background-image': 'linear-gradient(red, blue)',
  })
  assert.deepEqual(changesFor({ 'box-shadow': 'a' }, ['box-shadow'], { 'box-shadow': 'b' }, false), [['box-shadow', 'b']])
  assert.deepEqual(changesFor({ 'box-shadow': 'a' }, ['box-shadow'], { 'box-shadow': 'a' }, false), [])
  // An empty value in a copy would show the shadow of the component again.
  assert.deepEqual(changesFor({ 'box-shadow': 'a' }, ['box-shadow'], {}, true), [['box-shadow', 'none']])
  assert.deepEqual(changesFor({ 'box-shadow': 'none' }, ['box-shadow'], {}, true), [])
})

test('a pasted style has looks and neither place nor size', () => {
  const from = { left: '1px', width: '5px', padding: '3px', background: 'red', 'background-size': 'cover', color: 'red', opacity: '0.5' }
  const to = { 'background-size': 'auto', background: 'blue', left: '9px', filter: 'blur(1px)', display: 'flex' }
  const now = after(to, changesFor(to, looksOf(true), from, false))
  assert.deepEqual(Object.entries(now), Object.entries({ left: '9px', display: 'flex', background: 'red', 'background-size': 'cover', color: 'red', opacity: '0.5' }))
  assert.deepEqual(after(to, changesFor(to, looksOf(false), from, false)), { 'background-size': 'auto', background: 'blue', left: '9px', display: 'flex', opacity: '0.5' })
})
