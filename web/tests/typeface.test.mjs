import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { cleanFamily, fromName, lettersOf } from '../src/typeface.ts'

const file = (path, name = path.split('/').at(-1)) =>
  new File([readFileSync(new URL(`../node_modules/${path}`, import.meta.url))], name)

test('the name of a file tells the family, the weight and the slant', () => {
  const all = {
    'AcmeSans-SemiBoldItalic.woff2': ['Acme Sans', '600', true],
    'Acme-Regular.ttf': ['Acme', '400', false],
    'acme_grotesk_extra_light.otf': ['acme grotesk', '200', false],
    'Acme Display Bold.otf': ['Acme Display', '700', false],
    'AcmeVF.woff2': ['Acme', '100 900', false],
    'Inter[wght].ttf': ['Inter', '100 900', false],
    'acme-latin-500-normal.woff2': ['acme latin', '500', false],
    'Acme.woff': ['Acme', '400', false],
    'Lightning.ttf': ['Lightning', '400', false],
  }
  for (const [name, [family, weight, italic]] of Object.entries(all)) assert.deepEqual(fromName(name), { family, weight, italic }, name)
})

/** A font file with only the tables that say what it is. */
const made = (packed, { families, weight, italic, range }) => {
  const texts = families.map(([id, text]) => [id, Buffer.from(text, 'utf16le').swap16()])
  const name = Buffer.alloc(6 + texts.length * 12)
  name.writeUInt16BE(texts.length, 2)
  name.writeUInt16BE(name.length, 4)
  let at = 0
  for (const [i, [id, text]] of texts.entries()) {
    for (const [k, n] of [3, 1, 0x409, id, text.length, at].entries()) name.writeUInt16BE(n, 6 + i * 12 + k * 2)
    at += text.length
  }
  const os2 = Buffer.alloc(96)
  os2.writeUInt16BE(weight, 4)
  os2.writeUInt16BE(italic ? 1 : 0, 62)
  const tables = [
    ['OS/2', os2],
    ['name', Buffer.concat([name, ...texts.map(([, text]) => text)])],
  ]
  if (range) {
    const fvar = Buffer.alloc(56)
    for (const [at, n] of [[4, 16], [8, 2], [10, 20]]) fvar.writeUInt16BE(n, at)
    for (const [i, [tag, least, most]] of [['wdth', 50, 100], ['wght', ...range]].entries()) {
      fvar.write(tag, 16 + i * 20)
      fvar.writeInt32BE(least * 65536, 20 + i * 20)
      fvar.writeInt32BE(most * 65536, 28 + i * 20)
    }
    tables.push(['fvar', fvar])
  }
  const [start, each] = packed ? [44, 20] : [12, 16]
  const head = Buffer.alloc(start + tables.length * each)
  head.write(packed ? 'wOFF' : 'OTTO')
  head.writeUInt16BE(tables.length, packed ? 12 : 4)
  const parts = [head]
  let end = head.length
  for (const [i, [tag, plain]] of tables.entries()) {
    const small = packed ? deflateSync(plain) : plain
    const body = small.length < plain.length ? small : plain
    head.write(tag, start + i * each)
    const facts = packed ? [end, body.length, plain.length] : [0, end, plain.length]
    for (const [k, n] of facts.entries()) head.writeUInt32BE(n, start + i * each + 4 + k * 4)
    parts.push(body)
    end += body.length
  }
  return new File(parts, 'x-Bold.otf')
}

test('OTF and WOFF files say what they are, whatever they are called', async () => {
  for (const packed of [false, true]) {
    const thin = { families: [[1, 'Acme Sans Thin'], [2, 'Regular'], [16, 'Acme Sans']], weight: 100, italic: true }
    assert.deepEqual(await lettersOf(made(packed, thin)), { family: 'Acme Sans', weight: '100', italic: true })
    const all = { families: [[1, 'Acme']], weight: 400, italic: false, range: [200, 800] }
    assert.deepEqual(await lettersOf(made(packed, all)), { family: 'Acme', weight: '200 800', italic: false })
  }
})

test('a WOFF2 file tells whether it has all weights', async () => {
  const one = await lettersOf(file('@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2', 'Fraunces.woff2'))
  assert.equal(one.weight, '100 900')
  assert.equal((await lettersOf(file('@fontsource/spectral/files/spectral-latin-700-normal.woff2', 'Spectral.woff2'))).weight, '400')
})

test('a broken file does no harm, and names stay plain', async () => {
  assert.equal((await lettersOf(new File(['no'], 'Acme-Bold.ttf'))).weight, '700')
  assert.equal(cleanFamily(' "}</style> A'), 'style A')
})
