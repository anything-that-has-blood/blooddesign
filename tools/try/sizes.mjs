// Gives a frame its phone and tablet sizes, as people do, in a real browser: the server has to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { globSync } from 'node:fs'
import { chromium } from 'playwright-core'

const home = process.env.SERVER ?? 'http://localhost:8080'
const kept = ['.cache', 'Library/Caches'].map((at) => `${process.env.HOME}/${at}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
})
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const troubles = []
const until = async (ask, is, what) => {
  let got
  for (let i = 0; i < 60; i++) {
    got = await ask()
    if (is(got)) return got
    await new Promise((done) => setTimeout(done, 80))
  }
  assert.fail(`${what}: ${JSON.stringify(got)}`)
}
const step = async (name, run) => {
  await run()
  console.log(`${name}: ok`)
}
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true })
await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
const page = await context.newPage()
page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
page.setDefaultTimeout(8000)
const shoot = async (name, of = page) => process.env.SHOTS && of.screenshot({ path: `${process.env.SHOTS}/sizes-${name}.png` })
const right = page.locator('.right')

const card = (time, pier) =>
  `<div data-name="Card" style="flex:1;background:#fff;border-radius:16px;padding:28px;display:flex;flex-direction:column;gap:8px"><p style="font-size:34px;font-weight:700">${time}</p><p style="font-size:18px;color:#5b6b78">${pier}, a quiet crossing with a warm kitchen</p></div>`
const LANDING = `<div data-name="Home" style="width:1440px;background:#e8eff3;color:#12263a;font-family:Schibsted Grotesk;display:flex;flex-direction:column"><div data-name="Header" style="display:flex;justify-content:space-between;align-items:center;padding:28px 64px"><p style="font-size:24px;font-weight:700">Night ferry</p><div data-name="Links" style="display:flex;gap:32px;font-size:18px"><p>Timetable</p><p>Prices</p><p>Harbours</p></div></div><div data-name="Hero" style="display:flex;gap:64px;padding:56px 64px;align-items:center"><div data-name="Words" style="flex:1;display:flex;flex-direction:column;gap:24px;align-items:flex-start"><h1 style="font-size:88px;font-weight:700;line-height:0.98;letter-spacing:-0.03em">Tonight across the bay</h1><p style="font-size:22px;color:#5b6b78">Seven crossings each night, all year.</p><button data-name="Button" style="background:#ffcf3f;border-radius:14px;padding:20px 32px;font-size:20px;font-weight:700">Hold my seat</button></div><div data-name="Picture" style="flex:1;height:440px;border-radius:24px;background:linear-gradient(160deg,#12263a,#2f6f8f 60%,#ffcf3f)"></div></div><div data-name="Cards" style="display:flex;gap:24px;padding:24px 64px 72px">${card('19:40', 'Lighthouse pier')}${card('20:55', 'Lighthouse pier')}${card('22:10', 'Saltmarsh')}</div></div>`

/** The frames on the page: what they are, and how large. */
const tops = () =>
  page.evaluate(() =>
    [...document.querySelector('.world').children].map((el) => ({ id: el.dataset.id, kind: el.dataset.kind, x: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight })),
  )
/** The size and place of the element with these words, in the frame `top`. */
const words = (top, text) =>
  page.evaluate(
    ([top, text]) => {
      const el = [...document.querySelectorAll(`.world > [data-id="${top}"] [data-id]`)].find((e) => e.textContent === text && !e.querySelector('[data-id]'))
      return el && { id: el.dataset.id, size: getComputedStyle(el).fontSize, shown: el.offsetHeight > 0 }
    },
    [top, text],
  )
const pick = async (id) => {
  for (let i = 0; i < 8; i++) {
    const box = await page.locator(`.world [data-id="${id}"]`).boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.down(mod)
    await page.mouse.down()
    await page.mouse.up()
    await page.keyboard.up(mod)
    await page.waitForTimeout(120)
    if ((await page.evaluate(() => document.querySelector('.who-is input')?.value)) !== undefined) return
  }
}
const said = (text) => right.getByText(text, { exact: true })
let desktop
let phone
let tablet

await step('a frame from desktop', async () => {
  await page.goto(`${home}/try?sample=ferry`)
  await page.locator('.world [data-id]').first().waitFor()
  await page.waitForTimeout(400)
  await page.locator('.stage').focus()
  await page.keyboard.press('Escape')
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.press('Delete')
  await until(tops, (all) => all.length === 0, 'the demo is still there')
  await page.evaluate((html) => {
    const data = new DataTransfer()
    data.setData('text/plain', html)
    document.querySelector('.stage').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  }, LANDING)
  ;[desktop] = await until(tops, (all) => all.length === 1, 'the frame is not there')
})

await step('add a phone and a tablet', async () => {
  await right.getByRole('button', { name: 'Add phone' }).click()
  await until(tops, (all) => all.length === 2, 'no phone')
  await right.getByRole('button', { name: 'Add tablet' }).click()
  const all = await until(tops, (all) => all.length === 3, 'no tablet')
  phone = all.find((t) => t.w === 390)
  tablet = all.find((t) => t.w === 834)
  assert.ok(phone && tablet, JSON.stringify(all))
  // Nothing lies on anything, and nothing is cut off at the side.
  const row = [...all].sort((a, b) => a.x - b.x)
  for (const [i, t] of row.entries()) assert.ok(i === 0 || t.x >= row[i - 1].x + row[i - 1].w, JSON.stringify(row))
  for (const t of [phone, tablet]) {
    const over = await page.evaluate((id) => {
      const el = document.querySelector(`.world > [data-id="${id}"]`)
      const flat = [...el.querySelectorAll('[data-id]')].filter((e) => e.offsetHeight < 4 || e.offsetWidth < 4).length
      return { over: el.scrollWidth - el.clientWidth, flat }
    }, t.id)
    assert.deepEqual(over, { over: 0, flat: 0 })
  }
  assert.ok(phone.h > tablet.h * 0.8, 'the phone is a column')
  await until(() => page.evaluate(() => [...document.querySelectorAll('.label i')].filter((i) => i.getBoundingClientRect().bottom <= i.parentElement.getBoundingClientRect().bottom + 1).map((i) => i.textContent)), (t) => ['Desktop 1440', 'Tablet 834', 'Phone 390'].every((x) => t.includes(x)), 'labels')
  await page.keyboard.press('Shift+Digit1')
  await page.waitForTimeout(500)
  await shoot('three')
})

await step('words on desktop reach all sizes', async () => {
  const h1 = await words(desktop.id, 'Tonight across the bay')
  await pick(h1.id)
  await page.keyboard.press('Enter')
  await page.locator('.typing').waitFor()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.type('Sleep on the water')
  await page.keyboard.press('Escape')
  const sizes = []
  for (const t of [desktop, tablet, phone]) sizes.push((await until(() => words(t.id, 'Sleep on the water'), (w) => w?.shown, 'the words did not arrive')).size)
  assert.deepEqual(sizes, ['88px', '68px', '49px'])
})

await step('a change on the phone stays there', async () => {
  const h1 = await words(phone.id, 'Sleep on the water')
  await pick(h1.id)
  await said('Phone only').waitFor()
  const size = right.getByLabel('Font size', { exact: true })
  await size.fill('56')
  await size.press('Enter')
  await until(() => words(phone.id, 'Sleep on the water'), (w) => w.size === '56px', 'the phone did not change')
  assert.equal((await words(desktop.id, 'Sleep on the water')).size, '88px')
  await shoot('phone-only')
  await right.getByRole('button', { name: 'Back to Desktop' }).click()
  await until(() => words(phone.id, 'Sleep on the water'), (w) => w.size === '88px', 'it is not back')
  await page.keyboard.press(`${mod}+z`)
  await until(() => words(phone.id, 'Sleep on the water'), (w) => w.size !== '88px', 'undo')
})

await step('one goes to all sizes, another is hidden', async () => {
  const line = 'Seven crossings each night, all year.'
  const first = await words(phone.id, line)
  await pick(first.id)
  await said('Phone only').waitFor()
  await page.keyboard.press('Delete')
  await until(() => words(phone.id, line), (w) => w && !w.shown, 'it still shows on the phone')
  assert.ok((await words(desktop.id, line)).shown && (await words(tablet.id, line)).shown)
  const time = await words(phone.id, '19:40')
  await pick(time.id)
  await page.keyboard.press('Enter')
  await page.locator('.typing').waitFor()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.type('18:15')
  await page.keyboard.press('Escape')
  await until(() => words(phone.id, '18:15'), (w) => w?.shown, 'the time did not change')
  assert.ok(await words(desktop.id, '19:40'))
  await right.getByRole('button', { name: 'Use on all sizes' }).click()
  for (const t of [desktop, tablet, phone]) await until(() => words(t.id, '18:15'), (w) => w?.shown, 'not on all sizes')
})

await step('play shows the size of the screen', async () => {
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+Digit1')
  await page.waitForTimeout(300)
  await page.locator(`.note.label[data-of="${phone.id}"]`).hover()
  await page.getByRole('button', { name: /^Play Home, phone/ }).click({ force: true })
  const inside = page.frameLocator('.play iframe')
  await inside.locator('h1').waitFor()
  const wide = () => page.locator('.play iframe').evaluate((f) => [f.offsetWidth, getComputedStyle(f.contentDocument.querySelector('[class="hero"]')).flexDirection])
  await until(wide, ([w, way]) => w === 393 && way === 'column', 'not as on a phone')
  await shoot('play-phone')
  await page.locator('.play-size select, .play-size button').first().evaluate((el) => {
    if (el instanceof HTMLSelectElement) {
      el.value = ''
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await until(wide, ([w, way]) => w === 1440 && way === 'row', 'not as on desktop')
  await page.keyboard.press('Escape')
})

await step('the page in code fits every width', async () => {
  await page.locator('.play').waitFor({ state: 'detached' })
  await page.locator('.label.sized').last().click()
  await page.evaluate(() => {
    window.taken = ''
    navigator.clipboard.writeText = async (text) => {
      window.taken = text
    }
  })
  await page.locator('.label.sized').last().click({ button: 'right' })
  await page.getByText('Copy as HTML').click()
  const html = await until(() => page.evaluate(() => window.taken), (t) => t.length > 0, 'nothing was copied')
  const out = await context.newPage()
  await out.setContent(html)
  for (const [w, hero, shown] of [[1920, 'row', true], [1440, 'row', true], [1100, 'row', true], [1099, 'row', true], [834, 'row', true], [768, 'row', true], [767, 'column', false], [390, 'column', false], [320, 'column', false]]) {
    await out.setViewportSize({ width: w, height: 900 })
    const got = await out.evaluate(() => {
      const line = [...document.querySelectorAll('p')].find((p) => p.textContent.startsWith('Seven'))
      return { over: document.documentElement.scrollWidth - innerWidth, hero: getComputedStyle(document.querySelector('.hero')).flexDirection, shown: line.offsetHeight > 0, wide: document.querySelector('.home').offsetWidth }
    })
    assert.deepEqual(got, { over: 0, hero, shown, wide: w }, `at ${w}`)
    if ([1440, 834, 390].includes(w)) await shoot(`page-${w}`, out)
  }
  await out.close()
})

await step('a frame takes its sizes along', async () => {
  await page.keyboard.press('Escape')
  await page.locator('.label:not(.sized)').first().click()
  await page.keyboard.press('Delete')
  await until(tops, (all) => all.length === 0, 'sizes stayed')
  await page.keyboard.press(`${mod}+z`)
  await until(tops, (all) => all.length === 3, 'they did not come back')
})

assert.deepEqual(troubles, [])
await browser.close()
