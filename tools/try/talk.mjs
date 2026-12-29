// Comments on a design as people do, on a desktop and on a phone. The server has to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { globSync } from 'node:fs'
import { chromium, devices } from 'playwright-core'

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
const until = async (what, ask) => {
  for (let i = 0; i < 60; i++) {
    if (await ask()) return
    await new Promise((go) => setTimeout(go, 100))
  }
  assert.fail(what)
}
const ready = (page) => {
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.setDefaultTimeout(8000)
  return page
}
const add = (node) => ({ op: 'add', node })
const screen = { position: 'absolute', top: '0px', width: '390px', height: '844px', 'background-color': '#e8eff3', padding: '32px' }
const words = (id, parent, text) => add({ id, parent, kind: 'text', text, style: { 'font-size': '30px' } })

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = ready(await context.newPage())
  const shoot = async (of, name) => process.env.SHOTS && of.screenshot({ path: `${process.env.SHOTS}/talk-${name}.png`, scale: 'css' })
  await page.goto(home)
  await page.evaluate(async () => {
    const body = JSON.stringify({ email: `talk${Date.now()}@example.com`, name: 'Ada', password: 'long enough for this' })
    await fetch('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
  })
  const send = (path, body) =>
    page.evaluate(
      async ([path, body]) => {
        const { csrf } = await (await fetch('/api/me')).json()
        const got = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body) })
        return got.status === 204 ? undefined : got.json()
      },
      [path, body],
    )
  const get = (path) => page.evaluate(async (path) => (await fetch(path)).json(), path)
  const [{ id: space }] = await get('/api/workspaces')
  const { id: file } = await send(`/api/workspaces/${space}/files`, { name: 'Ferry' })
  await send(`/api/files/${file}/changes`, {
    tag: 't',
    ops: [
      { op: 'add_page', page: { id: 'more', name: 'Tickets' } },
      add({ id: 'start', parent: 'page1', name: 'Start', style: { ...screen, left: '0px' } }),
      words('hello', 'start', 'Where to?'),
      add({ id: 'ticket', parent: 'more', name: 'Ticket', style: { ...screen, left: '4000px' } }),
      words('price', 'ticket', '12 euros'),
      words('late', 'ticket', 'Leaves at nine'),
    ],
  })
  const comments = () => get(`/api/files/${file}/comments`)
  const design = async () => (await get(`/api/files/${file}`)).doc
  const card = (of) => of.getByRole('dialog', { name: 'Comment' })
  const layer = (of, id) => of.locator(`.world [data-id="${id}"]`)
  const entry = (of, text) => of.locator('.remarks .opener', { hasText: text })
  /** Whether the outline lies around this layer. */
  const isOutlined = (of, id) =>
    of.evaluate((id) => {
      const [a, b] = ['.rim.told', `.world [data-id="${id}"]`].map((at) => document.querySelector(at)?.getBoundingClientRect())
      return a && b && b.width > 0 && Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3 && Math.abs(a.width - b.width) < 4
    }, id)
  /** Nothing of one lies on the other, and both are in the window. */
  const isClear = async (of, a, b) => {
    const [one, two] = [await a.boundingBox(), await b.boundingBox()]
    const { width, height } = of.viewportSize()
    const inside = [one, two].every((r) => r && r.x >= 0 && r.y >= 0 && r.x + r.width <= width && r.y + r.height <= height)
    return inside && (one.x + one.width <= two.x || two.x + two.width <= one.x || one.y + one.height <= two.y || two.y + two.height <= one.y)
  }
  /** One scale for the card: the same space at every edge, buttons of one size, and few sizes of letters. */
  const isEven = async (of) => {
    const got = await card(of).evaluate((el) => {
      const at = (one) => one.getBoundingClientRect()
      const all = at(el)
      const text = (one) => {
        const range = document.createRange()
        range.selectNodeContents(one)
        return range.getBoundingClientRect()
      }
      const acts = [...el.querySelectorAll('.remark-acts .btn')]
      const parts = [...el.children].map(at)
      return {
        edges: [at(el.querySelector('.spot')).left - all.left, at(el.querySelector('header svg')).right - all.right, at(acts[0]).left - all.left, all.right - at(acts.at(-1)).right, all.bottom - at(acts[0]).bottom, parts[0].top - all.top].map((n) => Math.round(Math.abs(n))),
        gaps: parts.slice(1).map((one, i) => Math.round(one.top - parts[i].bottom)),
        heights: [...new Set(acts.map((one) => Math.round(at(one).height)))].length,
        widths: Math.max(...acts.map((one) => at(one).width)) - Math.min(...acts.map((one) => at(one).width)),
        off: acts.map((one) => {
          const words = text([...one.querySelectorAll('.doing > span:not(.off)')][0] ?? one)
          return Math.round(Math.abs(words.left - at(one).left - (at(one).right - words.right)))
        }),
        room: Math.min(...acts.flatMap((one) => [...one.querySelectorAll('.doing > span')].map((words) => at(one).width - words.scrollWidth))),
        letters: [...new Set([...el.querySelectorAll('.spot, strong, .hint, p, .input, .btn')].map((one) => getComputedStyle(one).fontSize))].length,
      }
    })
    assert.deepEqual([...new Set(got.edges)], [16], `the edges of the card: ${got.edges}`)
    assert.deepEqual([...new Set(got.gaps)], [12], `between its parts: ${got.gaps}`)
    assert.equal(got.heights, 1, 'one height for the buttons')
    assert.ok(got.widths < 1, 'one width for the buttons')
    assert.ok(got.off.every((n) => n <= 1), `words in the middle of the buttons: ${got.off}`)
    assert.ok(got.room >= 8, `room around the longest words: ${got.room}`)
    assert.ok(got.letters <= 2, `sizes of letters: ${got.letters}`)
  }
  let before

  await page.goto(`${home}/d/${file}`)
  await layer(page, 'hello').waitFor()
  before = await design()

  await step('commenting is a mode that only reads', async () => {
    await layer(page, 'hello').click()
    await page.keyboard.press('c')
    await page.locator('.remark-bar').waitFor()
    assert.equal(await page.locator('aside.left').getAttribute('inert') !== null, true)
    await until('nothing is picked', async () => (await page.locator('.note.label.on').count()) === 0)
    for (const key of ['Delete', 'ArrowDown', 'ControlOrMeta+a', 'Delete', 'ControlOrMeta+d', 'ControlOrMeta+z']) await page.keyboard.press(key)
    assert.deepEqual(await design(), before)
    assert.equal(await page.locator('.remark-bar').count(), 1)
  })

  await step('a drag moves the view and is no comment', async () => {
    const from = await layer(page, 'hello').boundingBox()
    await page.mouse.move(from.x + 10, from.y + 10)
    await page.mouse.down()
    await page.mouse.move(from.x + 60, from.y + 40, { steps: 4 })
    await page.mouse.up()
    await until('the view moved', async () => Math.abs((await layer(page, 'hello').boundingBox()).x - from.x - 50) < 3)
    assert.equal(await card(page).count(), 0)
  })

  await step('a click comments on the layer below it, says where, and stays in the mode', async () => {
    await layer(page, 'hello').click()
    await card(page).waitFor()
    assert.match(await card(page).locator('.spot').textContent(), /› Start › Where to\?$/)
    await until('the layer has an outline', () => isOutlined(page, 'hello'))
    await page.keyboard.type('Ask for the day too')
    await page.waitForTimeout(250)
    await isEven(page)
    await shoot(page, 'desk-new')
    await page.keyboard.press('Enter')
    await card(page).getByText('Ask for the day too').waitFor()
    const [made] = await comments()
    assert.equal(made.node, 'hello')
    assert.equal(await page.locator('.remark-bar').count(), 1)
    await until('the card is beside its pin', () => isClear(page, card(page), page.locator('.pin')))
  })

  await step('an answer that does not arrive keeps its text and says why', async () => {
    const field = card(page).getByRole('textbox')
    await page.route('**/comments', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { error: 'It is full.' } }) : r.continue()))
    await field.fill('And the time')
    await card(page).getByRole('button', { name: 'Reply' }).click()
    await card(page).getByRole('alert').waitFor()
    assert.equal(await field.inputValue(), 'And the time')
    await page.unroute('**/comments')
    await card(page).getByRole('button', { name: 'Reply' }).click()
    await card(page).locator('.talked').getByText('And the time').waitFor()
    await isEven(page)
    await shoot(page, 'desk-thread')
  })

  await step('the empty canvas keeps the page of its comment', async () => {
    const at = await page.locator('.stage').boundingBox()
    await page.mouse.click(at.x + 60, at.y + at.height - 60)
    await card(page).getByText(/› Canvas$/).waitFor()
    await page.keyboard.type('Room for a map')
    await page.keyboard.press('Enter')
    await card(page).getByText('Room for a map').waitFor()
    assert.equal((await comments()).find((c) => c.body === 'Room for a map').page, 'page1')
  })

  const deep = await send(`/api/files/${file}/comments`, { node: 'price', x: 0, y: 0, body: 'Too expensive' })
  await send(`/api/files/${file}/comments`, { node: 'late', x: 0, y: 0, body: 'Say which day' })

  await step('a comment of another page leads there', async () => {
    assert.match(await entry(page, 'Too expensive').locator('.spot').textContent(), /^Tickets › Ticket › 12 euros$/)
    await entry(page, 'Too expensive').click()
    await until('the layer has an outline', () => isOutlined(page, 'price'))
    await until('the card is beside its pin', () => isClear(page, card(page), page.locator('.pin.on')))
    assert.equal(await page.locator('.pin').count(), 2)
    await shoot(page, 'desk-other-page')
  })

  await step('a comment whose layer is gone says so', async () => {
    await send(`/api/files/${file}/changes`, { tag: 't', ops: [{ op: 'remove', id: 'late' }] })
    await entry(page, 'Say which day').getByText('Its layer was deleted').waitFor()
    await entry(page, 'Say which day').click()
    await page.locator('.docked').getByText('Say which day').waitFor()
  })

  await step('Escape closes the card and then the mode', async () => {
    await card(page).getByRole('textbox').press('Escape')
    await until('the card is closed', async () => (await card(page).count()) === 0)
    await page.keyboard.press('Escape')
    await until('the mode is over', async () => (await page.locator('.remark-bar').count()) === 0)
    assert.equal(await page.locator('aside.left').getAttribute('inert'), null)
  })

  const phone = await browser.newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined, storageState: await context.storageState() })
  const hand = ready(await phone.newPage())
  await hand.goto(`${home}/d/${file}`)
  await layer(hand, 'hello').waitFor()

  await step('on a phone a tap comments, and the card leaves the layer in sight', async () => {
    await hand.locator('.drawer').getByRole('button', { name: 'Comments' }).tap()
    await hand.locator('.remark-bar').getByText('Tap anything to comment').waitFor()
    await until('no panel covers the canvas', async () => !(await hand.locator('aside.right').isVisible()))
    await shoot(hand, 'phone-mode')
    // Beside the pin that is there already.
    await layer(hand, 'hello').tap({ position: { x: 20, y: 12 } })
    const field = card(hand).getByRole('textbox')
    await field.waitFor()
    await hand.waitForTimeout(400)
    assert.equal(await field.evaluate((el) => el === document.activeElement), true, 'one can write at once')
    assert.ok((await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) >= 16, 'Safari would zoom in')
    await field.fill('Larger, please')
    await until('the pin is in sight', () => isClear(hand, card(hand), hand.locator('.pin.new')))
    await isEven(hand)
    await shoot(hand, 'phone-new')
    await card(hand).getByRole('button', { name: 'Comment', exact: true }).tap()
    await card(hand).locator('.talked').getByText('Larger, please').waitFor()
  })

  await step('on a phone the list leads to a comment on another page', async () => {
    await card(hand).getByRole('button', { name: 'Close' }).tap()
    await hand.locator('.remark-bar').getByRole('button', { name: /^All comments/ }).tap()
    await entry(hand, 'Too expensive').waitFor()
    await shoot(hand, 'phone-list')
    await entry(hand, 'Too expensive').tap()
    await until('the layer has an outline', () => isOutlined(hand, 'price'))
    await until('the pin is in sight', () => isClear(hand, card(hand), hand.locator('.pin.on')))
    await hand.waitForTimeout(250)
    await isEven(hand)
    await shoot(hand, 'phone-thread')
  })

  await step('a resolved comment leaves the canvas and the list', async () => {
    await card(hand).getByRole('button', { name: 'Resolve' }).tap()
    await until('the card is closed', async () => (await card(hand).count()) === 0)
    await until('the pin is gone', async () => (await hand.locator('.pin').count()) === 0)
    assert.equal((await comments()).find((c) => c.id === deep.id).resolved, true)
    await hand.locator('.remark-bar').getByRole('button', { name: /^All comments/ }).tap()
    await hand.locator('.remarks').getByRole('button', { name: 'Show resolved' }).tap()
    await entry(hand, 'Too expensive').getByText(/^Resolved by .+, just now$/).waitFor()
    await shoot(hand, 'phone-resolved')
    await entry(hand, 'Too expensive').tap()
    await card(hand).getByText(/^Resolved by .+, just now$/).waitFor()
    await until('the pin is in sight', () => isClear(hand, card(hand), hand.locator('.pin.on')))
    await isEven(hand)
    await shoot(hand, 'phone-resolved-card')
    await card(hand).getByRole('button', { name: 'Reopen' }).tap()
    await card(hand).getByRole('button', { name: 'Resolve' }).waitFor()
    assert.equal((await comments()).find((c) => c.id === deep.id).resolved_by, '')
    await card(hand).getByRole('button', { name: 'Resolve' }).tap()
    await until('the card is closed again', async () => (await card(hand).count()) === 0)
    await hand.locator('.remark-bar').getByRole('button', { name: 'Done' }).tap()
    await until('the mode is over', async () => (await hand.locator('.remark-bar').count()) === 0)
  })

  assert.deepEqual(troubles, [])
  console.log('all of it works')
} catch (error) {
  console.error(error)
  if (troubles.length > 0) console.error(troubles)
  process.exitCode = 1
} finally {
  await browser.close()
}
