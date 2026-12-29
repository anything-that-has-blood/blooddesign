// Compares versions of the sample design, brings parts of an old one back, and decides a conflict of `blooddesign sync` in the page.
// It starts a server of its own from bin/ with a new data folder: node tools/try/compare.mjs (takes bin/server, bin/blooddesign and
// web/dist). CHROME_BIN names the browser, and SHOTS a folder for pictures.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { globSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright-core'

const root = resolve(import.meta.dirname, '../..')
const bin = resolve(process.env.BIN ?? join(root, 'bin'))
const port = Number(process.env.PORT ?? 8097)
const home = `http://localhost:${port}`
const at = realpathSync(mkdtempSync(join(tmpdir(), 'blooddesign-compare-')))
// The login of this computer stays out of it.
const env = { PATH: process.env.PATH, HOME: at, BLOODDESIGN_ADDRESS: home }
const running = new Set()
const start = (program, args, more = {}) => {
  const child = spawn(program, args, { env, stdio: ['ignore', 'pipe', 'pipe'], ...more })
  child.said = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (child.said += part))
  running.add(child)
  child.on('exit', () => running.delete(child))
  return child
}
const until = async (what, is, ms = 20_000) => {
  const end = Date.now() + ms
  for (;;) {
    if (await is()) return
    if (Date.now() > end) throw new Error(`This did not happen: ${what}`)
    await new Promise((go) => setTimeout(go, 100))
  }
}
const step = async (name, run) => {
  await run()
  console.log(`${name}: ok`)
}
const kept = ['.cache', 'Library/Caches'].map((path) => `${process.env.HOME}/${path}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const troubles = []
const add = (node) => ({ op: 'add', node })
const set = (id, key, value) => ({ op: 'set', id, key, value })
let browser

try {
  const server = start(join(bin, 'server'), ['--local', String(port)], { env: { ...env, ORIGIN: home, DATA: join(at, 'data'), PAGE: join(root, 'web/dist'), WORKER_KEY: 'w'.repeat(40), SECRET: 's'.repeat(40) } })
  await until('the server begins', async () => running.has(server) && (await fetch(`${home}/health`).catch(() => undefined))?.ok)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, colorScheme: 'light' })
  const page = await context.newPage()
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.setDefaultTimeout(30_000)
  await page.goto(home)
  const send = (method, path, body, kind = 'application/json') =>
    page.evaluate(
      async ([method, path, body, kind]) => {
        const { csrf } = await (await fetch('/api/me')).json()
        const raw = kind === 'application/json' ? body && JSON.stringify(body) : Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
        const got = await fetch(path, { method, headers: { 'content-type': kind, 'x-csrf-token': csrf }, body: raw })
        if (!got.ok) throw new Error(`${method} ${path}: ${got.status} ${await got.text()}`)
        return got.json()
      },
      [method, path, body, kind],
    )
  const shoot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/compare-${name}.png`, timeout: 60_000 })
  const [{ id: space }] = await send('GET', '/api/workspaces')
  let file
  const change = (ops) => send('POST', `/api/files/${file}/changes`, { tag: 'test', ops })
  const design = async () => JSON.parse((await send('GET', `/api/files/${file}`)).doc)
  const layer = async (id) => (await design()).nodes.find((n) => n.id === id)
  const view = page.locator('dialog.changes')
  const row = (id) => view.locator(`[data-change="${id}"]`)
  const picture = (side) => view.frameLocator(`[data-side="${side}"] iframe`)
  const edits = () => view.locator('.edits > div').allInnerTexts()
  const openVersions = async () => {
    if (page.viewportSize().width > 760) await page.getByRole('button', { name: 'Versions' }).click()
    else {
      await page.getByRole('button', { name: 'More', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Versions' }).click()
    }
    await page.locator('.version-list li').first().waitFor()
  }
  const compare = async (name) => {
    await openVersions()
    await page.locator('.version-list li', { hasText: name }).getByRole('button', { name: 'Compare with now' }).click()
    await view.waitFor()
  }
  const bringBack = async (id, what) => {
    await row(id).click()
    await view.getByRole('button', { name: `Bring back this ${what}` }).click()
    await view.locator('.changes-said', { hasText: 'is back.' }).waitFor()
  }

  await step('the sample design, a version of it, and changes', async () => {
    const travel = readFileSync(join(root, 'web/public/sample/travel.json'), 'utf8')
    const bundle = { format: 'blooddesign', version: 1, designs: [{ name: 'Travel', doc: travel }], files: [] }
    await send('POST', `/api/workspaces/${space}/bundle`, gzipSync(JSON.stringify(bundle)).toString('base64'), 'application/gzip')
    ;[{ id: file }] = await send('GET', `/api/workspaces/${space}/files`)
    await send('POST', `/api/files/${file}/versions`, { name: 'First' })
    await change([
      set('s307', 'text', 'Where do you go?'),
      set('s307', 'style.color', '#b3261e'),
      { op: 'remove', id: 's311' },
      add({ id: 'fresh', parent: 's308', kind: 'text', text: 'Mountains', style: { 'font-size': '15px' } }),
      { op: 'remove', id: 's392' },
      add({ id: 'board', parent: 'app', name: 'Offers', style: { width: '390px', height: '400px', 'background-color': 'var(--bg)', left: '-600px', top: '0px' } }),
      { op: 'remove', id: 's12' },
      set('s7', 'style.background-color', '#ffe9c7'),
      { op: 'set_token', token: { name: 'accent', value: '#b3261e', dark: '#ff8a80', kind: 'color' } },
      { op: 'name_page', id: 'dark', name: 'Night' },
    ])
    await send('POST', `/api/files/${file}/versions`, { name: 'Second' })
    await page.goto(`${home}/d/${file}`)
    await page.locator('.world [data-id=s307]').waitFor()
  })

  await step('the view loads only when somebody wants it, and says when that fails', async () => {
    await openVersions()
    const first = page.locator('.version-list li', { hasText: 'First' })
    await shoot('versions')
    await page.route('**/built/Changes-*.js', (route) => route.abort())
    await first.getByRole('button', { name: 'Compare with now' }).click()
    await page.getByRole('alert').getByText('This view did not load').waitFor()
    await page.unroute('**/built/Changes-*.js')
    await page.reload()
    await page.locator('.world [data-id=s307]').waitFor()
    await page.route('**/versions/*', async (route) => (await new Promise((done) => setTimeout(done, 700)), route.abort()))
    await compare('First')
    await view.locator('.opening').waitFor()
    await shoot('loading')
    await view.getByRole('alert').waitFor()
    await shoot('failed')
    await page.unroute('**/versions/*')
    await view.getByRole('button', { name: 'Try again' }).click()
    await row('s303').waitFor()
  })

  await step('what is new, gone and different has a name', async () => {
    const said = async (id) => (await row(id).innerText()).replaceAll(/\s+/g, ' ').trim()
    assert.deepEqual(await view.locator('.changes-list h3').allInnerTexts(), ['Screens 3', 'Components 1', 'Values 1', 'Pages 1'])
    assert.deepEqual(await Promise.all(['s303', 's392', 'board', 's7', 'accent', 'dark'].map(said)), ['Search Changed', 'Where to Gone', 'Offers New', 'City card Changed', 'accent Changed', 'Night Changed'])
    await row('s303').click()
    assert.deepEqual(await Promise.all(['s307', 's311', 'fresh'].map(said)), ['Where do you go? Changed', 'Kind Weekends Gone', 'Mountains New'])
  })

  await step('a screen shows before and after, with lines around what changed', async () => {
    await picture('was').getByText('Where to next?').waitFor()
    await picture('now').getByText('Where do you go?').waitFor()
    const marks = (side) => view.locator(`[data-side="${side}"] .mark`).evaluateAll((all) => all.map((m) => m.dataset.mark).sort())
    await until('the marks are there', async () => (await marks('was')).length === 2 && (await marks('now')).length === 2)
    assert.deepEqual([await marks('was'), await marks('now')], [['s307', 's311'], ['fresh', 's307']])
    // A line lies where its layer is.
    const [mark, text] = await Promise.all([view.locator('[data-side="now"] [data-mark="s307"]').boundingBox(), picture('now').locator('[data-id="s307"]').boundingBox()])
    for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(mark[key] - text[key]) < 2, `${key}: ${JSON.stringify([mark, text])}`)
    await view.locator('[data-side="now"] [data-mark="s307"]').click()
    assert.equal(await row('s307').getAttribute('aria-current'), 'true')
    assert.deepEqual((await edits()).map((e) => e.replaceAll(/\s+/g, ' ')), ['Text Before Where to next? After Where do you go?', 'Color Before nothing After #b3261e'])
    await shoot('beside-light')
    await view.getByRole('button', { name: 'Light or dark' }).click()
    await picture('now').locator('html[data-theme="dark"], [data-theme="dark"]').first().waitFor({ state: 'attached' })
    await view.getByRole('button', { name: 'Light or dark' }).click()
    await row('s392').click()
    await view.locator('[data-side="now"]').getByText('It is gone.').waitFor()
    await row('board').click()
    await view.locator('[data-side="was"]').getByText('It was not there yet.').waitFor()
    assert.equal(await view.getByRole('button', { name: /^Bring back/ }).count(), 0)
    await row('accent').click()
    assert.deepEqual((await edits()).map((e) => e.replaceAll(/\s+/g, ' ')), ['Value Before #0b7a53 After #b3261e', 'Value in dark Before #0b7a53 After #ff8a80'])
    await shoot('value')
  })

  await step('one above the other, a slider shows more of one of them', async () => {
    await row('s303').click()
    await view.getByRole('button', { name: 'One above the other' }).click()
    const cut = view.locator('.cut')
    await cut.waitFor()
    const boxes = await Promise.all(['was', 'now'].map((side) => view.locator(`[data-side="${side}"] .drawn`).boundingBox()))
    assert.deepEqual([boxes[0].x, boxes[0].y], [boxes[1].x, boxes[1].y])
    const stage = await view.locator('.changes-stage').boundingBox()
    for (const box of [boxes[0], await cut.boundingBox()]) assert.ok(box.x >= stage.x && box.x + box.width <= stage.x + stage.width + 1, `${JSON.stringify([box, stage])}`)
    assert.equal(Math.round(boxes[0].width), 393, 'as large as it is, because there is room')
    await cut.focus()
    await page.keyboard.press('Home')
    assert.match(await view.locator('[data-side="was"] .drawn').evaluate((el) => getComputedStyle(el).clipPath), /100%/)
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight')
    assert.equal(await cut.inputValue(), '30')
    await shoot('over')
    await view.getByRole('button', { name: 'Side by side' }).click()
  })

  await step('all of it works with the keyboard', async () => {
    await row('s303').focus()
    await page.keyboard.press('ArrowDown')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.change), 's307')
    assert.equal(await row('s307').getAttribute('aria-current'), 'true')
    await page.keyboard.press('Home')
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-current')), 'true')
    // The focus never leaves the view, and what lies under it does not move.
    const before = await page.locator('.world').getAttribute('style')
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab')
      assert.ok(await page.evaluate(() => document.activeElement === document.body || document.querySelector('dialog.changes').contains(document.activeElement)))
    }
    assert.equal(await page.locator('.world').getAttribute('style'), before)
    await page.keyboard.press('Escape')
    await view.waitFor({ state: 'detached' })
    assert.ok(await page.evaluate(() => document.activeElement.classList.contains('stage')))
  })

  await step('a layer, a value and a component with instances come back, each in one step', async () => {
    await compare('First')
    await row('s303').click()
    await bringBack('s307', 'layer')
    await until('the layer is as it was', async () => (await layer('s307')).text === 'Where to next?')
    assert.equal((await layer('s307')).style.color, undefined)
    await row('s307').waitFor({ state: 'detached' })
    await view.getByRole('button', { name: 'Undo' }).click()
    await until('one step takes it back', async () => (await layer('s307')).text === 'Where do you go?' && (await layer('s307')).style.color === '#b3261e')
    await row('s307').waitFor()
    await bringBack('s311', 'layer')
    await until('it is at its place', async () => (await design()).nodes.filter((n) => n.parent === 's308').map((n) => n.id).join() === 's309,s311,s313,s315,fresh')
    await bringBack('accent', 'value')
    await until('the value is as it was', async () => (await design()).tokens.find((t) => t.name === 'accent').value === '#0b7a53')
    const instance = await layer('s3517')
    await row('s7').click()
    await picture('now').locator('[data-id="s13"]').waitFor()
    await shoot('component')
    await bringBack('s7', 'component')
    await until('the component is as it was', async () => (await layer('s12'))?.text === '19 January, direct')
    assert.deepEqual(await layer('s3517'), instance)
    await bringBack('s392', 'screen')
    await until('the screen is there again', async () => (await layer('s392'))?.name === 'Where to')
    await shoot('back')
    await page.keyboard.press('Escape')
    await page.getByRole('tab', { name: 'Website' }).or(page.getByRole('button', { name: 'Website' })).first().click()
    await page.locator('.world [data-id="s3517"]').getByText('14 January, direct').waitFor()
  })

  await step('two versions, and two that are the same', async () => {
    await compare('Second')
    await view.getByLabel('From', { exact: true }).selectOption({ label: await view.getByLabel('From', { exact: true }).locator('option', { hasText: 'First' }).innerText() })
    await view.getByLabel('To', { exact: true }).selectOption({ label: await view.getByLabel('To', { exact: true }).locator('option', { hasText: 'Second' }).innerText() })
    await row('s303').click()
    await picture('now').getByText('Where do you go?').waitFor()
    await page.keyboard.press('Escape')
    await view.waitFor({ state: 'detached' })
    await send('POST', `/api/files/${file}/versions`, { name: 'Third' })
    await compare('Third')
    await view.getByText('Nothing is different').waitFor()
    await shoot('same')
    // Somebody else draws meanwhile.
    await change([set('s307', 'text', 'Off we go')])
    await row('s303').waitFor()
    await page.keyboard.press('Escape')
  })

  await step('a phone has all of it, in the dark, too', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.reload()
    await page.locator('.stage').waitFor()
    await compare('First')
    await row('s303').click()
    await row('s307').click()
    await picture('now').getByText('Off we go').waitFor()
    await view.locator('.cut').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone')
    const small = await view.locator('button:visible, select:visible').evaluateAll((all) => all.filter((b) => !b.classList.contains('mark') && b.getBoundingClientRect().height < 27).map((b) => b.outerHTML))
    assert.deepEqual(small, [])
    await shoot('phone-dark')
    await view.getByRole('button', { name: 'Side by side' }).click()
    await shoot('phone-beside')
    await bringBack('s307', 'layer')
    await until('the layer is as it was', async () => (await layer('s307')).text === 'Where to next?')
    await until('its line goes', async () => (await view.locator('[data-mark="s307"]').count()) === 0)
    await page.emulateMedia({ colorScheme: 'light' })
    await shoot('phone-light')
    await view.getByRole('button', { name: 'Close' }).click()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await compare('First')
    await row('s303').click()
    await picture('was').getByText('Where to next?').waitFor()
    await page.waitForTimeout(300)
    await shoot('beside-dark')
    await page.keyboard.press('Escape')
    await page.emulateMedia({ colorScheme: 'light' })
  })

  await step('people decide what a folder and the design both changed, and sync goes on', async () => {
    const folder = join(at, 'design')
    const path = (name) => join(folder, 'screens', name)
    const run = (args) => {
      const child = start(join(bin, 'blooddesign'), args, { cwd: at })
      return new Promise((done) => child.on('exit', (status) => done({ status, said: child.said })))
    }
    const linked = await run(['link', `${home}/d/${file}`, 'design'])
    assert.equal(linked.status, 0, linked.said)
    const sync = start(join(bin, 'blooddesign'), ['sync', '--watch', 'design'], { cwd: at })
    await until('the watch begins', () => sync.said.includes('in step'))
    const text = readFileSync(path('search.json'), 'utf8')
    writeFileSync(path('search.json'), text.replace('Where to next?', 'Where shall we go?').replace('"Mountains"', '"Lakes"'))
    const values = readFileSync(join(folder, 'values.json'), 'utf8')
    writeFileSync(join(folder, 'values.json'), values.replace('#0b7a53', '#5b2a86'))
    await change([set('s307', 'text', 'Pick a place'), set('fresh', 'text', 'Hills'), { op: 'set_token', token: { name: 'accent', value: '#1d4ed8', dark: '#0b7a53', kind: 'color' } }])
    const bar = page.locator('.deciding')
    await bar.getByText('3 to decide').waitFor()
    await until('the terminal says where', () => sync.said.includes(`in the page: ${home}/d/${file}`))
    await shoot('deciding')
    // One of the two sides changes again: it is asked again.
    await change([set('fresh', 'text', 'Woods')])
    await page.route('**/asked/*', (route) => (route.request().method() === 'GET' ? route.abort() : route.continue()))
    await bar.getByRole('button', { name: 'Decide' }).click()
    await view.getByRole('alert').waitFor()
    await page.unroute('**/asked/*')
    await view.getByRole('button', { name: 'Try again' }).click()
    const conflict = (name) => view.locator('[data-conflict]', { hasText: name })
    await conflict('Woods').or(conflict('Lakes')).waitFor()
    await conflict('Where shall we go?').click()
    await picture('base').getByText('Where to next?').waitFor()
    await picture('design').getByText('Pick a place').waitFor()
    await picture('folder').getByText('Where shall we go?').waitFor()
    await view.locator('[data-side="folder"] .mark').waitFor()
    await shoot('choose-light')
    await until('the folder asked about the woods', async () => JSON.stringify(await send('GET', `/api/files/${file}/asked`)).includes('Woods'))
    await view.getByRole('button', { name: 'Take theirs' }).click()
    await view.getByText('2 of 3 to decide.').waitFor()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.reload()
    await bar.getByText('2 to decide').waitFor()
    await shoot('deciding-phone')
    await bar.getByRole('button', { name: 'Decide' }).click()
    await conflict('accent').click()
    await view.getByText('#5b2a86').waitFor()
    await shoot('choose-value')
    // With the keyboard: the button after the list.
    await view.getByRole('button', { name: 'Keep ours' }).focus()
    await page.keyboard.press('Enter')
    await view.getByText('1 of 3 to decide.').waitFor()
    await picture('design').getByText('Woods').waitFor()
    await shoot('choose-phone')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone')
    await view.getByRole('button', { name: 'Keep ours' }).click()
    await view.getByText('Nothing is left to decide').waitFor()
    await shoot('choose-done')
    await view.getByRole('button', { name: 'Back to the design' }).click()
    await bar.waitFor({ state: 'detached' })
    assert.equal((await layer('s307')).text, 'Where shall we go?')
    const got = readFileSync(path('search.json'), 'utf8')
    assert.ok(got.includes('Where shall we go?') && got.includes('"Woods"') && !got.includes('Lakes'))
    const { tokens } = await design()
    assert.equal(tokens.find((t) => t.name === 'accent').value, '#1d4ed8')
    assert.ok(readFileSync(join(folder, 'values.json'), 'utf8').includes('#1d4ed8'))
    // Without a watch, the next run takes what was decided.
    sync.kill()
    await until('the watch ends', () => !running.has(sync))
    writeFileSync(path('search.json'), got.replace('"Woods"', '"Lakes"'))
    await change([set('fresh', 'text', 'Hills')])
    const first = await run(['sync', 'design'])
    assert.equal(first.status, 1)
    assert.match(first.said, /the folder has "Lakes", and the design has "Hills"/)
    const [{ id, conflicts }] = await send('GET', `/api/files/${file}/asked`)
    await send('POST', `/api/files/${file}/asked/${id}`, { conflict: conflicts[0].id, side: 'folder' })
    const second = await run(['sync', 'design'])
    assert.equal(second.status, 0, second.said)
    assert.equal((await layer('fresh')).text, 'Lakes')
    assert.deepEqual(await send('GET', `/api/files/${file}/asked`), [])
  })

  assert.deepEqual(troubles, [])
} catch (error) {
  console.error(troubles, [...running].map((child) => child.said.split('\n').filter((line) => !/ -> [23]\d\d /.test(line)).slice(-20).join('\n')))
  throw error
} finally {
  await browser?.close()
  for (const child of running) child.kill()
  rmSync(at, { recursive: true, force: true })
}
