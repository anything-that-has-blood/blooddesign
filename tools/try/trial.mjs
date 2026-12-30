// Uses the editor without an account, on a server: SERVER=http://localhost:8080 node tools/try/trial.mjs
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const home = process.env.SERVER ?? 'http://localhost:8080'

const kept = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...globSync(kept)].findLast((path) => globSync(path).length > 0),
})
const troubles = []
const open = async (options) => {
  const page = await (await browser.newContext(options)).newPage()
  page.setDefaultTimeout(15_000)
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.on('console', (m) => m.type() === 'error' && troubles.push(m.text()))
  page.on('response', (r) => r.status() >= 400 && troubles.push(`${r.status()} ${r.url()}`))
  return page
}
const shoot = async (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })
const ticket = (page) => page.locator('.world >> text=Hold my seats').first()

try {
  const page = await open({ viewport: { width: 1440, height: 900 } })
  await page.goto(`${home}/`)
  await page.locator('h1').waitFor()
  await shoot(page, 'trial-home')
  await page.locator('.hero a', { hasText: 'Try it without an account' }).click()
  await page.locator('.world >> text=Where to next?').first().waitFor()
  assert.equal(new URL(page.url()).pathname, '/try')
  // The travel app: every page has its frames, and every picture comes from here.
  for (const [name, least] of [['When plans change', 11], ['Website', 5], ['At night', 10], ['Parts', 10], ['The app', 33]]) {
    await page.locator(`text="${name}"`).first().click()
    await page.waitForFunction((n) => document.querySelectorAll('.world > [data-id]').length >= n, least)
    const lost = await page.evaluate(async () => {
      const all = [...document.querySelectorAll('.world img')]
      await Promise.all(all.map((i) => i.decode().catch(() => undefined)))
      return all.filter((i) => i.naturalWidth === 0 || new URL(i.src).origin !== location.origin).map((i) => i.src)
    })
    assert.deepEqual(lost, [], `the pictures of ${name}`)
  }
  await shoot(page, 'trial-travel')
  console.log('the travel app: ok')
  await page.goto(`${home}/try?sample=ferry`)
  await ticket(page).waitFor()
  // The seats are a live frame.
  await page.frameLocator('.world iframe').locator('text=1A').waitFor()
  await shoot(page, 'trial-try')

  // The library comes from a file, and a look works.
  await page.locator('button', { hasText: 'Library' }).first().click()
  await page.locator('.skill').first().waitFor()
  console.log('the start page, the editor and the library: ok')

  // A drawing is saved as what it is, without an account: with its colours, and with nothing that leads out of it.
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', '<svg width="80" height="80" viewBox="0 0 24 24" style="color:#123456"><circle cx="12" cy="12" r="9" fill="currentColor" onclick="x()"/><path d="M1 1h9" stroke="var(--accent)"/><path d="M1 1h9" stroke="url(#a) url(https://example.com/b)"/></svg>')
    document.querySelector('.stage').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  })
  await page.locator('.world [data-kind=svg] circle[r="9"]').waitFor()
  await page.locator('.top button', { hasText: 'Export' }).click()
  assert.equal(await page.locator('.menu button', { hasText: 'PNG' }).count(), 0, 'no camera without an account')
  const [drawing] = await Promise.all([page.waitForEvent('download'), page.locator('.menu button', { hasText: /^SVG$/ }).click()])
  const svg = readFileSync(await drawing.path(), 'utf8')
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"[^>]* width="80" height="80"/)
  assert.ok(svg.includes('fill="#123456"') && /stroke="#[0-9a-f]{6}"/.test(svg), svg)
  assert.ok(!/script|onclick|example|var\(|currentColor|foreignObject/.test(svg), svg)
  await page.keyboard.press('ControlOrMeta+z')
  console.log('a drawing as SVG: ok')

  // Changes are still there after the page is loaded anew.
  await ticket(page).click()
  await page.keyboard.press('Escape')
  const count = () => page.locator('.world [data-kind]').count()
  const before = await count()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Delete')
  await page.waitForFunction((n) => document.querySelectorAll('.world [data-kind]').length < n, before)
  const after = await count()
  await page.waitForTimeout(1500)
  await page.reload()
  await page.locator('.world').waitFor({ state: 'attached' })
  await page.waitForTimeout(1000)
  assert.equal(await count(), after, 'the design is kept')
  await page.locator('a[aria-label="Start page"]').click()
  await page.locator('h1').waitFor()
  assert.equal(page.url(), `${home}/`)
  console.log('changes stay, and the way back: ok')

  // Code gets nowhere when a page of somebody else holds the frame for live code without closing it.
  const ran = await page.evaluate(async (src) => {
    const frame = document.createElement('iframe')
    frame.src = src
    document.body.append(frame)
    await new Promise((done) => frame.addEventListener('load', done))
    frame.contentWindow.postMessage({ code: '<style></style><script>top.ran = true</script>', theme: 'light' }, '*')
    await new Promise((done) => setTimeout(done, 500))
    return window.ran === true
  }, `${home}/live.html`)
  assert.equal(ran, false, 'live code runs only in a closed frame')
  // The policy of the server closes the frame, so the code ran without reaching the page, and said so.
  assert.ok(troubles.every((t) => /SecurityError.*Blocked a frame/s.test(t)), troubles.join('\n'))
  troubles.length = 0
  const live = await page.evaluate(async (src) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    const heard = new Promise((done) => {
      addEventListener('message', (e) => {
        if (e.data === 'blooddesign:ready')
          frame.contentWindow.postMessage({ code: `<!doctype html><style></style><script>parent.postMessage('ran', '*')</script>`, theme: 'light' }, '*')
        if (e.data === 'ran') done(true)
      })
      setTimeout(() => done(false), 5000)
    })
    frame.src = src
    document.body.append(frame)
    return heard
  }, `${home}/live.html`)
  assert.equal(live, true, 'live code runs in a closed frame')
  console.log('live code only in a closed frame: ok')

  const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  for (const path of ['/', '/try', '/try?sample=ferry']) {
    await phone.goto(home + path)
    await (path === '/' ? phone.locator('h1') : path === '/try' ? phone.locator('.world >> text=Where to next?').first() : ticket(phone)).waitFor({ state: 'attached' })
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} fits a phone`)
    await shoot(phone, `trial-phone${path === '/' ? '-home' : path === '/try' ? '-travel' : '-try'}`)
  }
  assert.deepEqual(troubles, [])

  console.log('a phone: ok')
} catch (error) {
  if (troubles.length) console.error(troubles.join('\n'))
  throw error
} finally {
  await browser.close()
}
