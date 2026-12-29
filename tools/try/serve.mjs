// Runs `blooddesign serve` as people do on their own server: wrong settings, the first account in a browser, mail over SMTP with
// this script as the mail server, pictures, a stop while an agent works, a backup, and the designs of `blooddesign local`.
// It takes bin/blooddesign, or the program that BLOODDESIGN names. CHROME_BIN names the browser. With BEFORE, the program of an older
// release makes the designs that `serve` then takes over, so that an update is tried too.
import assert from 'node:assert/strict'
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createServer as listen } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createSecureContext, TLSSocket } from 'node:tls'
import { chromium } from 'playwright-core'

const program = resolve(process.env.BLOODDESIGN ?? 'bin/blooddesign')
const kept = ['.cache', 'Library/Caches'].map((at) => `${process.env.HOME}/${at}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const chrome = process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => existsSync(path))
const folder = mkdtempSync(`${tmpdir()}/blooddesign-serve-`)
const [port, mailPort, modelPort] = [8391, 8392, 8393]
const home = `http://localhost:${port}`
const env = { PATH: process.env.PATH, HOME: `${folder}/home`, CHROME_BIN: chrome, CHROME_SANDBOX: process.env.CHROME_SANDBOX ?? '1' }
const running = new Set()

const step = async (name, run) => {
  await run()
  console.log(`${name}: ok`)
}
const until = async (ask, what, tries = 150) => {
  for (let i = 0; i < tries; i++) {
    const got = await Promise.resolve(ask()).catch(() => undefined)
    if (got) return got
    await new Promise((done) => setTimeout(done, 200))
  }
  assert.fail(what)
}
/** Runs a command to its end. */
const command = (words, more = {}) =>
  new Promise((done) => execFile(program, words, { env: { ...env, ...more } }, (error, stdout, stderr) => done({ status: error ? error.code : 0, said: stdout + stderr })))
const works = async (words, more) => {
  const got = await command(words, more)
  assert.equal(got.status, 0, `${words.join(' ')}: ${got.said}`)
  return got.said
}
/** Starts a service, and waits until it answers. */
const start = async (words, by = program) => {
  const child = spawn(by, words, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  running.add(child)
  const service = { child, said: '' }
  for (const out of [child.stdout, child.stderr]) out.setEncoding('utf8').on('data', (text) => (service.said += text))
  child.on('exit', (code) => {
    service.code = code
    running.delete(child)
  })
  await until(async () => (await fetch(`${home}/health`)).ok, 'the service does not answer').catch((error) => {
    throw new Error(`${error.message}\n${service.said}`)
  })
  return service
}
const stop = async (service) => {
  service.child.kill('SIGTERM')
  await until(() => service.code !== undefined, 'it does not stop')
  assert.equal(service.code, 0, service.said)
}
/** Somebody who talks to the service. */
const visitor = () => {
  let cookie = ''
  let csrf = ''
  const call = async (method, path, body) => {
    const res = await fetch(home + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf }, body: body && JSON.stringify(body) })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const text = await res.text()
    const got = { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text }
    csrf = got.body.csrf ?? csrf
    return got
  }
  return call
}

// The mail server takes mail only from who logs in, and only after STARTTLS.
// The openssl of a Mac would name no curve and sign with SHA-1.
const curve = ['-sha256', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-pkeyopt', 'ec_param_enc:named_curve', '-nodes']
const openssl = (...words) => execFileSync('openssl', words, { cwd: folder, stdio: 'ignore' })
openssl('req', '-x509', ...curve, '-days', '2', '-subj', '/CN=Yard', '-addext', 'basicConstraints=critical,CA:TRUE', '-keyout', 'ca.key', '-out', 'ca.pem')
openssl('req', ...curve, '-subj', '/CN=localhost', '-keyout', 'key.pem', '-out', 'asked.pem')
writeFileSync(`${folder}/names`, 'subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\n')
openssl('x509', '-req', '-sha256', '-in', 'asked.pem', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', 'names', '-out', 'cert.pem')
const secureContext = createSecureContext({ key: readFileSync(`${folder}/key.pem`), cert: readFileSync(`${folder}/cert.pem`) })
const mails = []
let refuses = false
const talk = (socket, safe) => {
  let heard = ''
  let letter
  let known = false
  const say = (text) => socket.write(`${text}\r\n`)
  socket.on('error', () => {})
  socket.setEncoding('utf8')
  const hear = (text) => {
    heard += text
    while (heard.includes('\r\n')) {
      const at = heard.indexOf('\r\n')
      const line = heard.slice(0, at)
      heard = heard.slice(at + 2)
      if (letter) {
        if (line !== '.') letter.lines.push(line)
        else {
          const [head, body] = letter.lines.join('\n').split('\n\n')
          mails.push({ head, text: Buffer.from(body, 'base64').toString() })
          letter = undefined
          say('250 taken')
        }
      } else if (/^EHLO /i.test(line)) say(`250-localhost\r\n250 ${safe ? 'AUTH PLAIN LOGIN' : 'STARTTLS'}`)
      else if (line === 'STARTTLS') {
        socket.removeListener('data', hear)
        socket.write('220 go on\r\n')
        talk(new TLSSocket(socket, { isServer: true, secureContext }), true)
        return
      } else if (line.startsWith('AUTH PLAIN ')) {
        known = Buffer.from(line.slice(11), 'base64').toString() === '\0ada@yard.test\0pass:word'
        say(known ? '235 welcome' : '535 no')
      } else if (/^MAIL FROM/.test(line)) say(!known ? '530 log in first' : refuses ? '451 come back later' : '250 ok')
      else if (/^RCPT TO/.test(line)) say('250 ok')
      else if (line === 'DATA') {
        letter = { lines: [] }
        say('354 go on')
      } else if (line === 'QUIT') {
        say('221 bye')
        socket.end()
      } else say('250 ok')
    }
  }
  socket.on('data', hear)
  if (!safe) say('220 localhost')
}
const post = listen((socket) => talk(socket, false)).listen(mailPort, '127.0.0.1')

// A model that thinks until the service stops.
let thinks = false
const model = createServer((req, res) => {
  req.resume()
  thinks = true
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  res.write('data: {"choices":[{"delta":{"content":"I think about it. "}}]}\n\n')
}).listen(modelPort, '127.0.0.1')

const settings = `${folder}/serve.env`
const base = { ORIGIN: home, PORT: port, DATA: `${folder}/data`, LOCAL_MODELS: 1, SMTP: `smtp://ada%40yard.test:pass%3Aword@localhost:${mailPort}`, SMTP_CA: `${folder}/ca.pem`, MAIL_FROM: 'blooddesign <hello@yard.test>' }
const write = (more = {}) =>
  writeFileSync(settings, Object.entries({ ...base, ...more }).map(([name, value]) => `${name}=${/[ <]/.test(value) ? `"${value}"` : value}\n`).join(''), { mode: 0o600 })
const serve = ['serve', '--env', settings]
mkdirSync(env.HOME)
let browser

try {
  await step('wrong settings start nothing, and say what is wrong', async () => {
    for (const [wrong, words] of [
      [{ ORIGIN: 'http://192.168.1.4:8080' }, /ORIGIN needs https/],
      [{ SIGNUP_ALOW: '*' }, /Do you mean SIGNUP_ALLOW/],
      [{ PORT: 'x' }, /PORT is a number/],
      [{ SMTP: 'mail.example.com' }, /SMTP is an address/],
      [{ PROXY: 'nginx' }, /PROXY is cloudflare/],
      [{ SECRET: 'short' }, /SECRET needs/],
      [{ WORKER_KEY: 'x' }, /made by blooddesign itself/],
    ]) {
      write(wrong)
      for (const words_of of [serve, [...serve, '--check']]) {
        const { status, said } = await command(words_of)
        assert.equal(status, 1, said)
        assert.match(said, words)
      }
    }
    assert.ok(!existsSync(base.DATA))
    // What belongs to `local` never opens `serve` without a login.
    write()
    assert.match((await command(['serve', 'status', '--env', settings])).said, /No service has run/)
    assert.equal((await command(['local', '--host', '0.0.0.0'])).status, 1)
  })

  await step('the check shows no secret, starts Chrome and sends a mail', async () => {
    const said = await works([...serve, '--check', '--mail', 'ada@yard.test'])
    assert.ok(!said.includes('pass%3Aword') && !said.includes('pass:word') && !said.includes('ada%40'), said)
    assert.ok(!said.includes('does not start'), said)
    assert.match(said, /Mail +over localhost/)
  })
  await until(() => mails.length === 1, 'no mail came')
  assert.match(mails[0].head, /^To: ada@yard\.test\nSubject: Mail works$/m)
  assert.match(mails[0].text, /^This mail comes from your blooddesign/)

  let service = await start(serve)
  const [, first] = await until(() => service.said.match(/(http:\/\/localhost:\d+\/welcome\/\w+)/), 'no link for the first account')
  assert.equal(statSync(`${base.DATA}/control`).mode & 0o077, 0)
  assert.equal(statSync(base.DATA).mode & 0o077, 0)

  const ada = visitor()
  await step('the first account is made in a browser and runs the service', async () => {
    browser = await chromium.launch({ executablePath: chrome })
    const page = await browser.newPage()
    page.setDefaultTimeout(15000)
    const troubles = []
    page.on('pageerror', (error) => troubles.push(error.message))
    await page.goto(first)
    await page.getByRole('heading', { name: 'Make the first account' }).waitFor()
    await page.getByLabel('Email').fill('ada@yard.test')
    await page.getByLabel('Name').fill('Ada')
    await page.locator('form button').last().click()
    await page.waitForURL(/\/w\//)
    await page.goto(page.url().replace(/(\/w\/\w+).*/, '$1/server'))
    await page.getByRole('heading', { name: 'This server' }).waitFor()
    await page.getByLabel('Email').fill('eve@yard.test')
    await page.getByRole('button', { name: 'Make a link for an account' }).click()
    await page.getByText(/eve@yard\.test can make an account/).waitFor()
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/serve-page.png` })
    assert.deepEqual(troubles, [])
    assert.equal((await visitor()('GET', first.slice(home.length).replace('/welcome', '/api/welcome'))).status, 404, 'the link works once')
  })

  await step('a mail with a link lets the first account in on another computer', async () => {
    refuses = true
    assert.equal((await ada('POST', '/api/link', { email: 'ada@yard.test', name: '', next: '/' })).status, 200)
    await until(async () => /tried again/.test(await works(['serve', 'status', '--env', settings])), 'a mail that did not arrive is not shown')
    refuses = false
    assert.equal((await ada('POST', '/api/link', { email: 'ada@yard.test', name: '', next: '/' })).status, 200)
    const mail = await until(() => mails.length > 1 && mails.at(-1), 'no mail came')
    const [, secret] = mail.text.match(/\/enter\/([a-z0-9]+)/)
    assert.equal((await ada('POST', '/api/enter', { secret })).body.operator, true)
  })

  const space = (await ada('GET', '/api/workspaces')).body[0].id
  const { id: file } = (await ada('POST', `/api/workspaces/${space}/files`, { name: 'Ferry' })).body
  await ada('POST', `/api/files/${file}/changes`, { tag: 't', ops: [{ op: 'add', node: { id: 'card', parent: 'page1', name: 'Card', style: { width: '300px', height: '200px', 'background-color': '#e33' } } }] })
  await step('a picture comes, and Chrome opens no port', async () => {
    for (const format of ['png', 'pdf']) {
      const { body } = await ada('POST', `/api/files/${file}/export`, { node: 'card', format, scale: 1 })
      assert.ok(body.data, JSON.stringify(body))
      assert.ok(Buffer.from(body.data, 'base64').toString('latin1', 0, 8).includes(format.toUpperCase()))
    }
    const { stdout } = spawnSync('ps', ['-eo', 'args'], { encoding: 'utf8' })
    const mine = stdout.split('\n').filter((line) => line.includes(folder) && line.includes('--user-data-dir'))
    assert.ok(mine.length > 0 && mine.every((line) => !line.includes('--remote-debugging-port')), 'Chrome speaks over pipes')
  })

  await step('commands ask the service that runs', async () => {
    const link = (await works(['serve', 'invite', 'bob@yard.test', '--env', settings])).match(/\/welcome\/(\w+)/)[1]
    const bob = visitor()
    assert.equal((await bob('POST', `/api/welcome/${link}`, { email: 'bob@yard.test', name: 'Bob', password: '' })).status, 200)
    assert.equal((await bob('GET', '/api/server')).status, 404)
    assert.equal((await bob('GET', `/api/files/${file}`)).status, 404)
    await works(['serve', 'block', 'bob@yard.test', '--env', settings])
    assert.equal((await bob('GET', '/api/me')).body.user ?? null, null)
    assert.match(await works(['serve', 'status', '--env', settings]), /bob@yard\.test.+blocked/)
    assert.equal((await command(['serve', 'invite', 'bob@yard.test', '--env', settings])).status, 1)
  })

  await step('a stop ends quickly, and a run that it cut off says so', async () => {
    const { id } = (await ada('POST', `/api/workspaces/${space}/models`, { kind: 'openai', name: 'slow', address: `http://127.0.0.1:${modelPort}/v1`, key: 'sk-x', model: 'slow' })).body
    await ada('POST', `/api/files/${file}/chat`, { text: 'Draw', model: id })
    await until(() => thinks, 'the agent does not begin')
    const begin = performance.now()
    await stop(service)
    assert.ok(performance.now() - begin < 6000)
    service = await start(serve)
    const { body } = await ada('GET', `/api/files/${file}/chat`)
    assert.equal(body.run, null)
    assert.match(body.messages.at(-1).parts, /started again while the agent worked/)
  })

  const copy = `${folder}/copy.tar.gz`
  await step('a backup while it runs comes back in another folder', async () => {
    await works(['backup', copy, '--with-secret', '--env', settings])
    assert.equal(statSync(copy).mode & 0o077, 0)
    execFileSync('tar', ['-tzf', copy])
    assert.equal((await command(['restore', copy, '--env', settings])).status, 1, 'never over data that is there')
    await stop(service)
    write({ DATA: `${folder}/restored` })
    await works(['restore', copy, '--env', settings])
    service = await start(serve)
    assert.ok(!service.said.includes('/welcome/'))
    assert.match(JSON.stringify((await ada('GET', `/api/files/${file}`)).body), /Card/)
    assert.equal((await ada('GET', `/api/workspaces/${space}/models`)).body.length, 1)
    await stop(service)
  })

  // The program of an older release has none of this.
  await step('local has the same options and commands, for one person without an account', async () => {
    const data = `${folder}/alone`
    const one = ['--data', data, '--port', String(port)]
    assert.match((await command(['local', '--address', '0.0.0.0'])).said, /listens on this computer only/)
    assert.match((await command(['local', '--prot', '9000'])).said, /no option --prot/)
    assert.match((await command(['local', 'invite', 'bob@yard.test'])).said, /one user and no login/)
    assert.match((await command(['serve', '--host', 'a.test'])).said, /--host is for blooddesign local/)
    assert.match((await command(['local', 'status', ...one])).said, /No service has run/)
    assert.match(await works(['local', '--check', ...one]), /Login +none/)
    assert.match(await works(['local', 'install', ...one]), /blooddesign[^]*alone/)
    assert.ok(!existsSync(data))
    // Settings that belong to `serve` change nothing here, least of all who gets in.
    const alone = spawn(program, ['local', ...one], { env: { ...env, ADDRESS: '0.0.0.0', ORIGIN: 'https://design.test', SIGNUP_ALLOW: '*' }, stdio: 'ignore' })
    running.add(alone)
    alone.on('exit', () => running.delete(alone))
    const at = { BLOODDESIGN_ADDRESS: `http://127.0.0.1:${port}` }
    await until(async () => (await command(['list'], at)).status === 0, 'local does not answer')
    const me = (await visitor()('GET', '/api/me')).body
    assert.ok(me.local && !me.operator, JSON.stringify(me))
    assert.equal(spawnSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-H', 'Host: design.test', home], { encoding: 'utf8' }).stdout, '403')
    const id = (await works(['new', 'Boat'], at)).match(/\/d\/(\w+)/)[1]
    const status = await works(['local', 'status', ...one])
    assert.match(status, /1 with 1 designs/)
    assert.ok(!status.includes('Accounts') && !status.includes('installed'), status)
    assert.equal(statSync(`${data}/control`).mode & 0o077, 0)
    assert.match((await command(['local', ...one])).said, /in use/)
    await works(['backup', `${folder}/alone.tar.gz`, '--local', '--data', data])
    alone.kill('SIGTERM')
    await until(() => !running.has(alone), 'local does not stop')
    await works(['restore', `${folder}/alone.tar.gz`, '--local', '--data', `${folder}/again`])
    const again = await start(['local', '--port', String(port), '--data', `${folder}/again`])
    assert.match(await works(['list'], at), new RegExp(id))
    await stop(again)
  })

  await step('the first account gets the designs of blooddesign local', async () => {
    const local = await start(['local', '--port', String(port)], process.env.BEFORE && resolve(process.env.BEFORE))
    const at = { BLOODDESIGN_ADDRESS: `http://127.0.0.1:${port}` }
    await works(['new', 'Boat'], at)
    write({ DATA: `${folder}/taken` })
    // Version 0.2.0 did not hold its folder yet.
    if (!process.env.BEFORE) assert.equal((await command(['serve', 'copy-local', '--env', settings])).status, 1, 'not while local runs')
    await stop(local)
    await works(['serve', 'copy-local', '--env', settings])
    service = await start(serve)
    const [, link] = await until(() => service.said.match(/\/welcome\/(\w+)/), 'no link for the first account')
    const eve = visitor()
    assert.equal((await eve('GET', '/api/workspaces')).status, 401)
    await eve('POST', `/api/welcome/${link}`, { email: 'eve@yard.test', name: 'Eve', password: '' })
    const [mine] = (await eve('GET', '/api/workspaces')).body
    assert.match(JSON.stringify((await eve('GET', `/api/workspaces/${mine.id}/files`)).body), /Boat/)
    await stop(service)
  })

  await step('after a forced stop nothing keeps the port or the folder', async () => {
    const words = ['local', '--port', String(port), '--data', `${folder}/forced`]
    const forced = await start(words)
    forced.child.kill('SIGKILL')
    await until(async () => !(await fetch(`${home}/health`).then(() => true, () => false)), 'the server stays', 25)
    await stop(await start(words))
  })

  await step('a unit for systemd is shown, and nothing is written', async () => {
    if (process.platform === 'darwin') return assert.match(await works(['serve', 'install']), /<key>ProgramArguments/)
    const text = await works(['serve', 'install'])
    writeFileSync(`${folder}/blooddesign.service`, text.slice(0, text.indexOf('\nThis belongs into')))
    if (spawnSync('systemd-analyze', ['--version']).status === 0) execFileSync('systemd-analyze', ['verify', `${folder}/blooddesign.service`], { stdio: 'inherit' })
  })
  console.log('ok')
} finally {
  await browser?.close()
  for (const child of running) child.kill('SIGTERM')
  await until(() => running.size === 0, 'some programs do not stop').catch(() => {})
  post.close()
  model.closeAllConnections()
  model.close()
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
}
process.exit(0)
