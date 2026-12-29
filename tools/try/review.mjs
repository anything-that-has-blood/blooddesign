// Reviews a design in a pull request, with the steps of docs/design-review.yml in a repository of its own, and opens the page that
// comes out: node tools/try/review.mjs (takes bin/blooddesign). It does not run on GitHub. CHROME_BIN names the browser, and SHOTS a
// folder for pictures.
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, globSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const program = resolve(process.env.PROGRAM ?? join(import.meta.dirname, '../../bin/blooddesign'))
const at = realpathSync(mkdtempSync(join(tmpdir(), 'blooddesign-review-')))
const [repo, temp] = ['repo', 'runner'].map((name) => join(at, name))
mkdirSync(repo)
mkdirSync(temp)
// The Git settings of this computer stay out of it, and it learns nothing.
const env = { ...process.env, HOME: at, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CEILING_DIRECTORIES: at }
for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[name]
const git = (...args) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const blooddesign = (...args) => spawnSync(program, args, { cwd: repo, env, encoding: 'utf8' })
const write = (path, value) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), typeof value === 'string' || Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`)
}
const read = (path) => JSON.parse(readFileSync(join(repo, path), 'utf8'))
const change = (path, turn) => write(path, turn(read(path)))
const commit = (words) => {
  git('add', '-A')
  git('commit', '-qm', words)
}
const step = async (name, go) => {
  await go()
  console.log(`${name}: ok`)
}

const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const EVIL = '</script><script>document.title="taken"</script>![x](https://example.com/a.png) **bold** `code` | @somebody\n::error::taken'
const text = (id, words, style = {}, more = {}) => ({ id, kind: 'text', text: words, style: { 'font-size': '17px', color: 'var(--ink)', ...style }, ...more })
const frame = (id, name, layers, style = {}) => ({ id, name, style: { width: '390px', 'min-height': '520px', display: 'flex', 'flex-direction': 'column', gap: '16px', padding: '32px 24px', 'background-color': 'var(--surface)', ...style }, layers })
const button = (id, words) => ({ id, kind: 'instance', of: 'button', over: { 'label/text': words } })
const VALUES = [
  { name: 'ink', value: '#1a1918', dark: '#f1f0ef' },
  { name: 'surface', value: '#ffffff', dark: '#201f1e' },
  { name: 'accent', value: '#1a56db', dark: '#8ab4ff' },
  { name: 'main', value: 'var(--accent)' },
]
const sheet = (layers) => ({ format: 'blooddesign-folder', version: 1, name: 'Ferry', system: { id: 'house', name: 'House' }, pages: [{ id: 'page1', name: 'Page 1', layers }] })
const screens = ['components/button.json', 'screens/pay.json', 'screens/map.json', 'screens/boat.json', 'screens/seats.json']

/** The steps of the workflow that people copy: the name and the commands of each. */
const workflow = readFileSync(join(import.meta.dirname, '../../docs/design-review.yml'), 'utf8')
const steps = Object.fromEntries([...workflow.matchAll(/^ {6}- name: (.+)\n {8}run: \|\n((?: {10}.*\n)+)/gm)].map(([, name, run]) => [name, run.replaceAll(/^ {10}/gm, '')]))
const version = workflow.match(/^ {6}VERSION: (\S+)$/m)?.[1] ?? assert.fail('the workflow names no version')
const summary = join(temp, 'summary.md')
const checksum = createHash('sha256').update(readFileSync(program)).digest('hex')
const step_env = { ...env, RUNNER_TEMP: temp, GITHUB_STEP_SUMMARY: summary, DESIGN: 'design', VERSION: version, CHECKSUM: checksum }
// As GitHub runs it: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
const act = (name, more = {}) => spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', steps[name] ?? assert.fail(name)], { cwd: repo, env: { ...step_env, ...more }, encoding: 'utf8' })

let browser
try {
  await step('the workflow only reads, has no secrets, and names its actions by commit', () => {
    assert.deepEqual(Object.keys(steps), ['Get blooddesign', 'Compare', 'Check'])
    assert.match(workflow, /^on:\n {2}pull_request:\n/m)
    assert.match(workflow, /^permissions:\n {2}contents: read\n\n/m)
    const lines = workflow.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n')
    assert.ok(!/pull_request_target|secrets\.|write/.test(lines))
    for (const [, action] of lines.matchAll(/uses: (.+)/g)) assert.match(action, /^actions\/[\w-]+@[0-9a-f]{40}$/)
    for (const run of Object.values(steps)) assert.ok(!run.includes('${{'))
  })

  await step('a design without a mistake passes the check', () => {
    git('init', '-q', '-b', 'main')
    for (const [key, value] of [['user.name', 'Try'], ['user.email', 'try@example.com'], ['commit.gpgsign', 'false']]) git('config', key, value)
    write('design/design.json', sheet(screens))
    write('design/values.json', { values: VALUES })
    write('design/system.json', { system: 'house', values: VALUES })
    write('design/components/button.json', { id: 'button', name: 'Button', component: true, style: { display: 'flex', 'justify-content': 'center', padding: '14px 24px', 'background-color': 'var(--main)', 'border-radius': '10px' }, layers: [text('label', 'Go', { color: 'var(--surface)', 'font-weight': '600' })] })
    write('design/screens/pay.json', frame('pay', 'Pay', [text('total', 'Total', { 'font-size': '28px' }), text('sum', '24.00'), button('go', 'Pay now')]))
    write('design/screens/map.json', frame('map', 'Map', [text('harbour', 'Harbour', { 'font-size': '28px' }), { id: 'clock', kind: 'live', name: 'Clock', code: 'live/clock.html', style: { height: '120px' } }]))
    write('design/screens/boat.json', frame('boat', 'Boat', [text('name', 'The boat', { 'font-size': '28px' }), { id: 'photo', kind: 'image', src: '/assets/dot.png', style: { width: '342px', height: '200px', 'object-fit': 'cover' } }]))
    write('design/screens/seats.json', frame('seats', 'Seats', [text('window', 'Window')]))
    write('design/live/clock.html', '<p style="color:var(--ink)">12:00</p><script>parent.document.title = "taken"</script>')
    write('design/assets/dot.png', DOT)
    const good = blooddesign('check', 'design')
    assert.equal(good.status, 0, good.stdout + good.stderr)
    assert.match(good.stdout, /^Nothing is wrong in /)
    commit('A design')
  })

  await step('a pull request changes a value, adds a screen and breaks a file', () => {
    git('switch', '-qc', 'change')
    const values = VALUES.map((v) => (v.name === 'accent' ? { ...v, value: '#0b6bcb' } : v))
    write('design/values.json', { values })
    write('design/system.json', { system: 'house', values })
    write('design/screens/ticket.json', frame('ticket', EVIL, [text('hello', 'Your ticket', { color: '#ff0000' }), text('back', 'Back', {}, { link: '#nowhere' }), button('show', 'Show')]))
    write('design/screens/seats.json', readFileSync(join(repo, 'design/screens/seats.json'), 'utf8').slice(0, 120))
    write('design/design.json', sheet([...screens, 'screens/ticket.json']))
    commit('A change')
    git('switch', '-q', 'main')
    write('readme.md', 'Something else')
    commit('Main goes on')
    // What GitHub checks out for a pull request.
    git('switch', '-q', '--detach')
    git('merge', '-q', '--no-ff', '-m', 'Merge', 'change')
  })

  await step('the program comes with its checksum, and another one does not pass', async () => {
    const asked = []
    const files = createServer((req, res) => {
      asked.push(req.url)
      res.end(readFileSync(program))
    })
    await new Promise((done) => files.listen(0, '127.0.0.1', done))
    const here = `http://127.0.0.1:${files.address().port}`
    const get = steps['Get blooddesign'].replace('https://github.com', here)
    assert.notEqual(get, steps['Get blooddesign'])
    const run = (more) =>
      new Promise((done) => {
        const child = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', get], { cwd: repo, env: { ...step_env, ...more }, stdio: 'ignore' })
        child.on('exit', done)
      })
    assert.notEqual(await run({ CHECKSUM: checksum.replace(/^./, (c) => (c === '0' ? '1' : '0')) }), 0)
    assert.equal(await run({}), 0)
    files.close()
    assert.deepEqual([...new Set(asked)], [`/anything-that-has-blood/blooddesign/releases/download/v${version}/blooddesign-linux-x86_64`])
  })

  await step('the summary says what changed, and what looks different because of it', () => {
    const done = act('Compare')
    assert.equal(done.status, 0, done.stderr)
    const words = readFileSync(summary, 'utf8')
    if (process.env.SHOTS) console.log(words)
    assert.match(words, /^## Ferry\n/)
    assert.ok(words.includes('- `--accent: #1a56db → #0b6bcb`\n  - Looks different because of it: Button \\(component\\), Pay\n'), words)
    assert.ok(!/Looks different because of it:.*(Map|Boat)/.test(words))
    assert.match(words, /`screens\/seats\.json, line \d+`: This cannot be read/)
    assert.ok(!words.includes('Seats'), 'a screen that cannot be read is not gone')
    // The name of the new screen is only a name.
    assert.ok(!/(^|[^\\])(<script|\*\*bold|!\[|`code|@somebody)/m.test(words) && !/^::/m.test(words), words)
  })

  await step('the check names each problem and fails', () => {
    const done = act('Check')
    assert.equal(done.status, 1)
    const lines = done.stdout.trim().split('\n')
    assert.ok(lines.some((l) => /^screens\/seats\.json, line \d+: This cannot be read/.test(l)), done.stdout)
    assert.ok(lines.some((l) => /^screens\/ticket\.json, line \d+: "Your ticket", color #ff0000: This colour is not in the design system\. Use var\(--accent\)\.$/.test(l)), done.stdout)
    assert.ok(lines.some((l) => /^screens\/ticket\.json, line \d+: "Back" leads to the screen nowhere, which is gone\.$/.test(l)), done.stdout)
    assert.equal(lines.length, 3)
  })

  await step('names of commits are no options, and links lead nowhere', () => {
    for (const name of ['--output=/tmp/x', '-p', '', '--']) assert.notEqual(blooddesign('compare', 'HEAD', name, 'design').status, 0)
    assert.match(blooddesign('compare', '-p', 'HEAD', 'design').stderr, /is no name of a commit/)
    assert.match(blooddesign('compare', 'nothing', 'HEAD', 'design').stderr, /There is no commit "nothing" here/)
    assert.match(blooddesign('compare', 'HEAD^1', 'HEAD', 'elsewhere').stderr, /There is no design in elsewhere/)
    writeFileSync(join(at, 'secret.json'), '{"id":"secret"}')
    rmSync(join(repo, 'design/screens/map.json'))
    symlinkSync(join(at, 'secret.json'), join(repo, 'design/screens/map.json'))
    git('add', '-A')
    git('commit', '-qm', 'A link')
    const got = blooddesign('compare', 'HEAD^', 'HEAD', 'design')
    assert.match(got.stdout, /`screens\/map\.json`: This is a link/)
    assert.ok(!got.stdout.includes('secret'))
    git('reset', '-q', '--hard', 'HEAD^')
  })

  await step('a component whose code did not change with it is named', () => {
    const link = (from) => change('design/components/button.json', (button) => ({ ...button, stands_for: { from, name: 'Button' } }))
    write('src/components/Button.tsx', 'export const Button = () => null\n')
    link('src/components/Button.tsx')
    commit('The button has code')
    const grow = (size) => change('design/components/button.json', (button) => ({ ...button, style: { ...button.style, 'border-radius': size } }))
    grow('12px')
    commit('Only the design')
    const behind = blooddesign('compare', 'HEAD^', 'HEAD', 'design')
    assert.ok(behind.stdout.includes('### Code\n\n- Button changed in the design, and `src/components/Button.tsx` did not.\n'), behind.stdout + behind.stderr)
    grow('14px')
    write('src/components/Button.tsx', 'export const Button = () => undefined\n')
    commit('Both')
    assert.ok(!blooddesign('compare', 'HEAD^', 'HEAD', 'design').stdout.includes('### Code'))
    link('src/components/Gone.tsx')
    grow('16px')
    commit('Code that is not there')
    assert.ok(blooddesign('compare', 'HEAD^', 'HEAD', 'design').stdout.includes('- Button stands for `src/components/Gone.tsx`, which is not in the repository.\n'))
    git('reset', '-q', '--hard', 'HEAD~4')
  })

  await step('the page shows each screen before and after, and runs nothing of the design', async () => {
    const kept = ['.cache', 'Library/Caches'].map((where) => `${process.env.HOME}/${where}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0) })
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 } })
    const page = await context.newPage()
    const asked = []
    const said = []
    page.on('request', (request) => asked.push(request.url()))
    page.on('console', (message) => said.push(message.text()))
    page.on('pageerror', (error) => said.push(error.message))
    await page.goto(pathToFileURL(join(temp, 'review.html')).href)
    assert.equal(await page.title(), 'Ferry, before and after')
    const pay = page.locator('article', { has: page.getByRole('heading', { name: 'Pay', exact: true }) })
    await pay.scrollIntoViewIfNeeded()
    const color = (side) => pay.locator(`[data-side=${side}] iframe`).contentFrame().locator('.dy > div > div').last().evaluate((el) => getComputedStyle(el).backgroundColor)
    assert.equal(await color('was'), 'rgb(26, 86, 219)')
    assert.equal(await color('now'), 'rgb(11, 107, 203)')
    const ticket = page.locator('article').filter({ hasText: 'New' })
    await ticket.scrollIntoViewIfNeeded()
    await ticket.locator('[data-side=now] iframe').contentFrame().getByText('Your ticket').waitFor()
    assert.ok((await ticket.locator('h3').textContent()).startsWith('</script><script>'))
    await page.getByRole('button', { name: 'Show the designs in dark' }).click()
    const shots = process.env.SHOTS
    if (shots) {
      await page.getByRole('button', { name: 'Show the designs in light' }).click()
      await page.evaluate(() => scrollTo(0, 0))
      await page.screenshot({ path: join(shots, 'review.png'), fullPage: true })
    }
    assert.equal(await page.title(), 'Ferry, before and after')
    assert.deepEqual(asked.filter((url) => !url.startsWith('file:') && !url.startsWith('data:') && url !== 'about:srcdoc'), [])
    assert.deepEqual(said, [])
  })

  await step('a live frame is an empty box with its name, and pictures are in the page', async () => {
    change('design/screens/map.json', (screen) => ({ ...screen, layers: [...screen.layers, text('pier', 'Pier')] }))
    change('design/screens/boat.json', (screen) => ({ ...screen, layers: [...screen.layers, text('speed', 'Fast')] }))
    commit('More')
    const file = join(at, 'more.html')
    const done = blooddesign('compare', 'HEAD^', 'HEAD', 'design', '-o', file)
    assert.equal(done.status, 0, done.stderr)
    assert.ok(!readFileSync(file, 'utf8').includes('12:00'))
    const page = await browser.newPage()
    await page.goto(pathToFileURL(file).href)
    const map = page.locator('article', { has: page.getByRole('heading', { name: 'Map', exact: true }) })
    await map.scrollIntoViewIfNeeded()
    await map.locator('[data-side=now] iframe').contentFrame().getByText('Clock').waitFor()
    const boat = page.locator('article', { has: page.getByRole('heading', { name: 'Boat', exact: true }) })
    await boat.scrollIntoViewIfNeeded()
    const picture = boat.locator('[data-side=now] iframe').contentFrame().locator('img')
    await picture.waitFor()
    assert.equal(await picture.evaluate((img) => img.naturalWidth), 1)
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'review-live.png'), fullPage: true })
  })
} finally {
  await browser?.close()
  if (process.env.KEEP) cpSync(at, process.env.KEEP, { recursive: true })
  rmSync(at, { recursive: true, force: true })
}
