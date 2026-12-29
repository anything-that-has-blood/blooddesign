// Brings a Figma file into a design, and layers from its clipboard, as people do. The server has to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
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
const until = async (ask, is, what) => {
  let got
  for (let i = 0; i < 80; i++) {
    got = await ask()
    if (is(got)) return got
    await new Promise((done) => setTimeout(done, 80))
  }
  assert.fail(`${what}: ${JSON.stringify(got)}`)
}
const context = await browser.newContext({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })
const page = await context.newPage()
page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
page.on('console', (said) => /Content Security Policy/i.test(said.text()) && troubles.push(said.text()))
context.on('request', (request) => /google|gstatic/.test(new URL(request.url()).host) && troubles.push(`${request.url()} is asked`))
page.setDefaultTimeout(8000)
const shoot = async (name) => {
  if (!process.env.SHOTS) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${process.env.SHOTS}/figma-${name}.png` })
}
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const sheet = page.locator('dialog[open]')
const world = page.locator('.world')
const layers = () => world.locator('[data-id]').count()

const sample = new URL('ticket.fig', import.meta.url).pathname
const file = readFileSync(sample)
/** The design in the file as it lies there, up to the next file in the ZIP. Figma puts the same into its HTML. */
const from = file.indexOf('fig-kiwi')
const design = file.subarray(from, file.indexOf('PK\x03\x04', from))
const copied = `<meta charset='utf-8'><span data-metadata="<!--(figmeta)e30=(/figmeta)-->"></span><span data-buffer="<!--(figma)${design.toString('base64')}(/figma)-->"></span><span>Ticket</span>`
const paste = (html) =>
  page.evaluate((html) => {
    const data = new DataTransfer()
    data.setData('text/html', html)
    data.setData('text/plain', 'Ticket')
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, html)

try {
  let space
  await step('a file in the list of designs becomes a design', async () => {
    await page.goto(home)
    space = await page.evaluate(async () => {
      const body = JSON.stringify({ email: `g${Date.now()}@example.com`, name: 'Figma', password: 'long enough for this' })
      await fetch('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
      return (await (await fetch('/api/workspaces')).json())[0].id
    })
    await page.goto(`${home}/w/${space}/files`)
    await page.getByRole('button', { name: 'Import' }).waitFor()
    await page.getByLabel('Figma file').setInputFiles(sample)
    await sheet.getByText('Tickets').waitFor()
    assert.equal(await sheet.getByRole('checkbox').count(), 2)
    await shoot('pages')
    await sheet.getByRole('button', { name: 'Import' }).click()
    await sheet.waitFor({ state: 'hidden' })
    await world.getByText('Buy the ticket').waitFor()
    assert.equal(await layers(), 18)
    assert.deepEqual(await page.locator('.pages [role=tab], .pages button').allInnerTexts().then((all) => all.filter((t) => /Tickets|Parts/.test(t))), ['Tickets', 'Parts'])
  })

  await step('it looks as it did, with its pictures and its dark values', async () => {
    const seen = await world.evaluate((el) => {
      const words = (text) => [...el.querySelectorAll('[data-id]')].filter((e) => e.childElementCount === 0 && e.textContent === text)
      const paper = [...el.querySelectorAll('[data-id]')].filter((e) => e.offsetHeight === 520).map((e) => getComputedStyle(e).backgroundColor)
      return { paper, title: getComputedStyle(words('Tonight across the bay')[0]).fontFamily, button: words('Show the ticket').length, picture: [...el.querySelectorAll('img')].map((e) => [e.getAttribute('src').startsWith('/assets/'), e.naturalWidth]) }
    })
    assert.deepEqual(seen, { paper: ['rgb(255, 250, 240)', 'rgb(20, 32, 46)'], title: 'Lora', button: 1, picture: [[true, 300], [true, 300]] })
    await shoot('imported')
  })

  await step('a change of a component shows in its copies', async () => {
    const corners = () => world.evaluate((el) => [...el.querySelectorAll('[data-kind=instance]')].map((e) => getComputedStyle(e).borderTopLeftRadius))
    const [before] = await corners()
    await page.getByRole('tab', { name: 'Parts' }).or(page.locator('.pages button', { hasText: 'Parts' })).first().click()
    await world.locator('[data-kind=frame]').filter({ hasText: /^Button$/ }).last().click({ position: { x: 20, y: 26 } })
    await page.getByLabel('Corner radius').fill('3')
    await page.getByLabel('Corner radius').press('Enter')
    await page.getByRole('tab', { name: 'Tickets' }).or(page.locator('.pages button', { hasText: 'Tickets' })).first().click()
    await until(corners, (all) => all.length === 2 && all.every((r) => r === '3px' && r !== before), 'corners of the copies')
    await shoot('changed')
    await page.keyboard.press(`${mod}+z`)
  })

  await step('one step takes all of it back, and another brings it again', async () => {
    await page.keyboard.press(`${mod}+z`)
    await until(layers, (n) => n === 0, 'layers after undo')
    await page.keyboard.press(`${mod}+Shift+z`)
    await until(layers, (n) => n === 18, 'layers after redo')
    await page.waitForTimeout(400)
    await page.reload()
    await until(layers, (n) => n === 18, 'layers after loading')
  })

  await step('layers from the clipboard of Figma land on the canvas', async () => {
    await page.goto(await page.evaluate(async (space) => {
      const { csrf } = await (await fetch('/api/me')).json()
      const made = await fetch(`/api/workspaces/${space}/files`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ name: 'Pasted' }) })
      return `/d/${(await made.json()).id}`
    }, space).then((path) => home + path))
    await page.locator('.stage').waitFor()
    await paste(copied)
    await world.getByText('Buy the ticket').waitFor()
    assert.equal(await layers(), 18)
    await page.locator('.toast', { hasText: 'Figma does not copy pictures' }).waitFor()
    await shoot('pasted')
    await page.keyboard.press(`${mod}+z`)
    await until(layers, (n) => n === 0, 'layers after undo')
  })

  await step('a large picture comes in a copy that fits how large it is seen', async () => {
    const id = await page.evaluate(async () => {
      const file = location.pathname.split('/').at(-1)
      const { csrf } = await (await fetch('/api/me')).json()
      const send = async (path, body) =>
        (await fetch(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body) })).json()
      const [space] = await (await fetch('/api/workspaces')).json()
      const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 800 })
      const pen = canvas.getContext('2d')
      for (let i = 0; i < 40; i++) {
        pen.fillStyle = `hsl(${i * 9} 80% 50%)`
        pen.fillRect(i * 40, 0, 40, 800)
      }
      const kept = await send(`/workspaces/${space.id}/pictures`, { name: 'Stripes', data: canvas.toDataURL('image/png').split(',')[1] })
      const page = document.querySelector('.world') && (await (await fetch(`/api/files/${file}`)).json()).doc.match(/"id":"([^"]+)"/)[1]
      const style = { position: 'absolute', left: '0px', top: '0px', width: '1600px', height: '800px' }
      await send(`/files/${file}/changes`, { tag: 'stripes', ops: [{ op: 'add', node: { id: 'stripes', kind: 'image', parent: page, src: `/assets/${kept.id}`, style } }] })
      return kept.id
    })
    const copy = (side) => page.request.get(`${home}/assets/${id}?side=${side}`)
    await until(async () => (await copy(256)).headers()['cache-control'], (kept) => kept.includes('immutable'), 'the copy')
    await page.reload()
    const seen = () => world.locator('img[src*="side="]').evaluate((img) => [img.naturalWidth, img.offsetWidth])
    await page.locator('.stage').focus()
    await page.keyboard.press('Shift+1')
    await until(seen, ([own, wide]) => own === 1024 && wide === 1600, 'the picture from near')
    await page.mouse.move(700, 450)
    await page.keyboard.down(mod)
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 60)
    await page.keyboard.up(mod)
    await until(seen, ([own, wide]) => own === 256 && wide === 1600, 'the picture from far away')
  })

  await step('dropping a file on the canvas asks the same', async () => {
    await page.evaluate((bytes) => {
      const data = new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], 'ticket.fig.zip'))
      document.querySelector('.stage').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
    }, file.toString('base64'))
    await sheet.getByText('Import ticket').waitFor()
    await sheet.getByLabel('Parts').uncheck()
    await sheet.getByRole('button', { name: 'Import' }).click()
    await until(layers, (n) => n === 18, 'layers')
    // The pictures were kept, so a paste from the same file has them now.
    await paste(copied)
    await until(layers, (n) => n === 36, 'layers after pasting')
    assert.equal(await world.evaluate((el) => [...el.querySelectorAll('img')].every((e) => e.getAttribute('src').startsWith('/assets/'))), true)
  })

  await step('closing the dialog while pictures go up brings nothing', async () => {
    await page.reload()
    await until(layers, (n) => n > 0, 'layers')
    const before = await layers()
    let let_go
    const held = new Promise((done) => (let_go = done))
    await page.route('**/pictures', async (route) => (await held, route.continue()))
    await page.getByLabel('Figma file').setInputFiles(sample)
    await sheet.getByRole('button', { name: 'Import' }).click()
    await sheet.getByText('Placing the layers').waitFor()
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })
    let_go()
    await page.waitForTimeout(600)
    assert.equal(await layers(), before)
    await page.unroute('**/pictures')
  })

  await step('without a connection it says so, and works when tried again', async () => {
    await page.reload()
    await page.locator('.stage').waitFor()
    await page.route('**/pictures', (route) => route.abort())
    await page.getByLabel('Figma file').setInputFiles(sample)
    await sheet.getByRole('button', { name: 'Import' }).click()
    await sheet.getByRole('alert').waitFor()
    await shoot('trouble')
    await page.unroute('**/pictures')
    await sheet.getByRole('button', { name: 'Import' }).click()
    await sheet.waitFor({ state: 'hidden' })
    await world.getByText('Buy the ticket').waitFor()
  })

  await step('without room the layers come without pictures', async () => {
    await page.reload()
    await page.route('**/pictures', (route) => route.fulfill({ status: 422, contentType: 'application/json', body: '{"fields":[{"field":"plan","message":"the Free plan has no more room for pictures and fonts"}]}' }))
    await page.locator('.stage').waitFor()
    await page.getByLabel('Figma file').setInputFiles(sample)
    await sheet.getByRole('button', { name: 'Import' }).click()
    await sheet.getByText('no more room for pictures').waitFor()
    await page.unroute('**/pictures')
    await sheet.getByRole('button', { name: 'Done' }).click()
  })

  await step('another file says what it is not', async () => {
    await page.getByLabel('Figma file').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('nothing') })
    await sheet.getByText('This is not a Figma file').waitFor()
    await page.keyboard.press('Escape')
    await page.goto(`${home}/w/${space}/files`)
    await page.locator('.designs li').first().waitFor()
    const designs = await page.locator('.designs li').count()
    await page.getByLabel('Figma file').setInputFiles({ name: 'notes.fig', mimeType: 'application/zip', buffer: Buffer.from('nothing') })
    await page.getByRole('alert').getByText('This is not a Figma file').waitFor()
    assert.equal(await page.locator('.designs li').count(), designs)
  })

  await step('an agent sends a file, and the page shows it', async () => {
    const send = (path, body) =>
      page.evaluate(async ([path, body]) => {
        const { csrf } = await (await fetch('/api/me')).json()
        return (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body) })).json()
      }, [path, body])
    const { link: key } = await send(`/api/workspaces/${space}/keys`, { name: 'Agent' })
    const { id } = await send(`/api/workspaces/${space}/files`, { name: 'By an agent' })
    await page.goto(`${home}/d/${id}`)
    await page.locator('.stage').waitFor()
    const tool = async (name, args) => {
      const asked = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { design: id, ...args } } }
      const answer = await fetch(`${home}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(asked) })
      return (await answer.json()).result.content[0].text
    }
    const command = (await tool('import_figma', {})).split('\n').find((line) => line.startsWith('base64')).replace('FILE.fig', sample)
    const said = execFileSync('sh', ['-c', command], { encoding: 'utf8' })
    assert.match(said, /^Imported\./)
    await world.getByText('Buy the ticket').waitFor()
    // Its component is there to build with.
    const [, button] = said.match(/ {2}(\S+) Button/)
    assert.match(await tool('draw', { html: `<div data-name="New" style="width:390px;padding:24px"><instance of="${button}"></instance></div>` }), /^Done/)
    await world.getByText('Button', { exact: true }).waitFor()
    await shoot('agent')
  })
  assert.deepEqual(troubles, [])
  console.log('All of it works.')
} catch (error) {
  console.error(error)
  console.error(troubles)
  await page.screenshot({ path: '.data/figma-failed.png' }).catch(() => {})
  process.exitCode = 1
} finally {
  await browser.close()
}
