// The checks of a design, as people use them on a desktop and a phone, and as an agent asks for them. The server and a worker have
// to run. CHROME_BIN names the browser.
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
  for (let i = 0; i < 80; i++) {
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
const text = (id, parent, words, style = {}) => add({ id, parent, kind: 'text', name: words, text: words, style: { 'font-size': '14px', 'line-height': '20px', ...style } })
const card = (id, name, pad) => [
  add({ id, parent: 'trips', name, style: { display: 'flex', 'flex-direction': 'column', gap: '4px', padding: pad, 'background-color': '#ffffff', border: '1px solid #dbe4e7' } }),
  text(`${id}-name`, id, name, { color: '#14252b' }),
  text(`${id}-left`, id, '6 seats left', { color: '#9db0b7' }),
]

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = ready(await context.newPage())
  const shoot = async (of, name) => process.env.SHOTS && of.screenshot({ path: `${process.env.SHOTS}/checks-${name}.png` })
  await page.goto(home)
  await page.evaluate(async () => {
    const body = JSON.stringify({ email: `checks${Date.now()}@example.com`, name: 'Ada', password: 'long enough for this' })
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
  const { id: file } = await send(`/api/workspaces/${space}/files`, { name: 'Boat trips' })
  await send(`/api/files/${file}/changes`, {
    tag: 't',
    ops: [
      { op: 'set_token', token: { name: 'text-soft', value: '#4c6068', kind: 'color' } },
      { op: 'add_page', page: { id: 'fine', name: 'Fine' } },
      add({ id: 'trips', parent: 'page1', name: 'Trips', style: { position: 'absolute', left: '0px', top: '0px', width: '390px', height: '600px', display: 'flex', 'flex-direction': 'column', gap: '16px', padding: '16px', 'background-color': '#eef5f7' } }),
      ...card('bay', 'Morning on the bay', '16px'),
      ...card('seal', 'Seal islands', '14px 16px 18px'),
      ...card('sun', 'Sunset crossing', '16px'),
      add({ id: 'book', parent: 'trips', name: 'Book', style: { display: 'flex', 'justify-content': 'center', 'align-items': 'center', width: '100px', height: '44px', 'background-color': '#0b6e8a' } }),
      text('book-words', 'book', 'Book the selected trip', { color: '#ffffff', 'white-space': 'nowrap' }),
      add({ id: 'good', parent: 'fine', name: 'Good', style: { position: 'absolute', left: '0px', top: '0px', width: '390px', height: '300px', padding: '16px', 'background-color': '#ffffff' } }),
      text('good-words', 'good', 'All is well', { color: '#14252b' }),
    ],
  })
  const saved = async (id) => JSON.parse((await get(`/api/files/${file}`)).doc).nodes.find((n) => n.id === id)
  const list = (of) => of.locator('.checks')
  const head = (of, name) => list(of).getByRole('button', { name })
  await page.goto(`${home}/d/${file}`)

  await step('the button counts by itself', async () => {
    await page.getByRole('button', { name: 'Checks, 3 findings' }).waitFor()
    await page.getByRole('button', { name: 'Checks, 3 findings' }).click()
    await list(page).getByText('3 findings on this page').waitFor()
    assert.match(await list(page).innerText(), /Contrast\s+1[\s\S]*2\.25 to 1, needs 4\.5[\s\S]*Text that does not fit\s+1[\s\S]*px outside of Book[\s\S]*Spacing\s+1[\s\S]*14 px above, 18 px below/)
    await shoot(page, 'list')
  })
  await step('a finding shows its layers', async () => {
    await head(page, /6 seats left/).click()
    await list(page).getByText('--text-soft, 6.6 to 1').waitFor()
    await list(page).getByText('Layer 1 of 3').waitFor()
    await list(page).getByRole('button', { name: 'Next layer' }).click()
    await list(page).getByText('Layer 2 of 3').waitFor()
    await shoot(page, 'one')
  })
  await step('one press repairs all of them, and undo takes it back', async () => {
    await list(page).getByRole('button', { name: 'Use --text-soft' }).click()
    await list(page).getByText('2 findings on this page').waitFor()
    await until('the colour is not kept', async () => (await saved('sun-left')).style.color === 'var(--text-soft)')
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    await list(page).getByText('3 findings on this page').waitFor()
    await head(page, /Seal islands/).click()
    await list(page).getByRole('button', { name: 'Use 16px' }).click()
    await until('the padding is not kept', async () => (await saved('seal')).style['padding-top'] === '16px' && (await saved('seal')).style['padding-bottom'] === '16px')
    await list(page).getByText('2 findings on this page').waitFor()
  })
  const { link: key } = await send(`/api/workspaces/${space}/keys`, { name: 'agent' })
  const agent = async (args) => {
    const got = await fetch(`${home}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check', arguments: { design: file, ...args } } }),
    })
    const said = await got.text()
    return JSON.parse(said.slice(said.indexOf('{'))).result.content[0].text
  }
  await step('an agent gets the same answer', async () => {
    const said = await agent({})
    assert.match(said, /^2 findings:/)
    assert.match(said, /2\.25 to 1, needs 4\.5\. Use var\(--text-soft\) instead of #9db0b7: 6\.6 to 1\. In bay-left, seal-left, sun-left/)
    assert.match(said, /Does not fit: "Book the selected trip"/)
    assert.match(await agent({ node: 'fine' }), /^Nothing found/)
  })
  await step('what people ignore stays away, for agents too', async () => {
    await head(page, /Book the selected trip/).click()
    await list(page).getByRole('button', { name: 'Ignore' }).click()
    await list(page).getByText('1 finding is ignored in this design.').waitFor()
    await list(page).getByText('1 finding on this page').waitFor()
    assert.match(await agent({}), /^1 finding:[\s\S]*ignore 1 more/)
    await list(page).getByRole('button', { name: 'Show again' }).click()
    await list(page).getByText('2 findings on this page').waitFor()
  })
  await step('a page without faults says so', async () => {
    await page.getByRole('button', { name: 'Fine', exact: true }).first().click()
    await list(page).getByText('Nothing found on this page').waitFor()
    await shoot(page, 'none')
    await list(page).getByRole('button', { name: 'Close the checks' }).click()
    await page.getByRole('navigation', { name: 'Right side' }).waitFor()
  })
  await step('dark mode is checked where a design has it', async () => {
    await page.getByRole('button', { name: 'Page 1', exact: true }).first().click()
    await send(`/api/files/${file}/changes`, { tag: 'd', ops: [
      { op: 'set_token', token: { name: 'ground', value: '#ffffff', dark: '#14252b', kind: 'color' } },
      { op: 'set', id: 'bay', key: 'style.background-color', value: 'var(--ground)' },
    ] })
    const said = await agent({})
    assert.match(said, /Morning on the bay": 1 to 1, needs 4\.5, in dark mode/)
  })
  const phone = ready(await (await browser.newContext({ ...devices['iPhone 13'], storageState: await context.storageState() })).newPage())
  await step('the same on a phone, from the menu', async () => {
    await phone.goto(`${home}/d/${file}`)
    await phone.getByRole('button', { name: 'More', exact: true }).tap()
    await phone.getByRole('menuitem', { name: /^Checks/ }).tap()
    await list(phone).getByText(/findings on this page/).waitFor()
    await shoot(phone, 'phone-list')
    await head(phone, /6 seats left/).first().tap()
    await list(phone).getByRole('button', { name: 'Next layer' }).waitFor()
    await shoot(phone, 'phone-one')
    for (const b of await list(phone).getByRole('button').all()) {
      const box = await b.boundingBox()
      assert(box && box.height >= 43.5, `a button of ${box?.height} px`)
    }
    const wide = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert(wide <= 0, `${wide} px too wide`)
    await list(phone).getByRole('button', { name: 'Close the checks' }).tap()
    await until('the panel stays open', async () => (await list(phone).count()) === 0)
  })
  assert.deepEqual(troubles, [])
} finally {
  await browser.close()
}
