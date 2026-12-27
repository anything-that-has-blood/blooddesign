// Tries the running service from outside: tools/dev.sh and model.mjs have to run.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

const home = process.env.SERVER ?? 'http://127.0.0.1:8080'
const model = process.env.MODEL ?? 'http://127.0.0.1:9444'
let cookie = ''
let csrf = ''
const call = async (method, path, body) => {
  const res = await fetch(home + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf }, body: body && JSON.stringify(body) })
  const set = res.headers.get('set-cookie')
  if (set) cookie = set.split(';')[0]
  const text = await res.text()
  assert.ok(res.ok, `${method} ${path}: ${res.status} ${text}`)
  return text ? JSON.parse(text) : undefined
}
const email = `try-${Date.now()}@yard.test`
const me = await call('POST', '/api/signup', { email, name: 'Try', password: 'long enough password' })
csrf = me.csrf
const w = me.workspaces[0].id
const file = await call('POST', `/api/workspaces/${w}/files`, { name: 'Tried' })

const events = []
const stream = await fetch(`${home}/api/files/${file.id}/events`, { headers: { cookie } })
;(async () => { for await (const chunk of stream.body.pipeThrough(new TextDecoderStream())) events.push(chunk) })().catch(() => {})
// Proxies hold back an answer without a first word, and press one that does not say how it is written.
assert.equal(stream.headers.get('content-encoding'), 'identity')
for (let i = 0; i < 20 && events.length === 0; i++) await new Promise((done) => setTimeout(done, 50))
assert.ok(events.join('').startsWith('event: bl-open'))

for (const [kind, address] of [['openai', `${model}/v1`], ['anthropic', model]]) {
  const chosen = await call('POST', `/api/workspaces/${w}/models`, { kind, name: kind, address, key: 'sk-x', model: 'pretend' })
  const begin = performance.now()
  await call('POST', `/api/files/${file.id}/chat`, { text: 'Draw a card', model: chosen.id })
  let chat
  do { await new Promise((r) => setTimeout(r, 100)); chat = await call('GET', `/api/files/${file.id}/chat`) } while (chat.run)
  const said = JSON.parse(chat.messages.at(-1).parts).map((p) => (p.t === 'text' ? p.v : `[${p.t} ${p.v}] `)).join('')
  console.log(kind, `${Math.round(performance.now() - begin)} ms`, said)
  assert.match(said, /Done: a card/)
  await call('DELETE', `/api/files/${file.id}/chat`)
}
assert.ok(events.join('').includes('event: change') && events.join('').includes('event: agent'))

const doc = JSON.parse((await call('GET', `/api/files/${file.id}`)).doc)
const card = doc.nodes.find((n) => n.name === 'Card')
const isPicture = { png: '\x89PNG', jpg: '\xff\xd8\xff', webp: 'RIFF', pdf: '%PDF' }
for (const format of ['png', 'jpg', 'webp', 'pdf']) {
  const begin = performance.now()
  const got = await call('POST', `/api/files/${file.id}/export`, { node: card.id, format, scale: 2 })
  assert.ok(got.data, JSON.stringify(got))
  const bytes = Buffer.from(got.data, 'base64')
  assert.ok(bytes.toString('latin1', 0, 4).startsWith(isPicture[format]), format)
  if (process.argv[2]) writeFileSync(`${process.argv[2]}/card.${format}`, bytes)
  console.log(format, bytes.length, 'bytes', `${Math.round(performance.now() - begin)} ms`)
}

const { link } = await call('POST', `/api/files/${file.id}/share`, { on: true })
let cover
for (let i = 0; i < 100 && !cover; i++) {
  await new Promise((done) => setTimeout(done, 100))
  const html = await (await fetch(`${home}/s/${link}`)).text()
  assert.match(html, /og:title" content="Tried"/)
  cover = html.match(/\/s\/\w+\/\d+\.jpg/)?.[0]
}
assert.ok(cover, 'a shared design gets a picture')
const picture = await fetch(home + cover)
const jpeg = Buffer.from(await picture.arrayBuffer())
assert.ok(picture.headers.get('content-type') === 'image/jpeg' && jpeg.length > 5000)
if (process.argv[2]) writeFileSync(`${process.argv[2]}/cover.jpg`, jpeg)
console.log('cover', jpeg.length, 'bytes')
console.log('ok')
process.exit(0)
