// Uses the landing page and the documentation. `bin/site web/pages pages` makes them, and this serves them as GitHub Pages does.
// With SERVER it uses those of a server, or the ones that are out there: SERVER=https://anything-that-has-blood.github.io/blooddesign.
import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'

const folder = new URL('../../web/pages/', import.meta.url).pathname
const kinds = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.woff2': 'font/woff2', '.webp': 'image/webp',
}
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  const name = path.startsWith('/blooddesign/') ? path.slice(13) : 'nothing'
  const found = !name.includes('..') && (name === '' || name.endsWith('/') ? [`${name}index.html`] : [name, `${name}.html`]).find((n) => extname(n) && existsSync(folder + n))
  res.writeHead(found ? 200 : 404, { 'content-type': kinds[extname(found || '404.html')] ?? 'application/octet-stream' })
  res.end(readFileSync(folder + (found || '404.html')))
})
if (!process.env.SERVER) await new Promise((done) => server.listen(0, '127.0.0.1', done))
const home = process.env.SERVER ?? `http://127.0.0.1:${server.address().port}/blooddesign`
const ours = new URL(home).origin
/** On a server the button leads to its own editor. */
const isPages = new URL(home).pathname !== '/'

const kept = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...globSync(kept)].findLast((path) => globSync(path).length > 0),
})
const troubles = []
const open = async (options) => {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.on('console', (m) => m.type() === 'error' && troubles.push(`${page.url()}: ${m.text()}`))
  page.on('response', (r) => r.status() >= 400 && troubles.push(`${r.status()} ${r.url()}`))
  page.on('request', (r) => !r.url().startsWith(ours) && !r.url().startsWith('data:') && !r.url().startsWith('https://designyard.app') && troubles.push(`it asks others: ${r.url()}`))
  return page
}
const shoot = async (page, name) => {
  if (!process.env.SHOTS) return
  await page.evaluate(() => Promise.all([...document.images].map((i) => ((i.loading = 'eager'), i.decode().catch(() => undefined)))))
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })
}
const step = async (name, work) => {
  await work()
  console.log(`${name}: ok`)
}
const look = (page) => page.evaluate(() => document.documentElement.dataset.look)
const wide = { viewport: { width: 1440, height: 900 }, colorScheme: 'light' }
const small = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light' }

try {
  // A server and GitHub Pages read them as another user.
  if (!process.env.SERVER) assert.deepEqual(globSync(`${folder}**/*`).filter((f) => statSync(f).isFile() && (statSync(f).mode & 0o044) !== 0o044), [], 'files that only their owner can read')
  // Safari on an iPhone shows no SVG as an icon.
  const start = await (await fetch(`${home}/`)).text()
  for (const [rel, kind] of [['apple-touch-icon', 'image/png'], ['icon', 'image/']]) {
    const answer = await fetch(new URL(start.match(new RegExp(`<link rel="${rel}" href="([^"]+)`))[1], home))
    assert.ok(answer.ok && answer.headers.get('content-type').startsWith(kind), `${rel}: ${answer.status} ${answer.headers.get('content-type')}`)
  }
  const page = await open({ ...wide, permissions: ['clipboard-read', 'clipboard-write'] })
  await step('the landing page, and the way to the documentation', async () => {
    await page.goto(`${home}/`)
    await shoot(page, 'landing')
    if (isPages) assert.equal(await page.locator('a[href*="login"], a[href*="signup"], #plans').count(), 0, 'nothing leads to accounts')
    assert.ok(!(await page.content()).includes('{{'), 'no marks are left')
    await page.locator('#run [data-copy]').click()
    await page.locator('.told.on', { hasText: 'Copied' }).waitFor()
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^curl -fsSL https:.* \| sh\nblooddesign local$/)
    await page.locator('header >> text=Docs').click()
    await page.getByRole('heading', { name: 'Install it. Design it. Ship the code.' }).waitFor()
    await shoot(page, 'docs')
  })

  await step('a slow link says so, and cannot be pressed twice', async () => {
    await page.goto(`${home}/`)
    // It stays here, as while the editor takes long to answer.
    await page.evaluate(() => addEventListener('click', (e) => e.preventDefault()))
    const link = page.locator('.hero a', { hasText: 'Try it without an account' })
    const before = await link.boundingBox()
    await link.click()
    await page.locator('.hero a[aria-busy=true] .spin').waitFor()
    assert.deepEqual(await page.locator('.hero .btn.main').boundingBox(), before, 'the button keeps its size')
    if (isPages) assert.equal(await page.locator('.hero .btn.main').getAttribute('href'), 'https://designyard.app/try')
  })

  // Each page, with its links, its pictures and its width.
  const pages = new Set()
  await step('every page of the documentation', async () => {
    await page.goto(`${home}/docs/`)
    for (const a of await page.locator('.topics a').all()) pages.add(await a.evaluate((el) => el.href))
    assert.ok(pages.size >= 31, `${pages.size} pages`)
    const left = [...pages]
    const visit = async () => {
      const [page, phone] = await Promise.all([open(wide), open(small)])
      for (let to = left.shift(); to; to = left.shift()) {
        await page.goto(to)
        const said = await page.evaluate(async () => {
          const pictures = [...document.querySelectorAll('.article img')]
          for (const i of pictures) i.loading = 'eager'
          await Promise.all(pictures.map((i) => i.decode().catch(() => undefined)))
          return {
            title: document.querySelector('h1').textContent,
            marks: document.body.innerHTML.includes('{{'),
            lost: pictures.filter((i) => i.naturalWidth !== Number(i.getAttribute("width"))).map((i) => i.src),
            here: document.querySelectorAll('.contents [aria-current=page]').length,
            links: [...document.querySelectorAll('main a[href^="#"]')].filter((a) => !document.getElementById(a.hash.slice(1))).map((a) => a.hash),
          }
        })
        assert.deepEqual({ ...said, title: '' }, { title: '', marks: false, lost: [], here: 1, links: [] }, to)
        await phone.goto(to)
        assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${to} fits a phone`)
        if (process.env.ALL) await shoot(page, `page-${to.split('/').at(-1)}`)
      }
      await Promise.all([page.context().close(), phone.context().close()])
    }
    await Promise.all([visit(), visit(), visit(), visit()])
  })

  await step('the page before and after, and the headings', async () => {
    await page.goto(`${home}/docs/checks`)
    await shoot(page, 'page')
    assert.equal(await page.locator('.on-page a').first().innerText(), 'Open the Checks panel')
    await page.locator('.on-page a').nth(2).click()
    await page.locator('.on-page a[aria-current]').nth(0).waitFor()
    await page.locator('a[rel=next]').click()
    await page.getByRole('heading', { level: 1, name: 'Work with an agent' }).waitFor()
    await page.locator('a[rel=prev]').click()
    await page.getByRole('heading', { level: 1, name: 'Check a design' }).waitFor()
  })

  await step('the search, with the keyboard', async () => {
    await page.keyboard.press('/')
    const field = page.locator('.finder input')
    await field.fill('contrast')
    await page.locator('#found a').first().waitFor()
    assert.match(await page.locator('#found a').first().innerText(), /Check a design/)
    assert.ok(await page.locator('#found mark').count())
    await shoot(page, 'search')
    await page.keyboard.press('ArrowDown')
    assert.equal(await page.locator('#found a').nth(1).getAttribute('aria-current'), 'true')
    await page.keyboard.press('ArrowUp')
    await field.fill('<img src=x onerror=alert(1)>')
    await page.locator('.finder-state', { hasText: 'Nothing has' }).waitFor()
    await field.fill('conflicts')
    await page.keyboard.press('Enter')
    await page.waitForURL(/docs\/git#resolve-conflicts$/)
    await page.keyboard.press('Control+k')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.finder[open]').count(), 0)
  })

  await step('a search that does not load says so, and can be tried again', async () => {
    const other = await open(wide)
    const before = troubles.length
    await other.route('**/search.json', (route) => route.abort())
    await other.goto(`${home}/docs/`)
    await other.locator('.pitch [data-find]').click()
    await other.locator('.finder-state', { hasText: 'did not load' }).waitFor()
    await other.unroute('**/search.json')
    await other.locator('.finder input').fill('figma')
    await other.locator('.finder-state button').click()
    await other.locator('#found a').first().waitFor()
    troubles.length = before
    await other.context().close()
  })

  await step('light and dark, kept for the next page', async () => {
    const choose = async (name) => {
      await page.locator('[popovertarget=looks]').click()
      await page.locator('#looks button', { hasText: name }).click()
    }
    await choose('Dark')
    assert.equal(await look(page), 'dark')
    await page.goto(`${home}/docs/checks`)
    assert.equal(await look(page), 'dark')
    await shoot(page, 'page-dark')
    await page.goto(`${home}/docs/`)
    await shoot(page, 'docs-dark')
    await page.goto(`${home}/`)
    await shoot(page, 'landing-dark')
    await choose('As the system')
    assert.equal(await look(page), 'light')
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.waitForFunction(() => document.documentElement.dataset.look === 'dark')
  })

  await step('a phone, with the contents in a drawer', async () => {
    const phone = await open(small)
    await phone.goto(`${home}/`)
    await shoot(phone, 'phone-landing')
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the landing page fits a phone')
    await phone.goto(`${home}/docs/`)
    await shoot(phone, 'phone-docs')
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the documentation fits a phone')
    await phone.goto(`${home}/docs/checks`)
    await shoot(phone, 'phone-page')
    const before = phone.url()
    await phone.locator('[data-contents]').tap()
    await phone.locator('.drawer[open] a[aria-current]').waitFor()
    await phone.waitForTimeout(300)
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/phone-contents.png` })
    // A touch beside it only closes it, also when a link is below.
    await phone.touchscreen.tap(20, 300)
    await phone.waitForFunction(() => !document.querySelector('.drawer').open)
    assert.equal(phone.url(), before)
    await phone.locator('[data-contents]').tap()
    await phone.locator('.drawer a', { hasText: 'Your first design' }).tap()
    await phone.waitForURL(/docs\/first-design$/)
    await phone.locator('header [data-find]').tap()
    await phone.locator('.finder input').fill('figma')
    await phone.locator('#found a').first().waitFor()
    assert.ok(await phone.evaluate(() => Number.parseFloat(getComputedStyle(document.querySelector('.finder input')).fontSize) >= 16), 'an iPhone does not zoom in')
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/phone-search.png` })
    await phone.context().close()
  })
  assert.deepEqual(troubles, [])

  if (isPages)
    await step('an address that is not there, and the old one of the editor', async () => {
      await page.goto(`${home}/docs/nothing`)
      await page.getByRole('heading', { name: 'There is no page at this address.' }).waitFor()
      const old = await (await page.request.get(`${home}/try`)).text()
      assert.match(old, /url=https:\/\/designyard\.app\/try"/)
    })
} catch (error) {
  if (troubles.length) console.error(troubles.join('\n'))
  throw error
} finally {
  await browser.close()
  server.close()
}
