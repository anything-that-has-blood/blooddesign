// Installs `blooddesign serve` as a service of this computer, as HOSTING.md says: node tools/try/service.mjs PROGRAM
// It writes into the system and starts a service, so it runs only on a computer of the CI, which nobody uses after it.
// With PICTURE=1 there has to be a Chrome, and a picture has to come.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'

assert.ok(process.env.CI, 'This installs a service. It runs only on a computer of the CI.')
const home = 'http://localhost:8080'
const mac = process.platform === 'darwin'
const run = (program, ...words) => execFileSync(program, words, { encoding: 'utf8', input: '\n'.repeat(30) })
const root = (...words) => run('sudo', ...words)
const program = mac ? `${homedir()}/.local/bin/blooddesign` : '/usr/local/bin/blooddesign'
const blooddesign = (...words) => (mac ? run(program, ...words) : root(program, ...words))
const agent = 'io.github.anything-that-has-blood.blooddesign'
const domain = `gui/${process.getuid()}`

const service = mac
  ? {
      put: () => run('sh', '-c', `mkdir -p "$(dirname '${program}')" && install -m 755 '${process.argv[2]}' '${program}'`),
      start: () => run('launchctl', 'bootstrap', domain, `${homedir()}/Library/LaunchAgents/${agent}.plist`),
      stop: () => run('launchctl', 'bootout', `${domain}/${agent}`),
      pid: () => run('launchctl', 'print', `${domain}/${agent}`).match(/^\s*pid = (\d+)$/m)?.[1],
      log: () => run('cat', `${homedir()}/Library/Logs/blooddesign.log`),
      kill: (pid) => run('kill', '-9', pid),
    }
  : {
      put: () => root('install', '-m', '755', process.argv[2], program),
      start: () => root('sh', '-c', 'systemctl daemon-reload && systemctl enable --now blooddesign'),
      stop: () => root('systemctl', 'stop', 'blooddesign'),
      pid: () => run('systemctl', 'show', 'blooddesign', '-p', 'MainPID', '--value').trim(),
      log: () => root('journalctl', '-u', 'blooddesign', '-o', 'cat', '--no-pager'),
      kill: (pid) => root('kill', '-9', pid),
    }

const step = async (name, act) => {
  await act()
  console.log(`${name}: ok`)
}
const until = async (ask, what) => {
  for (let i = 0; i < 300; i++) {
    const got = await Promise.resolve().then(ask).catch(() => undefined)
    if (got) return got
    await new Promise((done) => setTimeout(done, 200))
  }
  assert.fail(what)
}
const answers = async () => (await fetch(`${home}/health`)).ok
const isGone = () => fetch(`${home}/health`).then(() => false, () => true)

let cookie = ''
let csrf = ''
const call = async (method, path, body) => {
  const res = await fetch(home + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf }, body: body && JSON.stringify(body) })
  cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
  const got = await res.json()
  assert.ok(res.ok, `${path}: ${res.status} ${JSON.stringify(got)}`)
  csrf = got.csrf ?? csrf
  return got
}

try {
  await step('the settings and the service are written', () => {
    service.put()
    blooddesign('serve', 'init')
    assert.match(blooddesign('serve', 'install', '--write'), /is there\. Start it/)
  })

  await step('it starts, and its log has the link for the first account', async () => {
    service.start()
    await until(answers, 'it does not answer')
    const [, link] = await until(() => service.log().match(/\/welcome\/(\w+)/), 'no link for the first account')
    await call('POST', `/api/welcome/${link}`, { email: 'ada@yard.test', name: 'Ada', password: 'a ferry at night' })
    assert.match(blooddesign('serve', 'status'), /ada@yard\.test/)
  })

  const [space] = await call('GET', '/api/workspaces')
  const { id: file } = await call('POST', `/api/workspaces/${space.id}/files`, { name: 'Ferry' })
  await call('POST', `/api/files/${file}/changes`, { tag: 't', ops: [{ op: 'add', node: { id: 'card', parent: 'page1', name: 'Card', style: { width: '300px', height: '200px', 'background-color': '#e33' } } }] })
  if (process.env.PICTURE === '1')
    await step('a picture comes', async () => {
      const { data, error } = await call('POST', `/api/files/${file}/export`, { node: 'card', format: 'png', scale: 1 })
      assert.ok(data, error)
      assert.equal(Buffer.from(data, 'base64').toString('latin1', 1, 4), 'PNG')
    })

  await step('after a crash it starts again, with its designs', async () => {
    const before = service.pid()
    service.kill(before)
    await until(async () => ![undefined, '0', before].includes(service.pid()) && (await answers()), 'it does not start again')
    assert.match(JSON.stringify(await call('GET', `/api/files/${file}`)), /Card/)
  })

  await step('a stop ends all of it, and it starts once more', async () => {
    service.stop()
    await until(isGone, 'it does not stop')
    await until(() => run('sh', '-c', 'ps -eo args | grep -c "[/]blooddesign/.*/\\(server\\|worker\\)" || true').trim() === '0', 'some of its programs go on')
    if (!mac) assert.equal(run('systemctl', 'show', 'blooddesign', '-p', 'Result', '--value').trim(), 'success')
    service.start()
    await until(answers, 'it does not answer')
    assert.match(JSON.stringify(await call('GET', `/api/files/${file}`)), /Card/)
    service.stop()
  })
  console.log('ok')
} catch (error) {
  console.error(error)
  console.error(service.log().split('\n').slice(-60).join('\n'))
  process.exit(1)
}
