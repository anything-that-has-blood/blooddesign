// Goes through a usual day with a design in Git: a real repository, a real server and a second clone. It starts a server of its own
// from bin/ on a port of its own, with a new data folder: node tools/try/sync.mjs (takes bin/server and bin/blooddesign)
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const bin = resolve(process.env.BIN ?? join(import.meta.dirname, '../../bin'))
const port = Number(process.env.PORT ?? 8096)
const home = `http://localhost:${port}`
const at = realpathSync(mkdtempSync(join(tmpdir(), 'blooddesign-sync-')))
const [app, other, hub] = ['app', 'other', 'hub.git'].map((name) => join(at, name))
// The Git settings and the login of this computer stay out of it, and it learns nothing.
const env = { PATH: process.env.PATH, HOME: at, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CEILING_DIRECTORIES: at, BLOODDESIGN_ADDRESS: home }
const running = new Set()
const start = (program, args, more = {}) => {
  const child = spawn(program, args, { env, stdio: ['ignore', 'pipe', 'pipe'], ...more })
  child.said = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (child.said += part))
  running.add(child)
  child.on('exit', () => running.delete(child))
  return child
}
const stop = (child, signal = 'SIGTERM') =>
  new Promise((done) => {
    if (!running.has(child)) return done()
    child.on('exit', done)
    child.kill(signal)
  })
const git = (folder, ...args) => execFileSync('git', args, { cwd: folder, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const run = (folder, args, input = '') => spawnSync(join(bin, 'blooddesign'), args, { cwd: folder, env, encoding: 'utf8', input })
const blooddesign = (folder, ...args) => {
  const got = run(folder, args)
  assert.equal(got.status, 0, `blooddesign ${args.join(' ')}: ${got.stderr}`)
  return got.stdout.trim()
}
const until = async (what, is, ms = 20_000) => {
  const end = Date.now() + ms
  for (;;) {
    if (await is()) return
    if (Date.now() > end) throw new Error(`This did not happen: ${what}`)
    await new Promise((go) => setTimeout(go, 200))
  }
}
const read = (folder, path) => readFileSync(join(folder, 'design', path), 'utf8')
const change = (folder, path, old, now) => {
  const text = read(folder, path)
  assert.ok(text.includes(old), `${old} is in ${path}`)
  writeFileSync(join(folder, 'design', path), text.replace(old, now))
}
const design = async (id) => JSON.parse((await (await fetch(`${home}/folder/${id}`)).json()).doc)
const texts = async (id) => (await design(id)).nodes.filter((n) => n.kind === 'text').map((n) => n.text).sort()
const watch = async (folder, branch) => {
  const child = start(join(bin, 'blooddesign'), ['sync', '--watch'], { cwd: folder })
  await until(`the watch of ${branch} begins`, () => child.said.includes('in step'))
  return child
}
const step = async (name, go) => {
  await go()
  console.log(`${name}: ok`)
}
const setUp = (folder) => {
  for (const [key, value] of [['user.name', 'Try'], ['user.email', 'try@example.com'], ['commit.gpgsign', 'false'], ['merge.blooddesign.driver', `'${join(bin, 'blooddesign')}' merge-file %O %A %B %P`]]) git(folder, 'config', key, value)
}
const commit = (folder, words) => {
  git(folder, 'add', '-A')
  git(folder, 'commit', '-qm', words)
}
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const draw = (id, html) => {
  const got = run(at, ['draw', id], html)
  assert.equal(got.status, 0, got.stderr)
}

try {
  const server = start(join(bin, 'server'), ['--local', String(port)], { env: { ...env, ORIGIN: home, DATA: join(at, 'data'), PAGE: resolve('web/dist'), WORKER_KEY: 'w'.repeat(40), SECRET: 's'.repeat(40) } })
  await until('the server begins', async () => running.has(server) && (await fetch(`${home}/health`).catch(() => undefined))?.ok)
  let id
  let sync

  await step('a design goes to a folder of a repository', async () => {
    mkdirSync(app)
    git(app, 'init', '-q', '-b', 'main')
    setUp(app)
    writeFileSync(join(app, 'main.js'), 'console.log(1)\n')
    id = blooddesign(app, 'new', 'Ferry').split('/').pop()
    const { src } = await (await fetch(`${home}/folder/${id}/assets`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Dot', data: DOT }) })).json()
    draw(id, `<div data-name="Pay" style="width:390px;padding:16px"><p>Total</p><p>24.00</p><img src="${src}" style="width:40px"></div>`)
    draw(id, '<div data-name="Map" style="width:390px;padding:16px"><p>Harbour</p><p>Pier</p><p>Island</p></div>')
    blooddesign(app, 'link', `${home}/d/${id}`, 'design')
    assert.deepEqual(readdirSync(join(app, 'design/screens')).sort(), ['map.json', 'pay.json'])
    assert.equal(readdirSync(join(app, 'design/assets')).length, 1)
    commit(app, 'A design')
    assert.ok(!git(app, 'ls-files').includes('.blooddesign'))
    blooddesign(app, 'sync')
    assert.equal(git(app, 'status', '--porcelain'), '')
  })

  await step('on a branch, what somebody draws goes to the files, and what somebody writes goes to the design', async () => {
    const heard = []
    const line = new AbortController()
    const events = await fetch(`${home}/api/files/${id}/events`, { signal: line.signal })
    const reading = (async () => {
      for await (const part of events.body) heard.push(Buffer.from(part).toString())
    })().catch(() => {})
    git(app, 'switch', '-qc', 'new-checkout')
    sync = await watch(app, 'new-checkout')
    await until('the editor hears of the folder', () => /event: folder\ndata: .*"name":"app\/design","branch":"new-checkout"/.test(heard.join('')))
    line.abort()
    await reading
    draw(id, '<div data-name="Seats" style="width:390px"><p>Window</p></div>')
    await until('the screen is in the folder', () => existsSync(join(app, 'design/screens/seats.json')) && read(app, 'design.json').includes('screens/seats.json'))
    change(app, 'screens/pay.json', '24.00', '30.00')
    await until('the text is in the design', async () => (await texts(id)).includes('30.00'))
    writeFileSync(join(app, 'main.js'), 'console.log(2)\n')
    await until('all is quiet', () => sync.said.includes('To the design'))
    commit(app, 'A new checkout')
    const { stdout } = run(app, ['sync', '--help'])
    assert.match(stdout, /--watch/)
  })

  await step('another branch changes the canvas, and back', async () => {
    git(app, 'switch', '-q', 'main')
    await until('the design is that of main', async () => !(await texts(id)).includes('Window') && (await texts(id)).includes('24.00'))
    git(app, 'switch', '-q', 'new-checkout')
    await until('the design is that of the branch', async () => (await texts(id)).includes('Window') && (await texts(id)).includes('30.00'))
    await new Promise((go) => setTimeout(go, 3000))
    assert.equal(git(app, 'status', '--porcelain'), '')
    const versions = await (await fetch(`${home}/api/files/${id}/versions`)).json()
    assert.ok(versions.some((v) => v.name === 'Before a change from a folder'))
    git(app, 'switch', '-q', 'main')
    git(app, 'merge', '-q', '--no-edit', 'new-checkout')
    await until('main has the new checkout', async () => (await texts(id)).includes('Window'))
  })

  await step('a second clone has a design of its own', async () => {
    execFileSync('git', ['clone', '-q', '--bare', app, hub], { env })
    git(app, 'remote', 'add', 'origin', hub)
    git(app, 'fetch', '-q')
    git(app, 'branch', '-q', '-u', 'origin/main')
    execFileSync('git', ['clone', '-q', hub, other], { env })
    setUp(other)
    assert.match(run(other, ['sync', 'design']).stderr, /blooddesign link/)
    const second = blooddesign(other, 'link', 'design').match(/\/d\/(\S+)/)[1]
    assert.notEqual(second, id)
    assert.deepEqual(await texts(second), await texts(id))
    assert.equal(git(other, 'status', '--porcelain'), '')
    const image = (await design(second)).nodes.find((n) => n.kind === 'image')
    assert.ok((await fetch(`${home}${image.src}`)).ok)
    draw(second, '<div data-name="Tickets" style="width:390px"><p>Return</p></div>')
    blooddesign(other, 'sync')
    change(other, 'screens/pay.json', 'Total', 'To pay')
    blooddesign(other, 'sync')
    assert.ok((await texts(second)).includes('To pay'))
    commit(other, 'Tickets')
    git(other, 'push', '-q')
  })

  await step('both work, and Git brings them together', async () => {
    change(app, 'screens/pay.json', '30.00', '32.00')
    draw(id, '<div data-name="Profile" style="width:390px"><p>Name</p></div>')
    await until('the screen is there', () => existsSync(join(app, 'design/screens/profile.json')))
    await until('the text is there', async () => (await texts(id)).includes('32.00'))
    commit(app, 'A profile')
    git(app, 'pull', '-q', '--no-rebase', '--no-edit')
    await until('the design has all of it', async () => {
      const all = await texts(id)
      return ['To pay', '32.00', 'Return', 'Name', 'Window'].every((t) => all.includes(t))
    })
    assert.equal(git(app, 'status', '--porcelain'), '')
  })

  await step('a merge that is not done, and a watch that ends at a bad moment, lose nothing', async () => {
    git(app, 'switch', '-qc', 'left')
    change(app, 'screens/map.json', 'Harbour', 'Port')
    commit(app, 'Left')
    git(app, 'switch', '-q', 'main')
    change(app, 'screens/map.json', 'Harbour', 'Dock')
    commit(app, 'Right')
    await until('the design says Dock', async () => (await texts(id)).includes('Dock'))
    assert.notEqual(spawnSync('git', ['merge', '--no-edit', 'left'], { cwd: app, env }).status, 0)
    await until('the watch waits', () => sync.said.includes('in the middle of a merge'))
    change(app, 'screens/map.json', 'Dock', 'Harbour and port')
    git(app, 'add', '-A')
    git(app, 'commit', '-q', '--no-edit')
    await until('the design has what was decided', async () => (await texts(id)).includes('Harbour and port'))
    for (let i = 0; i < 4; i++) {
      change(app, 'screens/map.json', '"text": "Pier', `"text": "Pier ${i}`)
      draw(id, `<div data-name="Extra ${i}" style="width:390px"><p>Extra ${i}</p></div>`)
      await new Promise((go) => setTimeout(go, 1500 + i * 250))
      await stop(sync, 'SIGKILL')
      sync = await watch(app, 'main')
    }
    await until('everything is on both sides', async () => {
      const all = await texts(id)
      return [0, 1, 2, 3].every((i) => all.includes(`Extra ${i}`) && existsSync(join(app, `design/screens/extra-${i}.json`))) && all.includes('Pier 3 2 1 0')
    })
  })

  await step('a conflict is named, and somebody decides', async () => {
    await stop(sync)
    blooddesign(app, 'sync')
    const { nodes } = await design(id)
    const pay = nodes.find((n) => n.text === 'To pay')
    change(app, 'screens/pay.json', 'To pay', 'Sum')
    const asked = await fetch(`${home}/folder/${id}`).then((r) => r.json())
    await fetch(`${home}/folder/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ base: asked.seq, ops: [{ op: 'set', id: pay.id, key: 'text', value: 'Price' }] }) })
    const got = run(app, ['sync'])
    assert.equal(got.status, 1)
    assert.match(got.stderr, /the folder has "Sum", and the design has "Price"/)
    assert.ok((await texts(id)).includes('Price') && read(app, 'screens/pay.json').includes('Sum'))
    blooddesign(app, 'sync', '--take', 'folder')
    assert.ok((await texts(id)).includes('Sum'))
  })

  await step('a folder that lost most of it is not taken', async () => {
    const before = await design(id)
    for (const name of readdirSync(join(app, 'design/screens'))) rmSync(join(app, 'design/screens', name))
    assert.match(run(app, ['sync']).stderr, /This file is missing/)
    const sheet = JSON.parse(read(app, 'design.json'))
    writeFileSync(join(app, 'design/design.json'), JSON.stringify({ ...sheet, pages: [{ id: 'page1', name: 'Page 1' }] }))
    assert.match(run(app, ['sync']).stderr, /blooddesign sync --yes/)
    assert.deepEqual(await design(id), before)
  })
} catch (e) {
  for (const child of running) console.error(child.spawnfile.split('/').pop(), child.said.slice(-2000))
  throw e
} finally {
  for (const child of [...running]) await stop(child)
  rmSync(at, { recursive: true, force: true })
}
