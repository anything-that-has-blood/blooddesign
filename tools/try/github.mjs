// Connects a design with a repository, works on a branch, proposes it and follows the merge, with this script in the place of GitHub. The
// repository is a real one, which `git` keeps in a folder. It starts a server and a worker of its own from bin/, with new data, and a
// browser, which uses the page and takes the pictures of the pull requests. CHROME_BIN names that browser, and SHOTS a folder for pictures.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHmac, createVerify, generateKeyPairSync, randomUUID } from 'node:crypto'
import { globSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'

const folder = mkdtempSync(`${tmpdir()}/blooddesign-`)
const [port, far, eyes] = [8092, 9456, 9457]
const home = `http://localhost:${port}`
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } })

// ── The repository ──

const at = `${folder}/ferry.git`
const who = { GIT_AUTHOR_NAME: 'Dev', GIT_AUTHOR_EMAIL: 'dev@yard.test', GIT_COMMITTER_NAME: 'Dev', GIT_COMMITTER_EMAIL: 'dev@yard.test' }
const run = (args, input, env = {}) => execFileSync('git', ['--git-dir', at, ...args], { input, env: { PATH: process.env.PATH, ...who, ...env }, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1e9 })
const git = (...args) => run(args).toString().trim()
const maybe = (...args) => { try { return git(...args) } catch { return '' } }
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', at])

let index = 0
/** Makes a tree in the way that GitHub does: some entries on top of another tree. */
const tree = (base, entries) => {
  const env = { GIT_INDEX_FILE: `${folder}/index-${index++}`, GIT_WORK_TREE: folder }
  run(['read-tree', ...(base ? [base] : ['--empty'])], '', env)
  for (const { path, mode, type, content, sha } of entries) {
    const under = run(['ls-files', '-z', '--', path], '', env).toString().split('\0').filter(Boolean)
    if (under.length > 0) run(['update-index', '-z', '--force-remove', '--stdin'], under.join('\0'), env)
    if (sha === null) continue
    if (type === 'tree') run(['read-tree', `--prefix=${path}/`, sha], '', env)
    else run(['update-index', '--add', '--cacheinfo', `${mode},${content === undefined ? sha : run(['hash-object', '-w', '--stdin'], content).toString().trim()},${path}`], '', env)
  }
  return run(['write-tree'], '', env).toString().trim()
}
const commit = (base, message, ...parents) => run(['commit-tree', base, ...parents.flatMap((p) => ['-p', p])], message).toString().trim()
/** Somebody pushes a commit with some files. */
const push = (branch, message, files) => {
  const tip = maybe('rev-parse', '--verify', `refs/heads/${branch}`)
  const made = commit(tree(tip && `${tip}^{tree}`, Object.entries(files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content }))), message, ...(tip ? [tip] : []))
  git('update-ref', `refs/heads/${branch}`, made)
  return made
}
const file = (branch, path) => maybe('show', `${branch}:${path}`)
const files = (branch) => git('ls-tree', '-r', '--name-only', branch).split('\n')
push('main', 'The app', { 'README.md': 'A ferry\n', 'src/app.ts': 'export {}\n' })

// ── GitHub ──

const asked = []
const pulls = []
let installed = true
const repo = (id, name, push) => ({ id, full_name: name, default_branch: 'main', private: true, permissions: { pull: true, push } })
const right = (headers, token) => assert.equal(headers.authorization, `Bearer ${token}`)
const listed = (sha, deep) => git('ls-tree', '-l', ...(deep ? ['-r', '-t'] : []), sha).split('\n').filter(Boolean).map((line) => {
  const [, mode, type, hash, size, path] = line.match(/^(\d+) (\w+) (\w+) +(\S+)\t(.*)$/)
  return { path, mode, type, sha: hash, ...(size === '-' ? {} : { size: Number(size) }) }
})
let is_answer_lost = false
const routes = [
  ['POST /login/oauth/access_token', ({ form }) => (assert.deepEqual([form.client_id, form.client_secret, form.redirect_uri], ['Iv1.app', 'app-secret', `${home}/with/repositories`]), form.code === 'good' ? { access_token: 'of-ada', token_type: 'bearer' } : { error: 'bad_verification_code' })],
  ['GET /user/installations', ({ headers }) => (right(headers, 'of-ada'), { total_count: 1, installations: [{ id: 7 }] })],
  ['GET /user/installations/7/repositories', ({ headers }) => (right(headers, 'of-ada'), { total_count: 2, repositories: [repo(70, 'acme/ferry', true), repo(71, 'acme/handbook', false)] })],
  ['DELETE /applications/Iv1.app/token', ({ headers, body }) => (assert.equal(headers.authorization, `Basic ${Buffer.from('Iv1.app:app-secret').toString('base64')}`), assert.equal(body.access_token, 'of-ada'), 204)],
  ['POST /app/installations/7/access_tokens', ({ headers, body }) => {
    const [head, claims, sign] = headers.authorization.slice('Bearer '.length).split('.')
    assert.ok(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, sign, 'base64url'), 'the App did not sign this')
    const said = JSON.parse(Buffer.from(claims, 'base64url'))
    assert.ok(said.iss === '12' && said.exp - said.iat <= 600 && said.iat <= Date.now() / 1000)
    assert.deepEqual(body, { repository_ids: [70], permissions: { contents: 'write', pull_requests: 'write' } })
    return installed ? { token: 'of-app' } : 404
  }],
  ['GET /installation/repositories', () => ({ total_count: 1, repositories: [repo(70, 'acme/ferry', true)] })],
  ['GET /repos/acme/ferry/git/ref/heads/(.+)', (_, branch) => { const sha = maybe('rev-parse', '--verify', `refs/heads/${branch}`); return sha ? { ref: `refs/heads/${branch}`, object: { sha, type: 'commit' } } : 404 }],
  ['GET /repos/acme/ferry/git/commits/(\\w+)', (_, sha) => ({ sha, tree: { sha: git('rev-parse', `${sha}^{tree}`) } })],
  ['GET /repos/acme/ferry/git/trees/(\\w+)', ({ query }, sha) => ({ sha, tree: listed(sha, query.get('recursive')), truncated: false })],
  ['GET /repos/acme/ferry/git/blobs/(\\w+)', ({ headers }, sha) => (assert.equal(headers.accept, 'application/vnd.github.raw+json'), run(['cat-file', 'blob', sha]))],
  ['POST /repos/acme/ferry/git/blobs', ({ body }) => ({ sha: run(['hash-object', '-w', '--stdin'], Buffer.from(body.content, body.encoding)).toString().trim() })],
  ['POST /repos/acme/ferry/git/trees', ({ body }) => ({ sha: tree(body.base_tree, body.tree) })],
  ['POST /repos/acme/ferry/git/commits', ({ body }) => ({ sha: commit(body.tree, body.message, ...body.parents) })],
  ['POST /repos/acme/ferry/git/refs', ({ body }) => { if (maybe('rev-parse', '--verify', body.ref)) return 422; git('update-ref', body.ref, body.sha); return { ref: body.ref, object: { sha: body.sha } } }],
  ['PATCH /repos/acme/ferry/git/refs/heads/(.+)', ({ body }, branch) => {
    assert.equal(body.force, false)
    const tip = git('rev-parse', `refs/heads/${branch}`)
    try { git('merge-base', '--is-ancestor', tip, body.sha) } catch { return 422 }
    git('update-ref', `refs/heads/${branch}`, body.sha)
    return { ref: `refs/heads/${branch}`, object: { sha: body.sha } }
  }],
  ['GET /repos/acme/ferry/compare/(\\w+)\\.\\.\\.(\\w+)', (_, a, b) => ({ behind_by: Number(git('rev-list', '--count', `${b}..${a}`)), files: git('diff', '--name-only', `${a}...${b}`).split('\n').filter(Boolean).map((filename) => ({ filename })) })],
  ['GET /repos/acme/ferry/pulls', ({ query }) => pulls.filter((p) => p.state === query.get('state') && `acme:${p.head}` === query.get('head') && p.base === query.get('base'))],
  ['POST /repos/acme/ferry/pulls', ({ body }) => {
    if (pulls.some((p) => p.state === 'open' && p.head === body.head)) return 422
    const p = { number: pulls.length + 41, state: 'open', merged: false, ...body }
    pulls.push(p)
    return is_answer_lost ? 502 : p
  }],
  ['GET /repos/acme/ferry/pulls/(\\d+)', (_, n) => pulls.find((p) => p.number === Number(n)) ?? 404],
  ['PATCH /repos/acme/ferry/pulls/(\\d+)', ({ body }, n) => Object.assign(pulls.find((p) => p.number === Number(n)), body)],
]
const wrong = []
const hub = createServer(async (req, res) => {
  const text = Buffer.concat(await Array.fromAsync(req)).toString()
  const { pathname, searchParams: query } = new URL(req.url, 'http://hub')
  const is_json = req.headers['content-type']?.includes('json')
  asked.push(`${req.method} ${pathname}`)
  const answer = (() => {
    for (const [pattern, make] of routes) {
      const found = `${req.method} ${decodeURIComponent(pathname)}`.match(new RegExp(`^${pattern}$`))
      if (!found) continue
      try {
        if (pathname.startsWith('/repos/')) right(req.headers, 'of-app')
        return make({ headers: req.headers, query, body: is_json ? JSON.parse(text) : undefined, form: is_json ? undefined : Object.fromEntries(new URLSearchParams(text)) }, ...found.slice(1))
      } catch (error) { wrong.push(`${req.method} ${pathname}: ${error.message}`); return 500 }
    }
    wrong.push(`nothing answers ${req.method} ${pathname}`)
    return 404
  })()
  if (Buffer.isBuffer(answer)) return res.end(answer)
  res.writeHead(typeof answer === 'number' ? answer : 200, { 'content-type': 'application/json' })
  res.end(answer === 204 ? undefined : JSON.stringify(typeof answer === 'number' ? { message: 'No' } : answer))
}).listen(far, '127.0.0.1')

// ── Our server ──

const env = {
  PATH: process.env.PATH, ORIGIN: home, DATA: folder, PAGE: 'web/dist', SIGNUP_ALLOW: '*', LOCAL_MODELS: '1',
  SECRET: 's'.repeat(40), WORKER_KEY: 'w'.repeat(40), SERVER: `http://127.0.0.1:${port}`, CHROME: `127.0.0.1:${eyes}`,
  GITHUB_APP_ID: '12', GITHUB_APP_SLUG: 'blooddesign-test', GITHUB_APP_CLIENT: 'Iv1.app', GITHUB_APP_SECRET: 'app-secret', GITHUB_APP_HOOK: 'hook-secret',
  GITHUB_APP_KEY: Buffer.from(privateKey).toString('base64'), GITHUB_LOGIN: `http://127.0.0.1:${far}`, GITHUB_API: `http://127.0.0.1:${far}`,
}
const bin = process.env.BIN ?? 'bin'
const kept = ['.cache', 'Library/Caches'].map((path) => `${process.env.HOME}/${path}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
  args: [`--remote-debugging-port=${eyes}`],
})
const running = [spawn(`${bin}/server`, ['127.0.0.1', String(port)], { env, stdio: ['ignore', 'ignore', 'inherit'] }), spawn(`${bin}/worker`, ['quick'], { env, stdio: 'inherit' })]

const until = async (ask, what) => {
  for (let i = 0; i < 300; i++) {
    const got = await Promise.resolve(ask()).catch(() => undefined)
    if (got) return got
    await new Promise((done) => setTimeout(done, 100))
  }
  assert.fail(`${what}\n${wrong.join('\n')}`)
}
let cookie = ''
let csrf = ''
const call = async (method, path, body) => {
  const res = await fetch(home + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf }, body: body && JSON.stringify(body) })
  const text = await res.text()
  if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
  return { status: res.status, body: text ? JSON.parse(text) : undefined }
}
/** Tells the server something in the way that GitHub does. */
const tell = async (event, about, id = randomUUID(), secret = 'hook-secret') => {
  const text = JSON.stringify({ installation: { id: 7 }, repository: { id: 70 }, ...about })
  const sign = createHmac('sha256', secret).update(text).digest('hex')
  return (await fetch(`${home}/hooks/github`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-github-event': event, 'x-github-delivery': id, 'x-hub-signature-256': `sha256=${sign}` }, body: text })).status
}
const about = async (id) => (await call('GET', `/api/files/${id}/github`)).body
/** Waits until the worker has nothing more to do for a design. */
const calm = (id) => until(async () => { const { link } = await about(id); return link && !link.busy && link }, `the work on ${id} does not end`)
const change = async (id, ...ops) => assert.equal((await call('POST', `/api/files/${id}/changes`, { tag: 'test', ops })).status, 200)
const words = (id, node, text) => change(id, { op: 'set', id: node, key: 'text', value: text })
const shown = async (id) => JSON.stringify((await call('GET', `/api/files/${id}`)).body)
const step = async (what, work) => { await work().catch((error) => { console.error(wrong.join('\n')); throw error }); assert.deepEqual(wrong, []); console.log(`${what}: ok`) }

try {
  await until(async () => (await fetch(`${home}/health`)).ok, 'the server does not start')
  const me = (await call('POST', '/api/signup', { email: 'ada@yard.test', name: 'Ada', password: 'long enough password' })).body
  csrf = me.csrf
  const w = me.workspaces[0].id
  const main = (await call('POST', `/api/workspaces/${w}/files`, { name: 'Ferry' })).body.id
  await change(main, ...['Pay', 'Map'].flatMap((name, i) => [
    { op: 'add', node: { id: `f${i}`, kind: 'frame', parent: 'page1', name, style: { width: '390px', height: '300px' } }, before: '' },
    { op: 'add', node: { id: `t${i}`, kind: 'text', parent: `f${i}`, text: `${name} here` }, before: '' },
  ]))

  let state
  await step('only a repository that somebody may write to can be connected', async () => {
    assert.deepEqual([(await about(main)).ready, (await about(main)).repos], [true, []])
    const leave = async () => new URL((await call('POST', `/api/files/${main}/github/leave`, {})).body.link)
    const url = await leave()
    assert.deepEqual([url.origin + url.pathname, url.searchParams.get('client_id'), url.searchParams.get('redirect_uri')], ['https://github.com/login/oauth/authorize', 'Iv1.app', `${home}/with/repositories`])
    state = url.searchParams.get('state')
    assert.equal((await call('POST', '/api/github/repos', { state: 'made-up', code: 'good' })).status, 404)
    assert.match((await call('POST', '/api/github/repos', { state, code: 'bad' })).body.error, /did not accept/)
    assert.deepEqual((await call('POST', '/api/github/repos', { state, code: 'good' })).body, { file: main })
    assert.ok(asked.includes('DELETE /applications/Iv1.app/token'), 'the token of the person stays')
    assert.deepEqual((await about(main)).repos, [{ installation: 7, id: 70, name: 'acme/ferry', branch: 'main' }])
    for (const other of [{ installation: 8, repo: 70 }, { installation: 7, repo: 71 }]) assert.equal((await call('POST', `/api/files/${main}/github`, other)).status, 404)
    for (const path of ['', '..', '.github', 'a/../b']) assert.equal((await call('POST', `/api/files/${main}/github`, { installation: 7, repo: 70, folder: path })).status, 422)
    assert.match((await call('POST', `/api/files/${main}/github`, { installation: 7, repo: 70, branch: 'nowhere' })).body.error, /no branch nowhere/)
    assert.deepEqual((await call('POST', `/api/files/${main}/github`, { installation: 7, repo: 70, folder: 'app/design' })).body, {})
    const { link } = await about(main)
    assert.deepEqual([link.name, link.folder, link.branch, link.head], ['acme/ferry', 'app/design', 'main', ''])
    assert.deepEqual(files('main'), ['README.md', 'src/app.ts'])
  })

  const copy = (await call('POST', `/api/files/${main}/github/branch`, { name: 'First design!' })).body.id
  const propose = async (id, title, more = {}) => {
    assert.equal((await call('POST', `/api/files/${id}/github/propose`, { title, ...more })).status, 200)
    const link = await calm(id)
    assert.equal(link.trouble, '')
    return link
  }
  await step('a copy becomes a pull request, and the connected branch stays as it is', async () => {
    await words(copy, 't0', 'Pay now')
    const link = await propose(copy, 'The first design', { text: 'All screens.' })
    assert.deepEqual([link.head, link.pull, link.state, link.url], ['design/first-design', 41, 'open', 'https://github.com/acme/ferry/pull/41'])
    assert.deepEqual(files('main'), ['README.md', 'src/app.ts'])
    const there = files(link.head)
    for (const path of ['README.md', 'src/app.ts', 'app/design/design.json', 'app/design/values.json', 'app/design/.gitattributes']) assert.ok(there.includes(path), `${path} is missing in ${there}`)
    assert.match(file(link.head, 'app/design/screens/pay.json'), /Pay now/)
    assert.match(file(link.head, 'app/design/design.json'), /"Ferry"/)
    assert.match(pulls[0].body, /^All screens\.\n\n<!-- blooddesign.*\*\*Pay\*\* is new/s)
    assert.deepEqual([pulls[0].base, pulls[0].head, pulls[0].title], ['main', 'design/first-design', 'The first design'])
    assert.doesNotMatch(git('log', '-1', '--format=%B', link.head), /Ada|ada@/)
    assert.match(pulls[0].body, /blob\/\w{40}\/design\/first-design\/\w+\/1-after\.png\?raw=true/)
    assert.ok(files('blooddesign-pictures').some((path) => path.endsWith('1-after.png')))
  })

  await step('it goes on with what others pushed to it, and with what came into the branch', async () => {
    push('design/first-design', 'Use the screen', { 'src/pay.ts': 'export const pay = 1\n', 'app/design/screens/map.json': file('design/first-design', 'app/design/screens/map.json').replace('Map here', 'Map by hand') })
    push('main', 'Another thing', { 'src/other.ts': 'export {}\n' })
    pulls[0].body = `Read this first.\n${pulls[0].body}\nThanks!`
    await words(copy, 't0', 'Pay later')
    const link = await propose(copy, 'Pay later', { named: true })
    assert.equal(link.pull, 41)
    assert.match(await shown(copy), /Map by hand/)
    assert.match(file(link.head, 'app/design/screens/pay.json'), /Pay later/)
    assert.match(file(link.head, 'src/pay.ts'), /pay = 1/)
    assert.match(git('log', '-1', '--format=%B', link.head), /Co-authored-by: Ada <ada@yard\.test>/)
    assert.match(pulls[0].body, /^Read this first\.\nAll screens\..*\*\*Pay\*\* is new.*Thanks!$/s)
    assert.equal(pulls.length, 1)
  })

  const merge = (n) => {
    const p = pulls.find((x) => x.number === n)
    const [a, b] = ['main', p.head].map((x) => git('rev-parse', x))
    git('update-ref', 'refs/heads/main', commit(git('merge-tree', '--write-tree', a, b).split('\n')[0], `Merge #${n}`, a, b))
    Object.assign(p, { state: 'closed', merged: true })
  }
  await step('after the merge the main design follows, and nobody else can say so', async () => {
    await words(main, 't1', 'Map here')
    await change(main, { op: 'add', node: { id: 'new', kind: 'text', parent: 'f1', text: 'Drawn meanwhile' }, before: '' })
    merge(41)
    assert.equal(await tell('push', { ref: 'refs/heads/main' }, 'a', 'made up'), 401)
    assert.doesNotMatch(await shown(main), /Pay later/)
    assert.equal(await tell('pull_request', { action: 'closed', pull_request: { number: 41 } }), 204)
    await until(async () => (await shown(main)).includes('Pay later'), 'the main design does not follow')
    assert.equal((await calm(main)).trouble, '')
    assert.match(await shown(main), /Map by hand.*Drawn meanwhile|Drawn meanwhile.*Map by hand/)
    assert.equal((await about(main)).branches[0].state, 'merged')
    assert.equal((await call('POST', `/api/files/${copy}/github/propose`, { title: 'Again' })).status, 409)
    assert.ok((await call('GET', `/api/files/${main}/versions`)).body.some((v) => v.name === 'Before the changes from GitHub'))
  })

  await step('a message counts once, and one about something else does nothing', async () => {
    const had = () => asked.filter((a) => a.endsWith('/access_tokens')).length
    const before = had()
    assert.equal(await tell('push', { ref: 'refs/heads/main' }, 'once'), 204)
    await until(() => had() === before + 1, 'nothing looks')
    await calm(main)
    assert.equal(await tell('push', { ref: 'refs/heads/main' }, 'once'), 204)
    for (const other of [{ ref: 'refs/heads/other' }, { ref: 'refs/tags/main' }, { ref: 'refs/heads/main', repository: { id: 99 } }]) assert.equal(await tell('push', other), 204)
    assert.equal(await tell('star', {}), 204)
    assert.equal((await about(main)).link.busy, false)
    assert.equal(had(), before + 1)
  })

  await step('a branch without code takes in the target, and people choose about a conflict', async () => {
    const second = (await call('POST', `/api/files/${main}/github/branch`, { name: 'Second' })).body.id
    await words(second, 't0', 'Pay in the second')
    is_answer_lost = true
    assert.equal((await call('POST', `/api/files/${second}/github/propose`, { title: 'Second' })).status, 200)
    assert.match((await calm(second)).trouble, /502/)
    is_answer_lost = false
    const first = await propose(second, 'Second')
    assert.equal(first.pull, pulls.at(-1).number)
    push('main', 'By hand', { 'app/design/screens/map.json': file('main', 'app/design/screens/map.json').replace('Map by hand', 'Map of today') })
    await words(second, 't0', 'Pay in the end')
    const link = await propose(second, 'Second, again')
    assert.equal(git('rev-list', '--count', `${link.head}..main`), '0')
    assert.match(file(link.head, 'app/design/screens/map.json'), /Map of today/)
    assert.equal(first.pull, link.pull)

    push('main', 'By hand again', { 'app/design/screens/pay.json': file('main', 'app/design/screens/pay.json').replace('Pay later', 'Pay never') })
    const tip = git('rev-parse', link.head)
    await call('POST', `/api/files/${second}/github/propose`, { title: 'Third' })
    assert.match((await calm(second)).trouble, /Choose which side counts/)
    assert.equal(git('rev-parse', link.head), tip)
    assert.match(await shown(second), /Pay in the end/)
    const [question] = (await call('GET', `/api/files/${second}/asked`)).body
    assert.deepEqual(question.conflicts.map((c) => [c.key, c.folder, c.design]), [['text', 'Pay never', 'Pay in the end']])
    assert.equal((await call('POST', `/api/files/${second}/asked/${question.id}`, { conflict: question.conflicts[0].id, side: 'folder' })).status, 200)
    await until(async () => (await shown(second)).includes('Pay never'), 'what somebody chose does not count')
    assert.equal((await calm(second)).trouble, '')
    assert.deepEqual((await call('GET', `/api/files/${second}/asked`)).body, [])
    await propose(second, 'Third')
    assert.match(file(link.head, 'app/design/screens/pay.json'), /Pay never/)
  })

  await step('a folder with a design goes into an empty design, and into no other', async () => {
    const connect = async (id, folder) => {
      const link = new URL((await call('POST', `/api/files/${id}/github/leave`, {})).body.link)
      await call('POST', '/api/github/repos', { state: link.searchParams.get('state'), code: 'good' })
      return call('POST', `/api/files/${id}/github`, { installation: 7, repo: 70, folder })
    }
    const [full, empty] = [(await call('POST', `/api/workspaces/${w}/files`, { name: 'Full', from: main })).body.id, (await call('POST', `/api/workspaces/${w}/files`, { name: 'Empty' })).body.id]
    assert.equal((await connect(empty, 'app/design')).status, 422, 'two designs would follow one folder')
    push('main', 'A copy', Object.fromEntries(files('main').filter((p) => p.startsWith('app/design/')).map((p) => [p.replace('app/', 'other/'), file('main', p)])))
    assert.match((await connect(full, 'other/design')).body.error, /has a design already/)
    assert.deepEqual((await connect(empty, 'other/design')).body, {})
    assert.match(await shown(empty), /Pay never/)
  })

  await step('people do all of it in the page', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })
    assert.equal((await context.request.post(`${home}/api/login`, { data: { email: 'ada@yard.test', password: 'long enough password' } })).status(), 200)
    const page = await context.newPage()
    page.on('pageerror', (error) => wrong.push(error.stack ?? error.message))
    page.setDefaultTimeout(30_000)
    const shoot = async (what) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/github-${what}.png`, timeout: 60_000 })
    await page.route('https://github.com/login/oauth/authorize*', (route) => {
      const asks = new URL(route.request().url()).searchParams
      return route.fulfill({ status: 302, headers: { location: `${asks.get('redirect_uri')}?${new URLSearchParams({ code: 'good', state: asks.get('state') })}` } })
    })
    const own = (await call('POST', `/api/workspaces/${w}/files`, { name: 'Harbour', from: main })).body.id
    const sheet = page.locator('dialog.sheet')
    await page.goto(`${home}/d/${own}`)
    await page.getByRole('button', { name: 'Repository' }).click()
    await shoot('connect')
    await sheet.getByRole('button', { name: 'Find my repositories' }).click()
    await page.waitForURL(`${home}/d/${own}?github`)
    await sheet.getByLabel('Folder').fill('harbour/design')
    await shoot('choose')
    await sheet.getByRole('button', { name: 'Connect', exact: true }).click()
    await sheet.getByLabel('Name of the branch').fill('Round corners')
    await shoot('connected')
    await sheet.getByRole('button', { name: 'New branch' }).click()
    await page.waitForURL((url) => url.pathname.startsWith('/d/') && !url.pathname.endsWith(own))
    const id = new URL(page.url()).pathname.slice(3)
    await words(id, 't0', 'Pay at the harbour')
    await page.getByRole('button', { name: 'design/round-corners' }).click()
    await sheet.getByLabel('What changed').fill('Round corners')
    await shoot('propose')
    await sheet.getByRole('button', { name: 'Propose the changes' }).click()
    await sheet.getByRole('button', { name: 'Send the new changes' }).waitFor()
    assert.equal(await sheet.getByRole('link', { name: 'Pull request' }).getAttribute('href'), `https://github.com/acme/ferry/pull/${pulls.at(-1).number}`)
    await shoot('proposed')
    const screen = 'harbour/design/screens/pay.json'
    push('design/round-corners', 'By hand', { [screen]: file('design/round-corners', screen).replace('Pay at the harbour', 'Pay on board') })
    await words(id, 't0', 'Pay ashore')
    await sheet.getByRole('button', { name: 'Look for changes' }).click()
    await sheet.getByRole('button', { name: 'Choose' }).click()
    await page.getByRole('button', { name: 'Take theirs' }).click()
    await until(async () => (await shown(id)).includes('Pay on board'), 'what somebody took in the page does not count')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${home}/d/${id}?github`)
    await sheet.getByRole('button', { name: 'Send the new changes' }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the sheet is wider than a phone')
    await shoot('phone')
    await context.close()
  })

  await step('when the App is taken away, the connection ends and the design stays', async () => {
    installed = false
    assert.equal(await tell('installation', { action: 'deleted' }), 204)
    await until(async () => !(await about(main)).link, 'the connection stays')
    assert.match(await shown(main), /Pay later/)
  })
  console.log('All of it works.')
} finally {
  for (const p of running) p.kill()
  await browser.close()
  hub.close()
  rmSync(folder, { recursive: true, force: true })
}
