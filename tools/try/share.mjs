// Gives designs to somebody else as a file, as people do, and plays them there. The server has to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { chromium } from 'playwright-core'

const home = process.env.SERVER ?? 'http://localhost:8080'
const kept = ['.cache', 'Library/Caches'].map((at) => `${process.env.HOME}/${at}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
})
const troubles = []
const step = async (name, run) => {
  await run()
  console.log(`${name}: ok`)
}
/** Somebody with an account and a browser of their own. */
const join = async (name) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true })
  const page = await context.newPage()
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.setDefaultTimeout(8000)
  await page.goto(home)
  const space = await page.evaluate(async (name) => {
    const body = JSON.stringify({ email: `${name}${Date.now()}@example.com`, name, password: 'long enough for this' })
    await fetch('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
    return (await (await fetch('/api/workspaces')).json())[0].id
  }, name)
  const send = (path, body) =>
    page.evaluate(
      async ([path, body]) => {
        const { csrf } = await (await fetch('/api/me')).json()
        return (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body) })).json()
      },
      [path, body],
    )
  const shoot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/share-${name}.png` })
  return { page, space, send, shoot, list: () => page.goto(`${home}/w/${space}/files`) }
}

const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const add = (node) => ({ op: 'add', node })
const words = (id, parent, text, more = {}) => add({ id, parent, kind: 'text', text, style: { 'font-size': '30px' }, ...more })
const screen = { width: '390px', height: '844px', 'background-color': '#e8eff3', padding: '32px' }

try {
  const ada = await join('Ada')
  const bob = await join('Bob')
  const { page } = ada
  const card = (of, name) => of.page.locator('.designs li', { has: of.page.getByText(name, { exact: true }) })
  let saved

  await step('two designs, one with a picture and links across its pages', async () => {
    const { id: dot } = await ada.send(`/api/workspaces/${ada.space}/pictures`, { name: 'Dot', data: DOT })
    const { id: ferry } = await ada.send(`/api/workspaces/${ada.space}/files`, { name: 'Ferry' })
    await ada.send(`/api/files/${ferry}/changes`, {
      tag: 't',
      ops: [
        { op: 'add_page', page: { id: 'more', name: 'Tickets' } },
        add({ id: 'start', parent: 'page1', name: 'Start', style: screen }),
        words('go', 'start', 'To the tickets', { link: '#ticket' }),
        words('gone', 'start', 'Slowly', { link: '#ticket', motion: 'from-right 300' }),
        add({ id: 'pic', parent: 'start', kind: 'image', src: `/assets/${dot}`, style: { width: '80px', height: '80px' } }),
        add({ id: 'ticket', parent: 'more', name: 'Ticket', style: { ...screen, width: '600px', height: '500px', left: '0px' } }),
        words('home', 'ticket', 'Home', { link: 'back' }),
        add({ id: 'other', parent: 'more', name: 'Another', style: { ...screen, left: '700px' } }),
      ],
    })
    await ada.send(`/api/workspaces/${ada.space}/files`, { name: 'Notes' })
  })

  await step('the start shows the designs, and the screens of one of them', async () => {
    await page.goto(home)
    await page.waitForURL('**/w/**')
    await card(ada, 'Ferry').getByText(/^3 screens, /).waitFor()
    await card(ada, 'Notes').getByText(/^0 screens, /).waitFor()
    await card(ada, 'Ferry').getByRole('link').click()
    await page.locator('h1', { hasText: 'Ferry' }).waitFor()
    const titles = () => page.locator('.shots .title').allTextContents()
    // Until its screens and their pictures come, their shape is there.
    await page.route('**/screens', async (route) => (await new Promise((done) => setTimeout(done, 700)), route.continue()))
    await page.reload()
    await page.getByRole('status', { name: 'Loading the screens' }).waitFor()
    assert.equal(await page.locator('.shots .shot.hollow').count(), 3)
    await page.locator('.shots .title').first().waitFor()
    await page.unroute('**/screens')
    await page.frameLocator('.shot iframe >> nth=0').getByText('To the tickets').waitFor()
    assert.deepEqual(await titles(), ['Start', 'Ticket', 'Another'])
    await page.locator('.pills button', { hasText: 'Tickets' }).click()
    assert.deepEqual(await titles(), ['Ticket', 'Another'])
    await ada.shoot('screens')
    // A screen opens the editor there, and Play begins at once. Loading it again shows the design.
    await page.locator('.shots a', { hasText: 'Another' }).click()
    await page.locator('.world [data-id=other]').waitFor()
    await ada.list()
    await card(ada, 'Ferry').getByRole('link').click()
    await page.getByRole('link', { name: 'Play', exact: true }).click()
    await page.frameLocator('.play iframe').getByText('To the tickets').waitFor()
    assert.equal(new URL(page.url()).search, '')
    await page.keyboard.press('Escape')
  })

  await step('the panel can go away, and is a drawer on a phone', async () => {
    await ada.list()
    await page.getByLabel('Hide the panel').click()
    await page.reload()
    await page.getByLabel('Show the panel').click()
    await page.getByLabel('Hide the panel').waitFor()
    await page.setViewportSize({ width: 390, height: 844 })
    // The page shows all designs, as on a desktop, and the drawer has all that the panel has there.
    await page.locator('h1', { hasText: 'Designs' }).waitFor()
    const names = page.locator('main .cards strong')
    await names.filter({ hasText: 'Ferry' }).waitFor()
    assert.deepEqual((await names.allTextContents()).sort(), ['Ferry', 'Notes'])
    await page.locator('main').getByRole('link', { name: 'Ferry' }).click()
    await page.locator('h1', { hasText: 'Ferry' }).waitFor()
    await page.getByLabel('All designs').click()
    await names.filter({ hasText: 'Notes' }).waitFor()
    await page.getByLabel('Show the panel').click()
    await card(ada, 'Ferry').waitFor()
    for (const name of ['Search designs', 'New design']) await page.locator('.side.open').getByLabel(name).waitFor()
    for (const name of ['Import', 'Design systems', 'Trash', 'Settings']) await page.locator('.side.open').getByText(name, { exact: true }).waitFor()
    await page.waitForTimeout(400)
    await ada.shoot('drawer')
    // A touch beside it only closes it.
    const address = page.url()
    await page.mouse.click(375, 200)
    await page.locator('.side.open').waitFor({ state: 'detached' })
    assert.equal(page.url(), address)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone')
    await page.getByLabel('Show the panel').click()
    await card(ada, 'Ferry').getByRole('link').click()
    await page.locator('.side.open').waitFor({ state: 'detached' })
    await page.locator('h1', { hasText: 'Ferry' }).waitFor()
    // A list that takes long shows its shape. One that fails says so, and can be tried again.
    const list = `**/api/workspaces/${ada.space}/files`
    let answer
    const held = new Promise((done) => {
      answer = done
    })
    await page.route(list, async (route) => {
      await held
      await route.abort()
    })
    await page.goto(home)
    await page.getByRole('status', { name: 'Loading the designs' }).waitFor()
    assert.equal(await page.locator('main .cover.hollow').count(), 6)
    answer()
    await page.getByRole('button', { name: 'Try again' }).waitFor()
    await page.unroute(list)
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.locator('h1', { hasText: 'Designs' }).waitFor()
    // Without any answer it ends by itself: for a list, for the design in the editor, and for a change, which is sent again.
    const late = await page.context().newPage()
    await late.clock.install()
    const silent = () => undefined
    await late.route(list, silent)
    await late.goto(home)
    await late.getByRole('status', { name: 'Loading the designs' }).waitFor()
    await late.clock.runFor(21_000)
    await late.getByText('did not answer in time').last().waitFor()
    await late.unroute(list)
    await late.getByRole('button', { name: 'Try again' }).click()
    await late.locator('h1', { hasText: 'Designs' }).waitFor()
    const { id: slow } = await ada.send(`/api/workspaces/${ada.space}/files`, { name: 'Slow' })
    await late.route(`**/api/files/${slow}`, silent)
    await late.goto(`${home}/d/${slow}`)
    await late.locator('.opening').waitFor()
    await late.clock.runFor(21_000)
    await late.getByText('did not answer in time').waitFor()
    await late.unroute(`**/api/files/${slow}`)
    await late.getByRole('button', { name: 'Try again' }).click()
    await late.locator('.bench').waitFor()
    // The server gets this change, but its answer is lost on the way.
    let sent = 0
    await late.route(`**/api/files/${slow}/changes`, async (route) => {
      sent += 1
      if (sent > 1) return route.continue()
      await route.fetch()
    })
    await late.setViewportSize({ width: 1200, height: 800 })
    await late.locator('.stage').focus()
    await late.keyboard.press('f')
    await late.mouse.move(500, 300)
    await late.mouse.down()
    await late.mouse.move(700, 500, { steps: 5 })
    await late.mouse.up()
    for (let i = 0; i < 20 && sent === 0; i++) await late.clock.runFor(200)
    assert.equal(sent, 1, 'the change goes out')
    await late.clock.runFor(25_000)
    await late.locator(`.state[title="Saved"]`).waitFor()
    await late.reload()
    await late.locator('.bench').waitFor()
    const { doc } = await (await late.request.get(`${home}/api/files/${slow}`)).json()
    assert.equal(JSON.parse(doc).nodes.length, 1, 'the change is there once')
    await late.close()
    await ada.send(`/api/files/${slow}/trash`, {})
    // Nothing lies under the button of the panel, on any page and however far a row was scrolled.
    for (const at of ['', '/systems', '/trash', '/models', '/agents', '/team', '/plan']) {
      await page.goto(`${home}/w/${ada.space}${at}`)
      await page.locator('main h1').first().waitFor()
      const under = await page.evaluate(() => {
        for (const row of document.querySelectorAll('.pills')) row.scrollLeft = 1000
        const b = document.querySelector('.unpack').getBoundingClientRect()
        const words = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT)
        const lost = []
        while (words.nextNode()) {
          const range = document.createRange()
          range.selectNodeContents(words.currentNode)
          const r = range.getBoundingClientRect()
          if (r.width > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) lost.push(words.currentNode.data)
        }
        return lost
      })
      assert.deepEqual(under, [], `under the button of the panel at ${at || 'the designs'}`)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  await step('Open says that it works while the editor still loads, and so does a failure', async () => {
    await page.route('**/built/Editor-*.js', async (route) => (await new Promise((done) => setTimeout(done, 1200)), route.continue()))
    await ada.list()
    await card(ada, 'Ferry').getByRole('link').click()
    const open = page.locator('.acts-of a', { hasText: 'Open' }).last()
    const { width } = await open.boundingBox()
    await open.click()
    await page.locator('.acts-of a[aria-busy=true] .spin').waitFor({ timeout: 400 })
    assert.equal((await open.boundingBox()).width, width)
    await ada.shoot('opening')
    await page.locator('.stage').waitFor()
    await page.unroute('**/built/Editor-*.js')
    await ada.list()
    await page.route('**/files/*', (route) => (route.request().method() === 'PATCH' ? setTimeout(() => route.abort(), 400) : route.continue()))
    page.once('dialog', (d) => d.accept('Ferry two'))
    await page.locator('.side').getByLabel('More for Notes').click()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    await card(ada, 'Notes').getByText('Renaming').waitFor()
    await card(ada, 'Notes').getByRole('alert').waitFor()
    await page.unroute('**/files/*')
  })

  await step('one design leaves as a file, and its card says so meanwhile', async () => {
    await ada.list()
    await card(ada, 'Ferry').waitFor()
    await page.route('**/bundle?*', async (route) => (await new Promise((done) => setTimeout(done, 500)), route.continue()))
    await page.locator('.side').getByLabel('More for Ferry').click()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Export' }).click(),
      card(ada, 'Ferry').getByText('Exporting').waitFor().then(() => ada.shoot('exporting')),
    ])
    assert.equal(file.suggestedFilename(), 'Ferry.blooddesign')
    saved = await file.path()
    const inside = JSON.parse(gunzipSync(readFileSync(saved)))
    assert.deepEqual([inside.format, inside.version, inside.designs.length, inside.files.length], ['blooddesign', 1, 1, 1])
    await page.locator('.toast', { hasText: 'Saved Ferry.blooddesign.' }).waitFor()
    await card(ada, 'Ferry').getByText(/^3 screens, /).waitFor()
    await page.unroute('**/bundle?*')
  })

  await step('what does not work says why at the design', async () => {
    await page.route('**/bundle?*', (route) => route.abort())
    await page.locator('.side').getByLabel('More for Ferry').click()
    await page.getByRole('menuitem', { name: 'Export' }).click()
    await card(ada, 'Ferry').getByRole('alert').getByText('no connection').waitFor()
    await ada.shoot('failed')
    await page.unroute('**/bundle?*')
  })

  await step('somebody else imports it, and the button works meanwhile', async () => {
    await bob.list()
    await bob.page.route('**/bundle', async (route) => (await new Promise((done) => setTimeout(done, 500)), route.continue()))
    const button = bob.page.getByRole('button', { name: 'Import', exact: true })
    const { width } = await button.boundingBox()
    await bob.page.getByLabel('Design file').setInputFiles(saved)
    const busy = bob.page.getByRole('button', { name: 'Importing' })
    await busy.waitFor()
    assert.equal(await busy.isDisabled(), true)
    assert.equal((await busy.boundingBox()).width, width)
    await bob.shoot('importing')
    await card(bob, 'Ferry').waitFor()
    assert.equal(await button.isDisabled(), false)
    await bob.page.unroute('**/bundle')
  })

  await step('there it has its picture, and Play goes from page to page', async () => {
    await card(bob, 'Ferry').getByRole('link').click()
    await bob.page.getByRole('link', { name: 'Open', exact: true }).click()
    await bob.page.locator('.world >> text=To the tickets').waitFor()
    const src = await bob.page.locator('.world img').getAttribute('src')
    assert.equal(await bob.page.evaluate(async (src) => (await fetch(src)).status, src), 200)
    await bob.page.getByLabel('Play', { exact: true }).click()
    const inside = bob.page.frameLocator('.play iframe')
    const at = async (name, count, w, h) => {
      await bob.page.locator('.play-name', { hasText: name }).waitFor()
      await bob.page.locator('.play-count', { hasText: count }).waitFor()
      await bob.page.waitForTimeout(450)
      assert.deepEqual(await bob.page.locator('.play iframe').evaluate((f) => [f.offsetWidth, f.offsetHeight]), [w, h])
    }
    // A thin line shows where to tap: when the frame comes, and again after a tap on nothing.
    const lined = () => inside.getByText('To the tickets').evaluate((el) => !getComputedStyle(el.closest('[data-link]')).outlineColor.endsWith(', 0)'))
    const until = async (want, what) => {
      for (let i = 0; i < 60; i++) {
        if ((await lined()) === want) return
        await bob.page.waitForTimeout(50)
      }
      assert.fail(what)
    }
    await until(true, 'where to tap')
    await bob.shoot('taps')
    await until(false, 'the line goes away')
    await inside.locator('img').click()
    await until(true, 'where to tap after a tap on nothing')
    for (const link of ['To the tickets', 'Slowly']) {
      await inside.getByText(link).click()
      await at('Ticket', '1 of 2', 600, 500)
      await inside.getByText('Home').click()
      await inside.getByText('To the tickets').waitFor()
      await bob.page.locator('.play-name', { hasText: 'Start' }).waitFor()
    }
    await inside.getByText('To the tickets').click()
    await at('Ticket', '1 of 2', 600, 500)
    await bob.shoot('play')
    await bob.page.getByLabel('Next frame').click()
    await bob.page.locator('.play-name', { hasText: 'Another' }).waitFor()
    await bob.page.keyboard.press('Escape')
  })

  await step('links work before the pictures of a frame are there', async () => {
    await bob.page.route('**/assets/**', async (route) => (await new Promise((done) => setTimeout(done, 3000)), route.continue().catch(() => {})))
    await bob.page.reload()
    await bob.page.locator('.world >> text=To the tickets').waitFor()
    await bob.page.getByLabel('Play', { exact: true }).click()
    await bob.page.frameLocator('.play iframe').getByText('To the tickets').click()
    await bob.page.locator('.play-name', { hasText: 'Ticket' }).waitFor({ timeout: 1500 })
    await bob.page.unroute('**/assets/**')
    await bob.page.keyboard.press('Escape')
  })

  await step('several designs leave in one file', async () => {
    await ada.list()
    await page.locator('.side').getByLabel('More for Ferry').click()
    await page.getByRole('menuitem', { name: 'Select' }).click()
    await page.getByText('1 selected').waitFor()
    await page.getByRole('button', { name: 'Notes', exact: true }).click()
    await page.getByText('2 selected').waitFor()
    await ada.shoot('select')
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export as one file' }).click()])
    saved = await file.path()
    assert.equal(JSON.parse(gunzipSync(readFileSync(saved))).designs.length, 2)
    await page.getByText('selected').waitFor({ state: 'detached' })
  })

  await step('a file that is dropped on the list comes in, and takes the place of nothing', async () => {
    await bob.list()
    await card(bob, 'Ferry').waitFor()
    const data = readFileSync(saved).toString('base64')
    const drop = (type) =>
      bob.page.evaluate(
        ([type, data]) => {
          const all = new DataTransfer()
          all.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], 'two.blooddesign'))
          document.querySelector('main').dispatchEvent(new DragEvent(type, { dataTransfer: all, bubbles: true, cancelable: true }))
        },
        [type, data],
      )
    await drop('dragenter')
    await bob.page.getByText('Drop a blooddesign, Figma or HTML file').waitFor()
    await bob.shoot('drop')
    await drop('drop')
    await bob.page.locator('.toast', { hasText: 'Imported 2 designs.' }).waitFor()
    await card(bob, 'Ferry (2)').waitFor()
    await card(bob, 'Notes').waitFor()
    assert.equal(await bob.page.locator('.designs li').count(), 3)
    await bob.page.getByText('Drop a blooddesign').waitFor({ state: 'detached' })
  })

  await step('another file says what it is not', async () => {
    await bob.page.getByLabel('Design file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('nothing') })
    await bob.page.getByRole('alert').getByText('There is no design in this file').waitFor()
    await bob.shoot('refused')
    await bob.page.getByLabel('Design file').setInputFiles({ name: 'cut.blooddesign', mimeType: '', buffer: readFileSync(saved).subarray(0, 300) })
    await bob.page.getByRole('alert').getByText('This file is damaged').waitFor()
    assert.equal(await bob.page.locator('.designs li').count(), 3)
  })

  await step('an open design is saved from its export dialog', async () => {
    await card(bob, 'Notes').getByRole('link').click()
    await bob.page.getByRole('link', { name: 'Open', exact: true }).click()
    await bob.page.locator('.stage').waitFor()
    await bob.page.getByRole('button', { name: 'Export', exact: true }).click()
    await bob.page.getByRole('menuitem', { name: 'Design file, to edit elsewhere' }).click()
    const sheet = bob.page.locator('dialog[open]')
    await sheet.getByText('Versions are not in it').waitFor()
    assert.equal(await sheet.getByRole('checkbox').count(), 0, 'there are no comments yet')
    await bob.shoot('dialog')
    // With parts of pixels in a line or a bar, words stand too high in their buttons.
    const broken = await bob.page.evaluate(() => {
      const part = (n) => Math.abs(n - Math.round(n)) > 0.02
      const buttons = [...document.querySelectorAll('.top button, .pages button, .tabs button, dialog[open] .btn')].filter((b) => b.offsetHeight > 0)
      const out = buttons.filter((b) => part(parseFloat(getComputedStyle(b).lineHeight)) || (!b.closest('dialog') && part(b.getBoundingClientRect().top)))
      const sheet = document.querySelector('dialog[open]').getBoundingClientRect().height
      return buttons.length < 10 || part(sheet) ? ['the dialog', sheet, buttons.length] : out.map((b) => b.outerHTML.slice(0, 80))
    })
    assert.deepEqual(broken, [])
    const [file] = await Promise.all([bob.page.waitForEvent('download'), sheet.getByRole('button', { name: 'Export', exact: true }).click()])
    assert.equal(file.suggestedFilename(), 'Notes.blooddesign')
    await sheet.waitFor({ state: 'hidden' })
  })

  await step('its comments come along when somebody ticks that', async () => {
    const id = new URL(bob.page.url()).pathname.split('/').pop()
    const head = await bob.send(`/api/files/${id}/comments`, { body: 'Too large', x: 10, y: 10, page: 'page1' })
    await bob.send(`/api/files/${id}/comments`, { body: 'Smaller now', thread: head.id })
    await bob.send(`/api/files/${id}/comments/${head.id}/resolve`, { on: true })
    await bob.page.getByRole('button', { name: 'Export', exact: true }).click()
    await bob.page.getByRole('menuitem', { name: 'Design file, to edit elsewhere' }).click()
    const sheet = bob.page.locator('dialog[open]')
    const tick = sheet.getByRole('checkbox', { name: 'Include 2 comments' })
    assert.equal(await tick.isChecked(), false)
    await tick.check()
    await sheet.getByText('sees the names of the people').waitFor()
    await bob.shoot('comments')
    await bob.page.setViewportSize({ width: 390, height: 844 })
    await bob.shoot('comments-phone')
    await bob.page.setViewportSize({ width: 1440, height: 900 })
    const [file] = await Promise.all([bob.page.waitForEvent('download'), sheet.getByRole('button', { name: 'Export', exact: true }).click()])
    if (process.env.KEEP) await file.saveAs(process.env.KEEP)
    await ada.list()
    await page.getByLabel('Design file').setInputFiles(await file.path())
    await page.getByText('Imported “Notes').waitFor()
    const all = await page.evaluate(async (space) => {
      const files = await (await fetch(`/api/workspaces/${space}/files`)).json()
      return (await Promise.all(files.map(async (f) => (await fetch(`/api/files/${f.id}/comments`)).json()))).flat()
    }, ada.space)
    assert.deepEqual(all.map((c) => [c.author, c.body, c.resolved_by]), [['Bob', 'Too large', 'Bob'], ['Bob', 'Smaller now', 'Bob']])
    assert.ok(all.every((c) => Math.abs(Date.now() - c.at) < 60_000 && Math.abs(Date.now() - c.resolved_at) < 60_000))
  })
  assert.deepEqual(troubles, [])
} catch (error) {
  console.error(troubles)
  throw error
} finally {
  await browser.close()
}
