import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { unzip, zip } from '../src/zip.ts'

const bytes = (text) => new TextEncoder().encode(text)
/** A ZIP with one file in it that is made smaller, as most programs do. `lie` changes the list at its end. */
const packed = (name, data, lie = () => {}) => {
  const small = deflateRawSync(data)
  const head = (mark, more) => {
    const out = Buffer.alloc((mark === 0x04034b50 ? 30 : 46) + name.length)
    out.writeUInt32LE(mark, 0)
    out.writeUInt16LE(8, 8 + more)
    out.writeUInt32LE(small.length, 18 + more)
    out.writeUInt32LE(data.length, 22 + more)
    out.writeUInt16LE(name.length, 26 + more)
    out.write(name, out.length - name.length)
    return out
  }
  const local = head(0x04034b50, 0)
  const list = head(0x02014b50, 2)
  lie(list)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(list.length, 12)
  end.writeUInt32LE(local.length + small.length, 16)
  return new Blob([local, small, list, end])
}

test('files come out of a ZIP as they went in', async () => {
  const all = await unzip(zip([{ name: 'a/ż.html', bytes: bytes('<p>one') }, { name: 'b.css', bytes: bytes('') }]))
  assert.deepEqual(all.map(({ name }) => name), ['a/ż.html', 'b.css'])
  assert.equal(await (await all[0].open()).text(), '<p>one')
  const [small] = await unzip(packed('c.html', bytes('<b>'.repeat(9000))))
  assert.equal((await (await small.open()).text()).length, 27_000)
})

test('a damaged ZIP says so', async () => {
  await assert.rejects(unzip(new Blob(['PK nothing'])), /damaged/)
  const whole = packed('c.html', bytes('<b>'.repeat(9000)))
  await assert.rejects(unzip(whole.slice(40)).then(([one]) => one.open()), /damaged/)
  const [far] = await unzip(packed('c.html', bytes('<p>'), (list) => list.writeUInt32LE(9_000_000, 20)))
  await assert.rejects(far.open(), /damaged/)
  const [secret] = await unzip(packed('c.html', bytes('<p>'), (list) => list.writeUInt16LE(1, 8)))
  await assert.rejects(secret.open(), /password/)
})

test('a small ZIP that becomes too large is stopped', async () => {
  const [bomb] = await unzip(packed('c.html', Buffer.alloc(120_000_000), (list) => list.writeUInt32LE(10, 24)))
  await assert.rejects(bomb.open(), /too large/)
})
