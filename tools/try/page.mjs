// Uses the page as people do, in a real browser: the server and model.mjs have to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const home = process.env.SERVER ?? 'http://localhost:8080'
const model = process.env.MODEL ?? 'http://127.0.0.1:9444'
const kept = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...globSync(kept)].findLast((path) => globSync(path).length > 0),
})
const troubles = []
const watch = (page) => {
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  // The typefaces that we offer come from here.
  page.on('request', (request) => /google|gstatic/.test(new URL(request.url()).host) && troubles.push(`${request.url()} is asked by ${page.url()}`))
  page.setDefaultTimeout(15_000)
  return page
}
const step = async (name, run) => {
  const begin = performance.now()
  await run()
  console.log(`${name}: ${Math.round(performance.now() - begin)} ms`)
}
/** Asks again until it is so: changes travel, and pictures of the design come a frame later. */
const until = async (ask, is, what) => {
  let got
  for (let i = 0; i < 80; i++) {
    got = await ask()
    if (is(got)) return got
    await new Promise((done) => setTimeout(done, 100))
  }
  assert.fail(`${what}: ${JSON.stringify(got)}`)
}
const drag = async (page, ...points) => {
  const [first, ...rest] = points
  await page.mouse.move(...first)
  await page.mouse.down()
  for (const at of rest) await page.mouse.move(...at, { steps: 4 })
  await page.mouse.up()
}
/** Opens the demo, and waits until the editor has fitted it into the window. */
const demo = async (page) => {
  await page.goto(`${home}/try?sample=ferry`)
  await page.locator('.world >> text=Hold my seats').waitFor()
  await page.waitForFunction(() => !['', 'scale(1)'].includes(document.querySelector('.world').style.transform.match(/scale.*/)?.[0] ?? ''))
}
/** The browser of the CI has no graphics card, and its renderer says so. This lets the painter start all the same. */
const withCard = async (context) => {
  await context.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, wishes) {
      return real.call(this, kind, wishes && { ...wishes, failIfMajorPerformanceCaveat: false })
    }
    const name = WebGL2RenderingContext.prototype.getParameter
    WebGL2RenderingContext.prototype.getParameter = function (what) {
      return what === 0x9246 ? 'A graphics card' : name.call(this, what)
    }
  })
  return context
}
/** SHOTS names a folder for pictures, to look at. */
const shoot = async (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
const titles = (page) => page.locator('.line .title').allInnerTexts()
const drawn = (page) => page.locator('.world [data-kind]').count()
const middle = (page) =>
  page.evaluate(() => {
    const [x, y, z] = (document.querySelector('.world').style.transform.match(/-?[\d.]+/g) ?? []).map(Number)
    const { width, height } = document.querySelector('.stage').getBoundingClientRect()
    return [(width / 2 - x) / z, (height / 2 - y) / z].map(Math.round)
  })

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = watch(await context.newPage())

  await step('an engine that arrives damaged loads again, and one that does not come says why', async () => {
    const lossy = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const phone = watch(await lossy.newPage())
    let asked = 0
    await phone.route('**/engine.wasm*', async (route) => {
      if (asked++ > 0) return route.continue()
      const whole = await (await route.fetch()).body()
      await route.fulfill({ status: 200, contentType: 'application/wasm', body: whole.subarray(0, 1000) })
    })
    await demo(phone)
    assert.ok(asked > 1, 'the engine is asked for again')
    await phone.unroute('**/engine.wasm*')
    await phone.route('**/engine.wasm*', (route) => route.abort())
    await phone.reload()
    await phone.locator('.lost [role=alert]', { hasText: /The editor did not load \(.+\)\. Check/ }).waitFor()
    await phone.unroute('**/engine.wasm*')
    await phone.click('.lost button')
    await phone.locator('.world >> text=Hold my seats').waitFor()
    await lossy.close()
  })

  await step('without an account, a look changes the whole design', async () => {
    await page.goto(`${home}/try?sample=ferry`)
    await page.locator('.world >> text=Hold my seats').waitFor()
    const ground = () => page.evaluate(() => getComputedStyle(document.querySelector('.world .n')).backgroundColor)
    const before = await ground()
    await page.click('.left .tabs >> text=Library')
    await page.click('.kinds >> text=Looks')
    await page.locator('.look', { hasText: 'Hard block' }).click()
    await until(ground, (now) => now === 'rgb(255, 243, 214)', 'the ground')
    await page.locator('.stage').focus()
    await page.keyboard.press('Control+z')
    await until(ground, (now) => now === before, 'the ground after undo')
  })

  await step('moving the view changes nothing but its layers', async () => {
    await demo(page)
    await page.locator('.world >> text=Hold my seats').click()
    await page.locator('.rim:visible').first().waitFor()
    const gap = () =>
      page.evaluate(() => {
        const [rim, node] = ['.rim:not(.soft, .home, .told, .theirs)', '.world [data-id]'].map((of) => document.querySelector(of).getBoundingClientRect())
        return [rim.x - node.x, rim.y - node.y].map(Math.round)
      })
    const [place, apart] = [await middle(page), await gap()]
    const { x, y } = await page.locator('.stage').boundingBox()
    await page.mouse.move(x + 30, y + 300)
    // The buttons above a frame stay a moment after the pointer has left it.
    await page.waitForTimeout(600)
    await page.evaluate(() => {
      window.changed = new Set()
      const seer = new MutationObserver((all) => all.forEach((one) => window.changed.add(one.target.className)))
      seer.observe(document.querySelector('.stage'), { subtree: true, childList: true, attributes: true, characterData: true })
    })
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(x + 90, y + 340, { steps: 8 })
    await until(() => middle(page), (now) => now[0] < place[0] && now[1] < place[1], 'the view')
    await page.mouse.up({ button: 'middle' })
    assert.deepEqual(await page.evaluate(() => [...window.changed].sort()), ['grabbed', 'notes', 'over', 'world dy'])
    assert.deepEqual(await gap(), apart, 'the rim stays on what is picked')
  })

  await step('no plans without payments, and an invitation where accounts are closed', async () => {
    await page.goto(home)
    await page.locator('.hero').waitFor()
    assert.equal(await page.locator('#plans, [href="#plans"]').count(), 0)
    await page.route('**/api/me', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...(await response.json()), open: false } })
    })
    await page.goto(`${home}/signup`)
    await page.getByRole('heading', { name: 'Invite only' }).waitFor()
    assert.equal(await page.locator('[name=email]').count(), 0)
    await page.click('text=My address is on the list')
    await page.locator('[name=email]').waitFor()
    await page.unroute('**/api/me')
  })

  await step('analytics only after a yes, without ids and names', async () => {
    const other = watch(await (await browser.newContext()).newPage())
    const sent = []
    await other.route('**/api/me', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...(await response.json()), umami: 'a-website' } })
    })
    // A stand-in for the script of Umami, which gives all that it sends to beforeSend.
    await other.exposeFunction('sent', (payload) => sent.push(payload))
    await other.route('**/u/script.js', (route) => {
      sent.push('script')
      return route.fulfill({
        contentType: 'text/javascript',
        body: `const send = (name) => { const payload = umamiConfig.beforeSend('event', { url: location.href, referrer: location.href, title: 'A secret name', name }); if (payload) sent(payload) }
          window.umami = { track: send, identify: () => {} }; send('')`,
      })
    })
    await other.goto(`${home}/s/a-secret?page=1`)
    await other.click('.ask-insights >> text=No')
    await other.reload()
    await other.locator('.wait, .sign, main').first().waitFor()
    assert.equal(await other.locator('.ask-insights').count(), 0)
    assert.deepEqual(sent, [])
    // The landing page has nothing that counts, so the question comes on the pages of the app.
    await other.goto(`${home}/login`)
    await other.click('text=Analytics')
    await other.click('.ask-insights >> text=Yes')
    await until(() => sent.length, (n) => n === 2, 'the script and the first view')
    await other.goto(`${home}/s/a-secret?page=1`)
    await until(() => sent.length, (n) => n === 4, 'a view with a secret')
    assert.equal(sent[3].url, '/s')
    assert.ok(!JSON.stringify(sent).includes('secret'))
    await other.goto(`${home}/login`)
    await until(() => sent.length, (n) => n === 6, 'the login again')
    await other.click('text=Analytics')
    await other.click('.ask-insights >> text=No')
    await other.evaluate(() => window.umami.track('after the no'))
    assert.equal(sent.length, 6)
    await other.context().close()
  })

  await step('the whole app in light and dark', async () => {
    const now = () => page.evaluate(() => document.documentElement.dataset.look)
    await page.goto(home)
    for (const [choice, look] of [['Dark', 'dark'], ['Light', 'light']]) {
      await page.click('.landing [aria-label="Light or dark"]')
      await page.locator('.menu button', { hasText: choice }).click()
      assert.equal(await now(), look)
      // The app has the same choice.
      await page.goto(`${home}/login`)
      assert.equal(await now(), look)
      await page.goto(home)
    }
    await page.goto(`${home}/try?sample=ferry`)
    await page.click('.top [aria-label="Light or dark"]')
    await page.locator('.menu button', { hasText: /: dark/ }).click()
    assert.equal(await now(), 'dark')
    await page.evaluate(() => localStorage.removeItem('look'))
  })

  await step('an agent of a visitor without an account', async () => {
    await page.goto(`${home}/try?connect&sample=ferry`)
    await page.click('text=Make a key for my agent')
    const line = await page.locator('[aria-label="How to connect it"]').inputValue()
    const key = line.match(/Bearer (dy_\w+)/)?.[1]
    const tool = async (name, args = {}) => {
      const res = await fetch(`${home}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      })
      return (await res.json()).result.content[0]
    }
    const design = (await tool('list_designs')).text.split(' ')[0]
    await tool('read_design', { design })
    await page.locator('text=Your agent is here').waitFor()
    await page.click('dialog [aria-label=Close]')
    const drawn = (await tool('draw', { design, html: '<div style="width:300px;height:200px;background:#fff"><p>From outside</p></div>' })).text
    await page.locator('.world >> text=From outside').waitFor()
    const node = drawn.match(/[a-z0-9]{5}-\w+/)[0]
    // It has a cursor with its name at what it drew, and one can follow it.
    assert.equal((await page.locator('.cursor.agent').innerText()).trim(), 'Your agent')
    await until(() => page.locator('.rim.theirs:visible').count(), (n) => n === 1, 'what the agent changed')
    await page.click('.faces')
    await page.locator('.people', { hasText: 'Agent · On this page' }).waitFor()
    await page.click('[aria-label="Follow Your agent"]')
    await page.mouse.wheel(0, 0)
    await tool('draw', { design, html: '<div style="position:absolute;left:6000px;top:4000px;width:300px;height:200px;background:#fff"><p>Far away</p></div>' })
    await until(
      () => page.evaluate(() => {
        const far = [...document.querySelectorAll('.world p, .world [data-kind=text]')].find((el) => el.textContent === 'Far away')?.getBoundingClientRect()
        return far && far.left > 0 && far.top > 0 && far.right < innerWidth && far.bottom < innerHeight
      }),
      (is) => is === true,
      'the view goes along with the agent',
    )
    await page.click('.following button')
    // What lies on a screen has its name above it only while it is picked, and the screen keeps its own.
    const things = { Screen: [6000, 5000, 800, 600], Mark: [6050, 5200, 300, 60], Beside: [6900, 5000, 300, 600], Arrow: [6700, 4900, 60, 300] }
    const html = Object.entries(things).map(([name, [, , w, h]]) => `<div data-name="${name}" style="width:${w}px;height:${h}px;background:#cde">${name === 'Screen' ? '<p>Drivers</p>' : ''}</div>`)
    await tool('draw', { design, html: html.join('') })
    // New frames get a free place, so they go to theirs afterwards.
    const outline = (await tool('read_design', { design })).text
    const edits = Object.entries(things).map(([name, [left, top]]) => ({ id: outline.match(new RegExp(`(\\S+) "${name}"`))[1], style: { left: `${left}px`, top: `${top}px` } }))
    await tool('edit_nodes', { design, edits })
    await page.locator('.world [data-id]').nth(5).waitFor()
    const names = async () => (await page.locator('.note.label').allInnerTexts()).filter((name) => /Screen|Mark|Beside|Arrow/.test(name)).sort().join()
    await until(names, (all) => all === 'Arrow,Beside,Screen', 'names above what lies on nothing')
    await page.click('.left .tabs >> text=Layers')
    await page.locator('.line .title', { hasText: 'Mark' }).click()
    await until(names, (all) => all === 'Arrow,Beside,Mark,Screen', 'the name of what is picked')
    // Only a screen has buttons, and only while the pointer is on it or on them.
    const buttons = (n, what) => until(() => page.locator('.deeds').count(), (now) => now === n, what)
    const over = (name) => page.locator('.note.label', { hasText: name }).hover()
    await page.keyboard.press('Shift+1')
    await buttons(0, 'no buttons without a pointer')
    await over('Beside')
    await page.waitForTimeout(100)
    await buttons(0, 'no buttons above a rectangle')
    await over('Screen')
    await buttons(1, 'the buttons of a screen')
    await page.locator('.deeds [aria-label="Fill the window with Screen"]').hover()
    await page.waitForTimeout(500)
    await buttons(1, 'the buttons while the pointer is on them')
    await shoot(page, 'names')
    await page.keyboard.press('Escape')
    assert.equal((await tool('look', { design, node })).type, 'image')
    // What the visitor does reaches the agent, and all of it is there again after a while.
    await page.locator('.stage').focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Delete')
    await page.waitForFunction(() => !document.querySelector('.world [data-id]'))
    for (let i = 0; i < 40 && (await tool('find_nodes', { design, text: 'From outside' })).text.includes('-'); i++) await page.waitForTimeout(50)
    assert.ok((await tool('find_nodes', { design, text: 'From outside' })).text.startsWith('Nothing'))
    await tool('draw', { design, html: '<p>Again</p>' })
    await page.locator('.world >> text=Again').waitFor()
    await page.goto(`${home}/try?sample=ferry`)
    await page.locator('.world >> text=Again').waitFor()
    page.once('dialog', (d) => d.accept())
    await page.click('[aria-label="Start the demo again"]')
    await page.locator('.world >> text=Hold my seats').first().waitFor()
    for (let i = 0; i < 40; i++) {
      if ((await fetch(`${home}/api/guests/${key}`)).status === 401) return
      await page.waitForTimeout(50)
    }
    assert.fail('the copy on the server is still there')
  })

  await step('an account and a design', async () => {
    await page.goto(`${home}/signup`)
    await page.fill('[name=email]', `page-${Date.now()}@yard.test`)
    await page.fill('[name=name]', 'Ada')
    await page.fill('[name=password]', 'long enough password')
    await page.click('button[type=submit]')
    await page.waitForURL('**/w/**')
    await page.click('.side >> text=Settings')
    await page.click('.pills >> text=AI models')
    await page.click('text=Add a model')
    await page.click('dialog >> text=Custom')
    await page.fill('[name=address]', `${model}/v1`)
    await page.fill('dialog [name=model]', 'pretend')
    await page.fill('[name=key]', 'k')
    await page.click('dialog button[type=submit]')
    await page.locator('.lines strong').first().waitFor()
    await page.goto(home)
    await page.click('text=New design')
    await page.fill('dialog [name=name]', 'Tried')
    await page.click('dialog button[type=submit]')
    await page.locator('.stage').waitFor()
  })

  await step('drawing by hand', async () => {
    await page.click('.left .tabs >> text=Layers')
    await page.keyboard.press('f')
    await drag(page, [450, 200], [900, 600])
    await page.keyboard.press('r')
    await drag(page, [500, 250], [600, 330])
    await page.keyboard.press('t')
    await page.mouse.click(700, 280)
    await page.keyboard.type('Hello yard')
    await page.keyboard.press('Escape')
    await until(() => titles(page), (all) => all.length === 3 && all.includes('Hello yard'), 'the layers')
    await page.keyboard.press('Control+z')
    await until(() => titles(page), (all) => all.length === 2, 'the layers after undo')
    await page.keyboard.press('Control+Shift+z')
    await until(() => titles(page), (all) => all.length === 3, 'the layers after redo')
  })

  await step('shadows, fills, blur and blend, and their style on another layer', async () => {
    const box = (i, key) => page.evaluate(([i, key]) => document.querySelectorAll('.world [data-kind]')[i].style.getPropertyValue(key), [i, key])
    const part = (name) => page.locator('.part-of', { has: page.locator('h3', { hasText: name }) })
    const add = async (name, what, choice) => {
      await part(name).locator('.btn', { hasText: what }).click()
      await page.locator('.menu button', { hasText: choice }).click()
    }
    const fill = async (name, value) => {
      await page.getByLabel(name, { exact: true }).fill(value)
      await page.getByLabel(name, { exact: true }).press('Enter')
    }
    await page.keyboard.press('Escape')
    await page.mouse.click(550, 290)
    await page.locator('.folder', { hasText: 'Effects' }).click()
    await add('Effects', 'Shadow', 'Middle')
    await add('Effects', 'Shadow', 'Inside')
    await fill('Shadow spread', '2')
    await until(() => box(1, 'box-shadow'), (v) => /1px 3px 2px inset, .* 0px 4px 12px$/.test(v), 'two shadows')
    await page.getByLabel('Move shadow 2 up').click()
    await until(() => box(1, 'box-shadow'), (v) => v.endsWith('inset'), 'the shadows in another order')
    await page.getByLabel('Blend mode').selectOption('multiply')
    await page.getByLabel(/^Blur of what is behind/).fill('6')
    await page.getByLabel(/^Blur of what is behind/).press('Enter')
    await add('Fill', 'Fill', 'Gradient')
    await add('Fill', 'Fill', 'Colour')
    await until(() => box(1, 'background-image'), (v) => v.split('linear-gradient').length === 3, 'two fills')
    await page.keyboard.press('Control+Alt+c')
    await page.click('.line >> text=Hello yard')
    await page.locator('.stage').focus()
    await page.keyboard.press('Control+Alt+v')
    await until(() => box(2, 'backdrop-filter'), (v) => v === 'blur(6px)', 'the pasted style')
    // A text has no fill, and one step takes all of it back.
    assert.equal(await box(2, 'background-image'), '')
    await page.keyboard.press('Control+z')
    await until(async () => [await box(2, 'backdrop-filter'), await box(2, 'box-shadow')].join(''), (v) => v === '', 'the text after undo')
    await shoot(page, 'effects')
  })

  await step('pages as tabs above the canvas, whatever panel is open', async () => {
    const tabs = page.locator('nav.pages button[aria-pressed]')
    await page.click('.left .tabs >> text=Agent')
    await page.getByLabel('New page').click()
    await until(() => drawn(page), (n) => n === 0, 'the new page')
    await tabs.last().dblclick()
    await page.keyboard.type('Second')
    await page.keyboard.press('Enter')
    await until(() => tabs.allInnerTexts(), (all) => all.join() === 'Page 1,Second', 'the names')
    await tabs.first().click()
    await until(() => drawn(page), (n) => n === 3, 'the first page again')
    // A link can open one page, and leads to all of them.
    await page.locator('.top >> text=Share').click()
    await page.click('text=Everyone with the link')
    await page.getByLabel('The page that the link opens').selectOption({ label: 'Second' })
    const guest = watch(await (await browser.newContext()).newPage())
    await page.waitForFunction(() => document.querySelector('[aria-label="The link"]').value.includes('?page='))
    await guest.goto(await page.getByLabel('The link', { exact: true }).inputValue())
    await guest.locator('nav.pages [aria-pressed=true]', { hasText: 'Second' }).waitFor()
    await shoot(page, 'share')
    await guest.click('nav.pages >> text=Page 1')
    await until(() => drawn(guest), (n) => n === 3, 'what a guest sees')
    assert.ok(!guest.url().includes('page='))
    await guest.context().close()
    await page.keyboard.press('Escape')
    // Building and saving take the frames of all pages.
    await tabs.last().click()
    await page.keyboard.press('f')
    await drag(page, [500, 250], [800, 500])
    await until(() => drawn(page), (n) => n === 1, 'a frame on the second page')
    await tabs.first().click()
    await page.keyboard.press('Escape')
    await page.click('header >> text=Build')
    await until(() => page.locator('.build-task').inputValue(), (task) => /page “Page 1”:[^]*page “Second”:/.test(task), 'the task')
    await shoot(page, 'build-pages')
    await page.locator('.screens label', { hasText: 'Second' }).click()
    assert.ok(!(await page.locator('.build-task').inputValue()).includes('Second'))
    await page.keyboard.press('Escape')
    for (const format of ['PNG', 'Web page (HTML)', 'React', 'Scene for Godot']) {
      await page.click('header >> text=Export')
      await page.click('text=All pages, or some of them')
      await page.getByLabel('Save as').selectOption({ label: format })
      if (format === 'PNG') await shoot(page, 'export')
      const [saved] = await Promise.all([page.waitForEvent('download'), page.click('dialog >> text="Export"')])
      const bytes = readFileSync(await saved.path()).toString('latin1')
      assert.ok(saved.suggestedFilename() === 'Tried.zip' && bytes.includes('1 Page 1/') && bytes.includes('2 Second/'), format)
    }
    // One file with a slide for each frame. Nothing in it is compressed, so its words can be read.
    await page.click('header >> text=Export')
    await page.click('text=All pages, or some of them')
    await page.getByLabel('Save as').selectOption({ label: 'PowerPoint' })
    const [slides] = await Promise.all([page.waitForEvent('download'), page.click('dialog >> text="Export"')])
    assert.equal(slides.suggestedFilename(), 'Tried.pptx')
    const deck = readFileSync(await slides.path()).toString('latin1')
    assert.ok(deck.includes('ppt/slides/slide2.xml') && deck.includes('<a:t>'), 'slides with words')
    // One thing as a picture, in the size that somebody wants.
    await page.click('.left .tabs >> text=Layers')
    await page.locator('.line .title', { hasText: 'Frame' }).click()
    const { width } = await page.evaluate(() => document.querySelector('.world [data-kind=frame]').getBoundingClientRect())
    await page.click('header >> text=Export')
    await page.click('text=JPG, WebP or another size')
    await page.getByLabel('Save as').selectOption({ label: 'JPG' })
    await page.getByLabel('Size').selectOption({ label: '3x' })
    const [saved] = await Promise.all([page.waitForEvent('download'), page.click('dialog >> text="Export"')])
    assert.equal(saved.suggestedFilename(), 'Frame@3x.jpg')
    const jpeg = `data:image/jpeg;base64,${readFileSync(await saved.path()).toString('base64')}`
    const zoom = await page.evaluate(() => Number(document.querySelector('.world').style.transform.match(/scale\((.*)\)/)[1]))
    const got = await page.evaluate((src) => new Promise((done) => { const it = new Image(); it.onload = () => done(it.width); it.src = src }), jpeg)
    assert.ok(Math.abs(got - (width / zoom) * 3) < 4, `${got} pixels for ${width / zoom}`)
    await tabs.last().click({ button: 'right' })
    await page.click('text=Delete the page')
    await until(() => tabs.count(), (n) => n === 1, 'one page')
    await page.click('.left .tabs >> text=Layers')
  })

  const other = watch(await context.newPage())
  await step('two people at once', async () => {
    await other.setViewportSize({ width: 1100, height: 700 })
    await other.goto(page.url())
    await until(() => drawn(other), (n) => n === 3, 'what the other sees')
    await page.mouse.click(550, 290)
    await until(() => other.locator('.rim.theirs:visible').count(), (n) => n === 1, 'what the first picked')
    await other.click('.faces')
    await other.locator('.people button').first().click()
    await until(() => other.locator('.people').count(), (n) => n === 0, 'the list closes')
    await page.mouse.wheel(300, 200)
    await until(
      async () => [await middle(page), await middle(other)],
      ([a, b]) => Math.abs(a[0] - b[0]) < 2 && Math.abs(a[1] - b[1]) < 2,
      'the views',
    )
    // Whoever is followed sees that, and cannot follow back.
    await page.click('.faces')
    await page.locator('.people button:disabled', { hasText: 'Follows you' }).waitFor()
    await page.keyboard.press('Escape')
    await until(() => page.locator('.people').count(), (n) => n === 0, 'Escape closes the list')
    // A phone has the same list, and a touch outside only closes it.
    const size = other.viewportSize()
    await other.setViewportSize({ width: 390, height: 844 })
    await other.click('.faces')
    await other.locator('.people [aria-label^="Stop following"]').waitFor()
    await other.mouse.click(200, 700)
    await until(() => other.locator('.people').count(), (n) => n === 0, 'a touch outside closes the list')
    assert.equal(await other.locator('.following').count(), 1)
    await other.setViewportSize(size)
  })

  await step('an image shows the part that somebody chose', async () => {
    const own = watch(await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage())
    await demo(own)
    await own.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 800
      c.height = 200
      const g = c.getContext('2d')
      for (const [i, colour] of ['#ff0000', '#00ff00', '#0000ff', '#ffff00'].entries()) {
        g.fillStyle = colour
        g.fillRect(i * 200, 0, 200, 200)
      }
      const data = new DataTransfer()
      data.setData('text/plain', `<img src="${c.toDataURL()}" data-name="Stripes" style="width:200px;height:200px">`)
      document.querySelector('.stage').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
    })
    const image = own.locator('.world img[data-kind=image]').last()
    const look = () => image.evaluate((el) => ({ ...Object.fromEntries(['left', 'width', 'objectPosition'].map((k) => [k, el.style[k]])), cut: el.parentElement.style.overflow }))
    const centre = async (place) => {
      const { x, y, width, height } = await place.boundingBox()
      return [x + width / 2, y + height / 2]
    }
    await image.waitFor()
    await own.waitForTimeout(300)
    const at = await centre(image)
    const before = await look()
    // Only moved: the image stays one layer.
    await own.mouse.dblclick(...at)
    await own.locator('.crop').waitFor()
    await drag(own, at, [at[0] + 2000, at[1]])
    await own.keyboard.press('Enter')
    await until(look, (now) => now.objectPosition === '0% 50%', 'the left end')
    // Escape changes nothing.
    await own.mouse.dblclick(...at)
    await drag(own, at, [at[0] - 60, at[1]])
    await own.keyboard.press('Escape')
    assert.equal(await own.locator('.crop, .crop-bar').count(), 0)
    assert.equal((await look()).objectPosition, '0% 50%')
    // Zoomed: a frame cuts it off, and both are one thing for the pointer.
    await own.mouse.dblclick(...at)
    await own.getByLabel('Zoom of the image').fill('0.30103')
    await shoot(own, 'crop')
    await own.click('.crop-bar >> text=Done')
    const kept = await until(look, (now) => now.width === '800%', 'twice as large')
    assert.equal(kept.cut, 'hidden')
    await own.mouse.dblclick(...at)
    await own.locator('.crop').waitFor()
    await own.keyboard.press('Enter')
    assert.deepEqual(await look(), kept)
    // Each time was one step.
    await own.keyboard.press('Control+z')
    await until(look, (now) => now.objectPosition === '0% 50%' && now.width === '200px', 'the first step back')
    await own.keyboard.press('Control+z')
    await until(look, (now) => JSON.stringify(now) === JSON.stringify(before), 'the second step back')
    await own.context().close()
  })

  await step('the buttons above a frame', async () => {
    await page.mouse.move(700, 400)
    await page.mouse.wheel(-300, -200)
    await page.locator('.note.label').first().hover()
    await page.locator('.deeds').first().getByLabel(/^Fill the window/).click()
    await page.locator('.note.label').first().hover()
    await page.locator('.deeds').first().getByLabel(/^Play/).click()
    await page.locator('.play iframe').waitFor()
    await page.keyboard.press('Escape')
    await shoot(page, 'deeds')
    await page.getByLabel('Play from a frame').click()
    await page.locator('.menu button').first().click()
    await page.locator('.play iframe').waitFor()
    await page.keyboard.press('Escape')
  })

  await step('options of a page, and one of them wins', async () => {
    await page.locator('.note.label').first().hover()
    await page.locator('.deeds').first().getByLabel(/^Options of/).click()
    await page.getByLabel('Who draws them').selectOption('copies')
    await shoot(page, 'options')
    await page.click('text=Make the copies')
    await until(() => page.locator('.note.label b').allInnerTexts(), (all) => all.sort().join() === 'A,B,C', 'the names of the options')
    await until(() => drawn(other), (n) => n === 12, 'the options, as the other sees them')
    await page.locator('.line .title', { hasText: 'Frame' }).last().click({ button: 'right' })
    await page.locator('.menu >> text=Options to choose from').click()
    await until(() => page.locator('.options iframe').count(), (n) => n === 4, 'the options side by side')
    assert.deepEqual(await page.locator('.options header strong').allInnerTexts(), ['Now', 'A', 'B', 'C'])
    await page.locator('.options section').nth(2).getByText('Vote').click()
    await page.locator('.options .voters .face').waitFor()
    // Somebody without an account votes with the link of the design.
    const link = await page.evaluate(async (file) => {
      const { csrf } = await (await fetch('/api/me')).json()
      const headers = { 'content-type': 'application/json', 'x-csrf-token': csrf }
      return (await (await fetch(`/api/files/${file}/share`, { method: 'POST', headers, body: '{"on":true}' })).json()).link
    }, page.url().split('/d/')[1].split('?')[0])
    const guest = await (await browser.newContext()).newPage()
    await guest.goto(`${home}/s/${link}`)
    await guest.click('text=Compare options')
    const second = guest.locator('.options section').nth(2)
    await second.getByRole('button', { name: '1' }).click()
    await second.getByRole('button', { name: '2', pressed: true }).waitFor()
    await shoot(guest, 'compare-by-link')
    await guest.reload()
    await guest.click('text=Compare options')
    await second.getByRole('button', { name: '2', pressed: true }).waitFor()
    await guest.context().close()
    await page.locator('.options .voters').getByText('1 by link').waitFor()
    await shoot(page, 'compare')
    await page.locator('.options section').nth(2).getByText('Use this one').click()
    await until(() => drawn(page), (n) => n === 3, 'the one that won')
    await page.locator('text=Set aside').first().waitFor()
    await page.keyboard.press('Control+z')
    await until(() => drawn(page), (n) => n === 12, 'all of them after undo')
    await page.keyboard.press('Control+z')
    await until(() => drawn(page), (n) => n === 3, 'the page before the options')
    await page.keyboard.press('Shift+1')
  })

  await step('from a design to a build', async () => {
    await page.click('header >> text=Build')
    assert.match(await page.locator('.build-task').inputValue(), /1\. Call get_principles[^]*2\. Call read_design/)
    await page.locator('.build >> text=Copy the task').click()
    const file = page.url().split('/d/')[1].split('?')[0]
    await page.evaluate(async (design) => {
      const me = await (await fetch('/api/me')).json()
      const headers = { 'content-type': 'application/json', 'x-csrf-token': me.csrf }
      const { link } = await (await fetch(`/api/workspaces/${me.workspaces[0].id}/keys`, { method: 'POST', headers, body: '{"name":"Coder"}' })).json()
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read_design', arguments: { design } } })
      await fetch('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${link}` }, body })
    }, file)
    await page.locator('.build >> text=Coder reads the design').waitFor()
    await page.locator('.build >> text=Coder is connected').waitFor()
    await shoot(page, 'build')
    await page.keyboard.press('Escape')
  })

  await step('a live line that says nothing', async () => {
    const alone = watch(await context.newPage())
    await alone.route('**/events', () => {})
    await alone.goto(page.url())
    await until(() => drawn(alone), (n) => n === 3, 'the design without the live line')
    for (const x of [620, 700]) {
      await alone.keyboard.press('r')
      await drag(alone, [x, 420], [x + 50, 470])
      await new Promise((done) => setTimeout(done, 300))
    }
    await until(() => drawn(page), (n) => n === 5, 'what the others see of it')
    await alone.keyboard.press('Control+z')
    await alone.keyboard.press('Control+z')
    await until(() => drawn(page), (n) => n === 3, 'what the others see after undo')
    await alone.close()
  })

  await step('a page that closes loses nothing', async () => {
    await other.mouse.wheel(0, 40)
    await other.route('**/changes', async (route) => {
      await new Promise((done) => setTimeout(done, 600))
      await route.continue().catch(() => undefined)
    })
    await other.keyboard.press('r')
    await drag(other, [400, 560], [470, 640])
    await new Promise((done) => setTimeout(done, 250))
    await other.keyboard.press('t')
    await other.mouse.click(520, 600)
    await other.keyboard.type('Last words')
    await other.close({ runBeforeUnload: true })
    await until(() => drawn(page), (n) => n === 5, 'the last box and text')
    await until(() => titles(page), (all) => all.includes('Last words'), 'the last words')
    await until(() => page.locator('.faces .face').count(), (n) => n === 0, 'who is there')
  })

  await step('a live line that is refused once', async () => {
    const broken = watch(await context.newPage())
    let refused = 0
    await broken.route('**/events', (route) => (refused++ === 0 ? route.fulfill({ status: 502, body: '' }) : route.continue()))
    await broken.goto(page.url())
    await until(() => drawn(broken), (n) => n === 5, 'the design')
    await until(() => refused, (n) => n >= 2, 'another try')
    await until(() => page.locator('.faces .face').count(), (n) => n === 1, 'who is there')
    await page.keyboard.press('Escape')
    await page.keyboard.press('r')
    await drag(page, [620, 420], [680, 470])
    await until(() => drawn(broken), (n) => n === 6, 'what comes over the new line')
    await broken.close()
  })

  await step('the agent, with a skill', async () => {
    await page.click('.left .tabs >> text=Agent')
    await page.locator('.ask textarea').click()
    await page.keyboard.type('For a bakery /pric')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.locator('.said.user .with', { hasText: 'Prices' }).waitFor()
    await page.locator('.world >> text=Drawn by a model.').waitFor()
    await page.locator('.said.agent >> text=Done: a card with a greeting.').waitFor()
    // Its whole work goes away at once, and comes back like any other change.
    const card = page.locator('.world >> text=Drawn by a model.')
    await page.getByRole('button', { name: 'Undo changes' }).click()
    await until(() => card.count(), (n) => n === 0, 'the work of the agent, undone')
    await page.locator('text=The changes of the agent are undone.').waitFor()
    await shoot(page, 'undone')
    await page.locator('.ask textarea').blur()
    await page.keyboard.press('ControlOrMeta+z')
    await until(() => card.count(), (n) => n === 1, 'the work of the agent, back again')
  })

  await step('a design system, and a design that uses it', async () => {
    const source = watch(await context.newPage())
    await source.goto(`${home}/`)
    await source.click('text=Design systems')
    await source.click('text=New design system')
    await shoot(source, 'new-system')
    await source.fill('dialog [name=name]', 'House style')
    await source.locator('dialog button[type=submit]').click()
    await source.locator('.world >> text=Table for two').waitFor()
    await source.keyboard.press('Shift+1')
    await source.click('.left .tabs >> text=Library')
    await source.locator('.component-list >> text=6 variants').first().waitFor()
    const picture = source.locator('.component-picture iframe').first()
    await until(() => picture.evaluate((frame) => [frame.style.opacity, frame.contentDocument?.body?.innerText.trim()].join(' ')), (now) => now === '1 Save changes', 'the picture of the button')
    await shoot(source, 'source')

    await page.keyboard.press('Escape')
    await page.click('.left .tabs >> text=Library')
    await page.locator('.component-list button', { hasText: 'Button' }).click()
    const copy = page.locator('.world [data-kind=instance]')
    await copy.waitFor()
    const height = async () => (await copy.boundingBox()).height
    const large = await height()
    await page.getByLabel('size', { exact: true }).selectOption('small')
    await until(height, (h) => h < large, 'the small button')
    await shoot(page, 'variant')

    await source.locator('.note.label', { hasText: 'Button' }).nth(3).click()
    await source.locator('.right >> text=Add a variant').waitFor()
    // The button says which code it is. What cannot be a name is told and not kept.
    await source.locator('.right .folder', { hasText: 'Code' }).click()
    const code = source.locator('.right .part-of', { has: source.locator('.folder', { hasText: 'Code' }) })
    const fill = async (label, text) => {
      await code.getByLabel(label, { exact: true }).fill(text)
      await source.keyboard.press('Tab')
    }
    // On a busy computer a frame comes late. What somebody writes meanwhile has to stay.
    await source.evaluate(() => {
      const next = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (run) => next(() => setTimeout(() => run(performance.now()), 200))
    })
    await fill('From', 'antd')
    await fill('Name', 'button')
    await code.locator('[role=alert]', { hasText: 'is no name of a component' }).waitFor()
    await fill('Name', 'Button')
    await code.locator('[role=alert]').waitFor({ state: 'detached' })
    await fill('Words', 'children')
    await fill('Always', 'htmlType=button')
    await fill('size=small', 'size=small\ntype=primary')
    await shoot(source, 'code')
    assert.equal(await code.getByLabel('size=small', { exact: true }).inputValue(), 'size=small\ntype=primary')
    // The variants of a family share it.
    await source.locator('.note.label', { hasText: 'Button' }).nth(0).click()
    await until(() => code.getByLabel('Always', { exact: true }).inputValue(), (now) => now === 'htmlType=button', 'the link of the family')
    await source.click('text=Publish')
    await source.locator('text=Edition 2 of House style is out').waitFor()
    await page.click('.stale >> text=Update')
    await page.locator('.stale').waitFor({ state: 'detached' })
    await copy.click()
    await page.locator('.right >> text=In code: Button from antd').waitFor()
    await source.close()
  })

  await step('what is outside of the design system, and back into it', async () => {
    const own = watch(await context.newPage())
    await own.goto(`${home}/`)
    await own.click('[aria-label="New design"]')
    await own.fill('dialog [name=name]', 'Keeps to it')
    await own.selectOption('dialog [name=system]', await own.locator('dialog option', { hasText: 'House style' }).getAttribute('value'))
    await own.click('dialog button[type=submit]')
    await own.locator('.stage').waitFor()
    await own.click('.left .tabs >> text=Layers')
    await own.click('.right .tabs >> text=Values')
    const house = own.locator('.part-of', { has: own.locator('h3', { hasText: 'Keep to House style' }) })
    await house.locator('text=Every colour, typeface and shadow comes from House style.').waitFor()
    await shoot(own, 'house-empty')
    const accent = await own.getByLabel('accent, light', { exact: true }).inputValue()
    const near = accent.replace(/.$/, (last) => (last === '0' ? '1' : '0'))

    const box = (i) => own.evaluate((i) => document.querySelectorAll('.world [data-kind]')[i].style.backgroundColor, i)
    const fill = own.getByLabel('Fill', { exact: true })
    for (const [i, color] of [accent, accent, near].entries()) {
      await own.locator('.stage').focus()
      await own.keyboard.press('r')
      await drag(own, [450 + i * 120, 250], [540 + i * 120, 330])
      await own.click('.right .tabs >> text=Design')
      await fill.fill(color)
      await fill.press('Enter')
      await until(() => box(i), (v) => v.startsWith('rgb'), 'a fixed colour')
    }
    const fixed = await box(0)
    await own.locator('.right .mark').click()
    await own.locator('.pop >> text=Use --accent').waitFor()
    await shoot(own, 'house-mark')
    await own.keyboard.press('Escape')

    await own.click('.right .tabs >> text=Values')
    await house.locator('text=3 values are not in the system').waitFor()
    await shoot(own, 'house-list')
    await house.locator('.stray > button:first-child').first().click()
    await until(() => own.locator('.lines-box [aria-selected=true]').count(), (n) => n === 1, 'the picked layer')
    await house.locator('text=Correct all').click()
    await house.locator('text=1 value is not in the system').waitFor()
    assert.deepEqual([await box(0), await box(1)], ['var(--accent)', 'var(--accent)'])
    assert.ok((await box(2)).startsWith('rgb'), 'a similar colour stays')
    await own.locator('.stage').focus()
    await own.keyboard.press('Control+z')
    await until(() => box(0), (v) => v === fixed, 'the first colour after undo')
    assert.equal(await box(1), fixed, 'one step takes all back')
    await house.locator('text=3 values are not in the system').waitFor()
    await house.locator('.stray .btn', { hasText: 'Use --accent' }).last().click()
    await until(() => box(2), (v) => v === 'var(--accent)', 'the similar colour, when somebody asks for it')

    await house.getByLabel('What agents have to do').selectOption({ label: 'Off' })
    await house.locator('.outside-count').waitFor({ state: 'detached' })
    await own.reload()
    await own.click('.right .tabs >> text=Values')
    await house.locator('text=Agents may use any value.').waitFor()
    await own.close()
  })

  await step('on a phone', async () => {
    const phone = watch(await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage())
    await phone.goto(`${home}/try?sample=ferry`)
    await phone.locator('.drawer >> text=Library').tap()
    await phone.locator('.skill').first().waitFor()
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways')

    // Everything in the bar at the top is there as a whole, also with an account, which has the most of it.
    const own = watch(await context.newPage())
    await own.goto(page.url())
    await own.locator('.tools >> [aria-label="Image"]').waitFor()
    // The first page has the design open too, so the bar also has the button that says who is here.
    await own.locator('.faces').waitFor()
    const cut = () =>
      [...document.querySelectorAll('.top :is(button, a, input:not([type=file])), .tabs button')]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }))
        .filter((el) => {
          const { left, right, top, bottom, width, height } = el.getBoundingClientRect()
          const seen = [[left + 2, top + height / 2], [right - 2, top + height / 2]].every(([x, y]) => el.contains(document.elementFromPoint(x, y)))
          return !seen || left < 0 || right > innerWidth || top < 0 || bottom > innerHeight || width < 16
        })
        .map((el) => el.ariaLabel ?? el.textContent)
    for (const width of [320, 390, 430, 759, 760, 820, 1079, 1080, 1280, 1399, 1400, 1440]) {
      await own.setViewportSize({ width, height: 844 })
      await own.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))))
      assert.deepEqual(await own.evaluate(cut), [], `cut off at ${width}`)
      // The menu has the tools that the bar has no room for, and only those.
      const names = ['Move', 'Move the view', 'Frame', 'Box', 'Oval', 'Text', 'Comment', 'Image']
      const shown = await own.locator('.tools > button:visible').evaluateAll((all) => all.map((el) => el.ariaLabel))
      const rest = names.filter((name) => !shown.includes(name))
      if (width === 390 || width === 820 || width === 1080 || width === 1440) await shoot(own, `top-${width}`)
      if (width < 760 && rest.length > 0) {
        const hole = await own.evaluate(() => {
          const last = [...document.querySelectorAll('.tools > button')].filter((el) => el.checkVisibility({ visibilityProperty: true })).at(-1)
          const next = [...document.querySelectorAll('.top .end button')].find((el) => el.checkVisibility())
          return next.getBoundingClientRect().left - last.getBoundingClientRect().right
        })
        assert.ok(hole <= 12, `a hole of ${hole} at ${width}`)
      }
      if (width >= 1400) {
        assert.deepEqual(rest, [])
        continue
      }
      await own.click('[aria-label="More"]')
      const offered = (await own.locator('.menu button').allInnerTexts()).map((text) => text.trim())
      assert.deepEqual(offered.filter((text) => names.includes(text)), rest, `the menu at ${width}`)
      if (width === 390) {
        await shoot(own, 'phone-more')
        assert.ok(offered.includes('Share'))
        await own.click('.menu >> text=Oval')
        assert.equal(await own.locator('.stage').getAttribute('data-tool'), 'oval')
        assert.equal(await own.locator('[aria-label="More"]').getAttribute('aria-pressed'), 'true')
        await own.keyboard.press('v')
      } else await own.keyboard.press('Escape')
    }
    assert.equal(await phone.evaluate(cut).then((all) => all.length), 0, 'cut off without an account')
    await shoot(phone, 'phone-try')
    await own.close()
  })

  await step('WebGL draws the design, and HTML what WebGL cannot', async () => {
    const open = async (options) => {
      const own = watch(await (await withCard(await browser.newContext(options))).newPage())
      await demo(own)
      return own
    }
    const wide = { viewport: { width: 1440, height: 900 } }
    const painted = (own) => own.locator('.stage.by-painter > .paint').count()
    const shown = (own) => own.evaluate(() => getComputedStyle(document.querySelector('.world')).overflow === 'visible')

    const mine = await open(wide)
    await until(() => painted(mine), (n) => n === 1, 'the painter')
    await mine.locator('.stage').focus()
    await mine.keyboard.press('Control+a')
    if (!(await mine.getByLabel('Blend mode').isVisible())) await mine.locator('.folder', { hasText: 'Effects' }).click()
    await mine.getByLabel('Blend mode').selectOption('multiply')
    await until(() => mine.evaluate(() => getComputedStyle(document.querySelector('.world .n')).mixBlendMode), (mode) => mode === 'multiply', 'the blend mode')
    await new Promise((done) => setTimeout(done, 300))
    assert.equal(await painted(mine), 1, 'WebGL draws a blend mode')
    await mine.locator('button', { hasText: /^\s*Fill$/ }).click()
    await mine.getByRole('menuitem', { name: 'Gradient', exact: true }).click()
    const css = mine.getByLabel(/^CSS of /).first()
    await css.waitFor()
    await new Promise((done) => setTimeout(done, 300))
    assert.equal(await painted(mine), 1, 'WebGL draws a gradient')
    await css.fill('url("/sample/lisbon.webp")')
    await css.press('Enter')
    await until(() => mine.locator('.paint').count(), (n) => n === 0, 'HTML for a picture as a fill')
    assert.ok(await shown(mine), 'the elements are seen again')
    await mine.locator('.stage').focus()
    await mine.keyboard.press('Control+z')
    await mine.context().close()

    const lost = await open(wide)
    await until(() => painted(lost), (n) => n === 1, 'the painter before the card goes')
    await lost.evaluate(() => {
      window.same = true
      document.querySelector('.paint').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
    })
    await until(() => lost.locator('.paint').count(), (n) => n === 0, 'HTML when the card has gone')
    assert.ok((await shown(lost)) && (await lost.evaluate(() => window.same)), 'the page goes on without loading again')
    await lost.context().close()

    // The browser ends the page, so nothing says that the painter ended well.
    const ended = await open(wide)
    await until(() => painted(ended), (n) => n === 1, 'the painter before the page ends')
    await ended.evaluate(() => {
      Storage.prototype.removeItem = () => {}
    })
    await ended.reload()
    await ended.locator('.world >> text=Hold my seats').waitFor()
    await new Promise((done) => setTimeout(done, 700))
    assert.equal(await ended.locator('.paint').count(), 0, 'HTML after the browser ended the page')
    await ended.context().close()
  })

  await step('a screen reader on a phone, while the graphics card draws', async () => {
    const phone = watch(await (await withCard(await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }))).newPage())
    await phone.goto(`${home}/try?sample=ferry`)
    const said = () => phone.locator('.read-aloud p').allTextContents()
    const words = await until(said, (all) => all.includes('Lighthouse pier'), 'the words of the design')
    // They are there to be read, and take no place.
    assert.ok((await phone.locator('.stage').ariaSnapshot()).includes('Lighthouse pier'), 'a screen reader does not find them')
    assert.equal((await phone.locator('.read-aloud').boundingBox()).width, 1)
    await phone.locator('.stage').focus()
    await phone.keyboard.press('Control+a')
    await phone.keyboard.press('Delete')
    await until(said, (all) => all.length < words.length, 'the words stay after their screen has gone')
    await phone.context().close()
  })

  await step('two fingers on a phone, and undo in reach of a thumb', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const phone = watch(await context.newPage())
    await demo(phone)
    const cdp = await context.newCDPSession(phone)
    const touch = (type, ...points) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id], i) => ({ x, y, id: id ?? i })) })
    const look = () =>
      phone.evaluate(() => {
        const [x, y, z] = document.querySelector('.world').style.transform.match(/-?[\d.]+/g).map(Number)
        const { left, top } = document.querySelector('.stage').getBoundingClientRect()
        return { x: x + left, y: y + top, z, page: visualViewport.scale }
      })
    const under = (v, [x, y]) => [(x - v.x) / v.z, (y - v.y) / v.z]
    const design = () =>
      phone.evaluate(() => [...document.querySelectorAll('.world [data-id]')].map((n) => n.dataset.id + n.getAttribute('style')).join())
    /** The same without ids, which are new each time that the demo starts. */
    const looks = () => phone.evaluate(() => [...document.querySelectorAll('.world [data-id]')].map((n) => n.getAttribute('style')).join())
    const sample = await looks()
    const text = await phone.locator('.world >> text=Hold my seats').boundingBox()
    const [cx, cy] = [text.x + text.width / 2, text.y + text.height / 2]

    // The first finger picks and moves what is there. The second one takes that back, and both zoom.
    await phone.touchscreen.tap(cx, cy)
    await phone.touchscreen.tap(cx, cy)
    const [from, kept] = [await look(), await design()]
    await touch('touchStart', [cx - 20, cy])
    for (let i = 1; i <= 5; i++) await touch('touchMove', [cx - 20, cy - i * 6])
    await touch('touchStart', [cx - 20, cy - 30], [cx + 20, cy - 30])
    for (let i = 1; i <= 10; i++) await touch('touchMove', [cx - 20 - i * 4, cy - 30 + i * 3], [cx + 20 + i * 4, cy - 30 + i * 3])
    const near = await until(look, (v) => Math.abs(v.z / from.z - 3) < 0.02, 'three times as large')
    const [a, b] = [under(from, [cx, cy - 30]), under(near, [cx, cy])]
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1, `the place between the fingers stays there: ${a} and ${b}`)
    assert.equal(near.page, 1, 'the page itself does not zoom')
    // The finger that is left moves nothing, and when the other one is back somewhere else, nothing jumps.
    await touch('touchEnd', [cx - 60, cy, 0])
    await touch('touchMove', [cx + 90, cy + 40, 1])
    assert.deepEqual(await look(), near)
    await touch('touchStart', [cx + 90, cy + 40, 1], [cx - 90, cy - 80, 2])
    await touch('touchMove', [cx + 90, cy + 40, 1], [cx - 89, cy - 80, 2])
    const again = await until(look, (v) => v.z !== near.z, 'both fingers zoom again')
    assert.ok(Math.abs(again.z / near.z - 1) < 0.01, 'no jump')
    await touch('touchEnd')
    assert.equal(await design(), kept, 'the design is as it was')

    await phone.click('.float >> [aria-label="Zoom out"]')
    await until(look, (v) => v.z < near.z, 'smaller with the button')
    await phone.click('.float >> [aria-label="Show everything"]')
    await until(look, (v) => Math.abs(v.z - from.z) < 0.001, 'all of it')

    const undo = phone.locator('.float >> [aria-label="Undo"]')
    assert.ok(await undo.isDisabled())
    await touch('touchStart', [cx, cy])
    for (let i = 1; i <= 5; i++) await touch('touchMove', [cx, cy - i * 8])
    // It stops before it lifts. After a swipe without an end, Chromium on Linux takes the next tap for the stop of a fling.
    await new Promise((done) => setTimeout(done, 200))
    await touch('touchEnd')
    await until(design, (now) => now !== kept, 'one finger still moves things')
    await undo.tap()
    await until(design, (now) => now === kept, 'the design after undo')
    await phone.locator('.float >> [aria-label="Redo"]').tap()
    await until(design, (now) => now !== kept, 'the design after redo')
    // A finger that rests opens the menu of what is below it, and moves nothing.
    const still = await design()
    const spot = await phone.locator('.world >> text=Hold my seats').boundingBox()
    const [px, py] = [spot.x + spot.width / 2, spot.y + spot.height / 2]
    await touch('touchStart', [px, py])
    await touch('touchMove', [px + 3, py + 2])
    await phone.locator('.menu >> text=Delete').waitFor()
    await touch('touchEnd')
    assert.equal(await design(), still)
    assert.ok(await phone.evaluate(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth }), 'all of the menu is there')
    await shoot(phone, 'phone-press')
    await phone.locator('.menu >> text=Delete').tap()
    await until(design, (now) => now.length < still.length, 'less after deleting')
    await undo.tap()
    await until(design, (now) => now === still, 'the design after undoing that')
    // A finger that moves on opens none.
    await touch('touchStart', [px, py])
    for (let i = 1; i <= 5; i++) await touch('touchMove', [px, py + i * 8])
    await new Promise((done) => setTimeout(done, 700))
    assert.equal(await phone.locator('.menu').count(), 0)
    await touch('touchEnd')

    // The demo is kept in the browser, until somebody starts it again.
    await phone.waitForFunction(() => localStorage.getItem('try') !== null)
    phone.on('dialog', (asked) => asked.accept())
    await phone.click('[aria-label="More"]')
    await phone.click('.menu >> text=Start the demo again')
    await until(looks, (now) => now === sample, 'the demo as it was')
    assert.equal(await phone.evaluate(() => localStorage.getItem('try')), null)
    assert.ok(await undo.isDisabled())
    await shoot(phone, 'phone-zoom')
  })

  await step('the page stays as it is when somebody zooms over a panel', async () => {
    await demo(page)
    const held = (type, place, more) =>
      page.evaluate(
        ([type, place, more]) => {
          const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), more)
          document.querySelector(place).dispatchEvent(e)
          return e.defaultPrevented
        },
        [type, place, more],
      )
    const z = () => page.evaluate(() => Number(document.querySelector('.world').style.transform.match(/scale\(([\d.]+)/)[1]))
    const before = await z()
    for (const place of ['.left', '.right', '.top']) {
      assert.ok(await held('wheel', place, { ctrlKey: true, deltaY: -10 }), `a wheel over ${place}`)
      assert.ok(await held('gesturechange', place, { scale: 2, clientX: 5, clientY: 5 }), `a trackpad in Safari over ${place}`)
    }
    assert.ok(!(await held('wheel', '.left', { deltaY: 10 })), 'panels still scroll')
    assert.equal(await z(), before)
    const at = { clientX: 700, clientY: 400 }
    await held('gesturestart', '.stage', { scale: 1, ...at })
    await held('gesturechange', '.stage', { scale: 1.5, ...at })
    await until(z, (now) => Math.abs(now / before - 1.5) < 0.01, 'the canvas in Safari')
  })
  const sketch = watch(await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage())
  const path = () => sketch.evaluate(() => document.querySelector('.world [data-kind=svg] path')?.getAttribute('d') ?? '')
  /** Where the round marks lie: the ends of a line, or the points of a path. */
  const marks = () =>
    sketch.locator('.knot:visible').evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map((r) => [r.x + r.width / 2, r.y + r.height / 2].map(Math.round)))

  await step('lines and arrows', async () => {
    await demo(sketch)
    await sketch.locator('.stage').focus()
    await sketch.keyboard.press('Control+a')
    await sketch.keyboard.press('Delete')
    await sketch.keyboard.press('Shift+0')
    await sketch.keyboard.press('Shift+L')
    await sketch.keyboard.down('Shift')
    await drag(sketch, [500, 300], [700, 310])
    await sketch.keyboard.up('Shift')
    await until(marks, (all) => all.join(' ') === '500,300 700,300', 'the ends of an arrow')
    assert.equal((await path()).split('M').length, 3)
    await drag(sketch, [700, 300], [640, 420])
    await until(marks, (all) => all.join(' ') === '500,300 640,420', 'the ends after one was moved')
    await sketch.click('.right [aria-label="Arrow head at the start"]')
    await until(path, (d) => d.split('M').length === 4, 'two heads')
    await sketch.fill('.right [aria-label=Thickness]', '6')
    await sketch.keyboard.press('Enter')
    await until(() => sketch.locator('.world path').getAttribute('stroke-width'), (is) => is === '6', 'the thickness')
    assert.deepEqual(await marks(), [[500, 300], [640, 420]])
    await sketch.locator('.stage').focus()
    for (let i = 0; i < 3; i++) await sketch.keyboard.press('Control+z')
    await until(marks, (all) => all.join(' ') === '500,300 700,300', 'the arrow as it was drawn')
    await sketch.keyboard.press('Control+z')
    await until(() => drawn(sketch), (n) => n === 0, 'the canvas before the arrow')
    await shoot(sketch, 'lines')
  })

  await step('a path with the pen, and its points', async () => {
    await sketch.keyboard.press('p')
    await sketch.mouse.click(500, 400)
    await drag(sketch, [600, 300], [660, 300])
    await sketch.mouse.click(700, 400)
    await sketch.mouse.click(710, 500)
    await sketch.keyboard.press('Backspace')
    await sketch.mouse.click(600, 500)
    assert.equal(await drawn(sketch), 0)
    await sketch.mouse.click(501, 401)
    await until(path, (d) => /^M[^MZ]*C[^MZ]*L[^MZ]*Z$/.test(d), 'a closed path with a curve')
    const first = await path()
    await sketch.mouse.dblclick(600, 302)
    await until(marks, (all) => all.join(' ') === '500,400 600,300 700,400 600,500', 'its points')
    await drag(sketch, [600, 500], [640, 560])
    await until(marks, (all) => all.join(' ') === '500,400 600,300 700,400 640,560', 'a point that was moved')
    await sketch.mouse.dblclick(640, 560)
    await until(() => sketch.locator('.knot.arm:visible').count(), (n) => n === 2, 'the handles of a smooth point')
    await shoot(sketch, 'points')
    await sketch.keyboard.press('Delete')
    await until(marks, (all) => all.join(' ') === '500,400 600,300 700,400', 'one point less')
    await sketch.mouse.click(600, 400)
    await until(marks, (all) => all.length === 4, 'a new point')
    for (let i = 0; i < 4; i++) await sketch.keyboard.press('Control+z')
    await until(path, (d) => d === first, 'the path as it was drawn')
    await sketch.keyboard.press('Escape')
    await until(marks, (all) => all.length === 0, 'no points any more')
    await sketch.locator('.grip .handle.nw').waitFor()
    await sketch.keyboard.press('Control+z')
    await until(() => drawn(sketch), (n) => n === 0, 'the canvas before the path')
  })

  await step('shapes become one', async () => {
    const boxes = () => sketch.locator('.world [data-kind=frame]').count()
    await sketch.keyboard.press('r')
    await drag(sketch, [500, 300], [600, 400])
    await sketch.keyboard.press('o')
    await drag(sketch, [660, 300], [560, 400])
    await until(boxes, (n) => n === 2, 'a box and an oval')
    await sketch.keyboard.press('Escape')
    await sketch.keyboard.press('Control+a')
    await shoot(sketch, 'shapes')
    await sketch.getByRole('button', { name: 'Union', exact: true }).click()
    await until(boxes, (n) => n === 0, 'the shapes, gone')
    assert.equal(await drawn(sketch), 1)
    const { x, y, width, height } = await sketch.locator('.world [data-kind=svg]').boundingBox()
    assert.deepEqual([x, y, width, height].map(Math.round), [500, 300, 160, 100])
    await shoot(sketch, 'union')
    await sketch.mouse.dblclick(520, 350)
    await until(marks, (all) => all.length > 4 && all.length < 10, 'its points')
    await sketch.keyboard.press('Escape')
    await sketch.keyboard.press('Control+z')
    await until(boxes, (n) => n === 2, 'the shapes again')
    await sketch.keyboard.press('Control+a')
    await sketch.keyboard.press('Control+Alt+s')
    await until(() => drawn(sketch), (n) => n === 1, 'the box without the oval')
    await until(path, (d) => /^M[^MZ]*C[^MZ]*Z$/.test(d), 'one line with a curve')
    for (let i = 0; i < 3; i++) await sketch.keyboard.press('Control+z')
    await until(async () => (await boxes()) + (await drawn(sketch)), (n) => n === 0, 'the empty canvas')
  })

  await step('a grid, its columns and the cells that a layer takes', async () => {
    const boxes = sketch.locator('.world [data-kind=frame]')
    await sketch.keyboard.press('r')
    await drag(sketch, [420, 250], [780, 550])
    await until(() => boxes.count(), (n) => n === 1, 'the frame of the grid')
    await sketch.keyboard.press('Escape')
    await boxes.first().click()
    await sketch.getByRole('button', { name: 'Grid', exact: true }).click()
    const field = (name) => sketch.getByLabel(name, { exact: true })
    const type = async (name, value) => {
      await field(name).fill(value)
      await field(name).press('Enter')
    }
    const look = (name) => boxes.first().evaluate((el, k) => el.style.getPropertyValue(k), name)
    await until(() => look('grid-template-columns'), (v) => v === 'repeat(2, minmax(0px, 1fr))', 'two columns')
    await type('Columns', '3')
    await until(() => look('grid-template-columns'), (v) => v === 'repeat(3, minmax(0px, 1fr))', 'three columns')
    await sketch.getByRole('button', { name: 'Each column' }).click()
    await field('Column 1').selectOption('fixed')
    await until(() => look('grid-template-columns'), (v) => v === '120px repeat(2, minmax(0px, 1fr))', 'a column with a size')
    await type('Gap between columns', '12')
    await type('Gap between rows', '20')
    await until(async () => `${await look('column-gap')} ${await look('row-gap')}`, (v) => v === '12px 20px', 'both gaps')
    await shoot(sketch, 'grid')
    await sketch.keyboard.press('Escape')
    await sketch.keyboard.press('r')
    await drag(sketch, [430, 260], [480, 300])
    await until(() => boxes.count(), (n) => n === 2, 'a box in the grid')
    await type('Columns that it takes', '2')
    await until(() => boxes.nth(1).evaluate((el) => el.style.gridColumn), (v) => v.startsWith('span 2'), 'a box over two columns')
    await shoot(sketch, 'cell')
    await sketch.keyboard.press('Escape')
    await sketch.keyboard.press('Escape')
    await sketch.keyboard.press('Control+a')
    await sketch.keyboard.press('Delete')
    await until(() => boxes.count(), (n) => n === 0, 'the empty canvas')
  })

  await step('a drawing of many parts stays as it is', async () => {
    const icon = '<svg width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#000"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>'
    await sketch.evaluate((text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, icon)
    await until(() => drawn(sketch), (n) => n === 1, 'the icon')
    const inside = () => sketch.locator('.world [data-kind=svg]').innerHTML()
    const before = await inside()
    const { x, y, width, height } = await sketch.locator('.world [data-kind=svg]').boundingBox()
    await sketch.mouse.dblclick(x + width / 2, y + height / 2)
    assert.deepEqual([await marks(), await sketch.locator('text=Change the points').count(), await inside()], [[], 0, before])
    await sketch.context().close()
  })
  assert.deepEqual(troubles, [])
} finally {
  await browser.close()
}
