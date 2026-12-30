// Measures how much one server takes: people at once, agents, memory for open designs, one large change, and a restart with much data.
// It starts bin/server with a new data folder. `node tools/try/load.mjs [GB] [PART..]`: how large the database is for the restart, 1 at
// first, and which of people, crowd, agents, large, memory and start to measure, all at first. CHROME_BIN lets agents look at their work.
// The clients run on the same computer, so a server of its own does a little better. Memory is read from /proc, on Linux only.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { cpus, getPriority, tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'

const gigabytes = Number(process.argv[2] ?? 1)
const chosen = process.argv.slice(3)
const folder = mkdtempSync(`${process.env.LOAD_IN ?? tmpdir()}/blooddesign-load-`)
const port = Number(process.env.PORT ?? 8093)
const home = `http://127.0.0.1:${port}`
const bin = process.env.BIN ?? 'bin'
/** A person who drags something sends 14 changes a second, and most of the time nothing. */
const CHANGES_A_SECOND = 5
const SECONDS = 8
const MOST_MS = 100
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const env = { PATH: process.env.PATH, ORIGIN: `http://localhost:${port}`, DATA: folder, PAGE: 'web/dist', SIGNUP_ALLOW: '*', SECRET: 's'.repeat(40), WORKER_KEY: 'w'.repeat(40), LOCAL_MODELS: '1' }

let server
const start = async () => {
  const begin = performance.now()
  server = spawn(`${bin}/server`, ['127.0.0.1', String(port)], { env, stdio: 'ignore' })
  while (!(await fetch(`${home}/health`).then((r) => r.ok, () => false))) {
    assert.equal(server.exitCode, null, 'the server does not start')
    await wait(20)
  }
  return performance.now() - begin
}
const stop = () => new Promise((done) => { server.once('exit', done); server.kill('SIGTERM') })
const megabytes = (of = server) => {
  const path = `/proc/${of.pid}/status`
  return existsSync(path) ? Math.round(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(path, 'utf8'))[1]) / 1024) : Number.NaN
}
/** Seconds that the server has used a processor. Linux counts them in hundredths. */
const used = () => {
  const path = `/proc/${server.pid}/stat`
  if (!existsSync(path)) return Number.NaN
  const [user, system] = readFileSync(path, 'utf8').split(' ').slice(13, 15).map(Number)
  return (user + system) / 100
}

let visitors = 0
class Person {
  static async join() {
    const p = new Person()
    // The limits count each visitor by the address that a proxy writes here.
    p.address = `10.${(visitors >> 16) & 255}.${(visitors >> 8) & 255}.${visitors++ & 255}`
    const me = await p.call('POST', '/api/signup', { email: `p${visitors}@yard.test`, name: `P${visitors}`, password: 'long enough password' })
    p.csrf = me.csrf
    p.workspace = me.workspaces[0].id
    return p
  }
  headers() {
    return { 'content-type': 'application/json', 'x-forwarded-for': this.address, cookie: this.cookie ?? '', 'x-csrf-token': this.csrf ?? '' }
  }
  async call(method, path, body) {
    const res = await fetch(home + path, { method, headers: this.headers(), body: body && JSON.stringify(body) })
    this.cookie = res.headers.get('set-cookie')?.split(';')[0] ?? this.cookie
    const text = await res.text()
    assert.ok(res.ok, `${method} ${path}: ${res.status} ${text.slice(0, 200)}`)
    return text ? JSON.parse(text) : undefined
  }
  async listen(file, hear) {
    this.end = new AbortController()
    const res = await fetch(`${home}/api/files/${file}/events`, { headers: this.headers(), signal: this.end.signal })
    assert.ok(res.ok, `events: ${res.status}`)
    const read = async () => {
      let rest = ''
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        const at = performance.now()
        const parts = (rest + chunk).split('\n\n')
        rest = parts.pop()
        for (const part of parts) if (part.includes('event: change')) hear(/"tag":"([^"]+)"/.exec(part)?.[1], at)
      }
    }
    read().catch(() => {})
  }
}
const newDesign = async (p) => (await p.call('POST', `/api/workspaces/${p.workspace}/files`, { name: 'Load' })).id
const layers = (count, from = 0) =>
  Array.from({ length: count }, (_, i) => {
    const n = from + i
    const isFrame = n % 20 === 0
    const parent = isFrame ? 'page1' : `n${n - (n % 20)}`
    const node = isFrame ? { style: { display: 'flex', width: '390px', background: '#fff' } } : { kind: 'text', text: `Crossing ${n}`, style: { 'font-size': '16px', color: '#102030' } }
    return { op: 'add', node: { id: `n${n}`, parent, ...node } }
  })
const fill = async (p, file, count) => {
  for (let at = 0; at < count; at += 1000) await p.call('POST', `/api/files/${file}/changes`, { tag: `fill-${at}`, ops: layers(Math.min(1000, count - at), at) })
}
const share = (all, part) => all.toSorted((a, b) => a - b)[Math.min(all.length - 1, Math.floor(all.length * part))] ?? Number.NaN
const inMs = (n) => `${n.toFixed(n < 10 ? 1 : 0)} ms`

/** Everybody changes a layer of their own, several times a second. Counts how long each change takes to reach each of the others. */
const together = async (groups, during = async () => {}, seconds = SECONDS) => {
  const sent = new Map()
  const took = []
  let failed = 0
  let busy = true
  const everyone = groups.flatMap(({ file, people, drawing = people.length }) => people.map((p, i) => ({ p, file, layer: `n${(i % 190) + 1}`, draws: i < drawing })))
  await Promise.all(
    everyone.map(({ p, file }) => p.listen(file, (tag, at) => sent.has(tag) && !tag.startsWith(`${p.address}/`) && took.push(at - sent.get(tag)))),
  )
  const change = async ({ p, file, layer }) => {
    await wait(Math.random() * (1000 / CHANGES_A_SECOND))
    for (let i = 0; busy && i < seconds * CHANGES_A_SECOND; i++) {
      const next = wait(1000 / CHANGES_A_SECOND)
      const tag = `${p.address}/${performance.now()}`
      sent.set(tag, performance.now())
      await p.call('POST', `/api/files/${file}/changes`, { tag, ops: [{ op: 'set', id: layer, key: 'style.left', value: `${i}px` }] }).catch(() => failed++)
      await next
    }
  }
  const [begin, before] = [performance.now(), used()]
  const extra = wait(1000).then(during)
  const all = Promise.all(everyone.filter((one) => one.draws).map(change))
  await extra
  if (seconds !== SECONDS) busy = false
  await all
  const load = (used() - before) / ((performance.now() - begin) / 1000)
  await wait(300)
  for (const { p } of everyone) p.end.abort()
  return { middle: share(took, 0.5), late: share(took, 0.95), worst: share(took, 1), failed, load, slow: getPriority() > 0 }
}
const say = (what, { middle, late, worst, failed, load, slow }) =>
  console.log(`${what}: half of the changes within ${inMs(middle)}, 95% within ${inMs(late)}, all within ${inMs(worst)}, server uses ${Math.round(load * 100)}% of one thread${failed ? `, ${failed} failed` : ''}${slow ? '. NOT VALID: the system gave this script a low priority' : ''}`)

const DRAWINGS = 6
const WORDS = 40
const WORD_MS = 25
/** A model that is not one: it says some words, draws a card of 20 layers six times, looks at the last one, and ends. */
const model = createServer(async (req, res) => {
  const begin = performance.now()
  const { messages } = JSON.parse(Buffer.concat(await Array.fromAsync(req)).toString())
  const design = JSON.stringify(messages[0].content).match(/with the id ([a-z0-9]+)/)?.[1]
  const answers = messages.filter((m) => m.role === 'tool').length
  const node = JSON.stringify(messages).match(/New: ([a-z0-9-]+)/)?.[1]
  const rows = Array.from({ length: 19 }, (_, i) => `<p style="margin:0;color:#555">Crossing ${i}</p>`).join('')
  const html = `<div data-name="Card" style="width:320px;padding:24px;display:flex;flex-direction:column;gap:12px;background:#fff">${rows}</div>`
  const step = answers < DRAWINGS ? ['draw', { design, html }] : process.env.CHROME_BIN && answers === DRAWINGS ? ['look', { design, node }] : undefined
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`)
  for (let i = 0; i < WORDS; i++) {
    send({ choices: [{ index: 0, delta: { content: 'word ' } }] })
    await wait(WORD_MS)
  }
  if (step) send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: `t${answers}`, type: 'function', function: { name: step[0], arguments: JSON.stringify(step[1]) } }] } }] })
  send({ choices: [{ index: 0, delta: {}, finish_reason: step ? 'tool_calls' : 'stop' }] })
  send({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } })
  res.end('data: [DONE]\n\n')
  spoken.set(design, (spoken.get(design) ?? 0) + performance.now() - begin)
})
/** How long the model spoke, for each design. */
const spoken = new Map()
const helpers = []
const help = (command, args, more = {}) => {
  const child = spawn(command, args, { env: { PATH: env.PATH, HOME: folder, SERVER: home, WORKER_KEY: env.WORKER_KEY, LOCAL_MODELS: '1', CHROME: `127.0.0.1:${port + 2}`, ...more }, stdio: 'ignore' })
  helpers.push(child)
  return child
}

await start()
const owner = await Person.join()
const people = [owner]
/** People with the right to edit the designs of the first one. */
const gather = async (count) => {
  if (people.length >= count) return
  while (people.length < count) people.push(await Person.join())
  await stop()
  const tables = new DatabaseSync(`${folder}/designyard.db`)
  tables.prepare("INSERT OR IGNORE INTO members (workspace, user, role) SELECT ?, id, 'editor' FROM users").run(owner.workspace)
  tables.close()
  await start()
}
const design = async (count) => {
  const file = await newDesign(owner)
  await fill(owner, file, count)
  return file
}

const parts = {
  async people() {
    await gather(200)
    for (const count of [2, 10, 25, 50, 100, 200]) {
      const file = await design(200)
      const got = await together([{ file, people: people.slice(0, count) }])
      say(`${count} people in one design`, got)
      if (got.late > MOST_MS) break
    }
    for (const count of [10, 25, 50, 100]) {
      const groups = []
      for (let i = 0; i < count; i++) groups.push({ file: await design(200), people: people.slice(i * 2, i * 2 + 2) })
      const got = await together(groups)
      say(`${count} designs with 2 people each`, got)
      if (got.late > MOST_MS) break
    }
  },
  async crowd() {
    for (const [count, at] of [[5, 5], [50, 5], [500, 5]]) {
      await gather(count)
      for (const drawing of [1, 2]) {
        const groups = []
        for (let i = 0; i < count / at; i++) groups.push({ file: await design(200), people: people.slice(i * at, i * at + at), drawing: i % 2 === 0 ? drawing : 0 })
        const got = await together(groups)
        const active = groups.reduce((sum, g) => sum + g.drawing, 0)
        say(`${count} people with ${count / at} open designs, ${active} of them draw, server ${megabytes()} MB`, got)
      }
    }
  },
  async agents() {
    await gather(20)
    await new Promise((done) => model.listen(port + 1, '127.0.0.1', done))
    const chosen = await owner.call('POST', `/api/workspaces/${owner.workspace}/models`, { kind: 'openai', name: 'Load', address: `http://127.0.0.1:${port + 1}/v1`, key: 'sk-x', model: 'pretend', vision: true })
    const chrome = process.env.CHROME_BIN
    if (chrome) {
      help(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-features=IsolateSandboxedIframes', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', `--remote-debugging-port=${port + 2}`, `--user-data-dir=${folder}/chrome`, '--no-first-run', 'about:blank'])
      help('sh', ['-c', `ulimit -s 65520; exec ${bin}/worker quick`])
    }
    const chats = []
    for (const count of [2, 8, 16]) {
      while (chats.length < count) chats.push(help('sh', ['-c', `ulimit -s 65520; exec ${bin}/worker chat`]))
      const files = []
      for (let i = 0; i < count; i++) files.push(await design(200))
      const file = await design(200)
      const took = []
      let most = 0
      const work = async (id, i) => {
        const p = people[i + 3]
        const begin = performance.now()
        await p.call('POST', `/api/files/${id}/chat`, { text: 'Draw', model: chosen.id })
        let chat
        do {
          await wait(100)
          chat = await p.call('GET', `/api/files/${id}/chat`)
        } while (chat.run)
        assert.ok(!chat.messages.at(-1).parts.includes('trouble'), chat.messages.at(-1).parts.slice(-300))
        took.push(performance.now() - begin)
      }
      const got = await together([{ file, people: people.slice(1, 3) }], async () => {
        const watch = setInterval(() => { most = Math.max(most, ...chats.map((c) => megabytes(c))) }, 200)
        await Promise.all(files.map(work))
        clearInterval(watch)
      }, 600)
      const speaks = share(files.map((id) => spoken.get(id)), 0.5)
      say(`${count} agents at once, each done after ${inMs(share(took, 0.5))} (${inMs(share(took, 1))} at most) of which the model spoke for ${inMs(speaks)}, ${most} MB for a worker; 2 people beside them`, got)
    }
  },
  async large() {
    await gather(3)
    const [file, large] = [await design(200), await newDesign(owner)]
    let long = 0
    const alone = await together([{ file, people: people.slice(1, 3) }], async () => {
      const begin = performance.now()
      await owner.call('POST', `/api/files/${large}/changes`, { tag: 'large', ops: layers(50_000) })
      long = performance.now() - begin
    })
    say(`2 people, while somebody adds 50,000 layers to another design in ${inMs(long)}`, alone)
  },
  async memory() {
    for (const count of [1000, 10_000, 50_000]) {
      const files = []
      for (let i = 0; i < 5; i++) files.push(await design(count))
      await stop()
      await start()
      const before = megabytes()
      for (const id of files) await owner.call('GET', `/api/files/${id}`)
      console.log(`an open design with ${count} layers: ${((megabytes() - before) / files.length).toFixed(1)} MB (${before} MB without any)`)
    }
  },
  async start() {
    const file = await design(200)
    await stop()
    const kept = new DatabaseSync(`${folder}/designyard.db`)
    const insert = kept.prepare("INSERT INTO versions (id, file, name, author, doc, at) VALUES (?, ?, 'Load', '', ?, 0)")
    const doc = 'x'.repeat(1_000_000)
    kept.exec('BEGIN')
    for (let i = 0; i < gigabytes * 1000; i++) insert.run(`load-${i}`, file, doc)
    kept.exec('COMMIT')
    kept.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    kept.close()
    const size = (statSync(`${folder}/designyard.db`).size / 1e9).toFixed(1)
    const times = []
    for (let i = 0; i < 3; i++) {
      times.push(await start())
      await stop()
    }
    console.log(`a start with a database of ${size} GB: ${times.map(inMs).join(', ')}`)
  },
}

try {
  console.log(`${cpus().length} threads of ${cpus()[0].model}, ${CHANGES_A_SECOND} changes a second from each person who draws`)
  for (const [name, measure] of Object.entries(parts)) if (chosen.length === 0 || chosen.includes(name)) await measure()
} finally {
  model.close()
  for (const child of helpers) child.kill('SIGKILL')
  server?.kill('SIGKILL')
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
}
