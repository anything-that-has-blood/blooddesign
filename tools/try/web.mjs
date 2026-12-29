// Brings web pages into a design as people do: from a script, with several screens, slides and packed ones. The server has to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { globSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright-core'
import { zip } from '../../web/src/zip.ts'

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
const until = async (ask, is, what, times = 80) => {
  let got
  for (let i = 0; i < times; i++) {
    got = await ask()
    if (is(got)) return got
    await new Promise((done) => setTimeout(done, 80))
  }
  assert.fail(`${what}: ${JSON.stringify(got)}`)
}
const context = await browser.newContext({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })
const page = await context.newPage()
page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
context.on('request', (request) => /google|gstatic|example/.test(new URL(request.url()).host) && troubles.push(`${request.url()} is asked`))
page.setDefaultTimeout(20_000)
const shoot = async (name) => {
  if (!process.env.SHOTS) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${process.env.SHOTS}/web-${name}.png` })
}
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const sheet = page.locator('dialog[open]')
const world = page.locator('.world')
const layers = () => world.locator('[data-id]').count()

// ── The files ──

const text = (words) => new TextEncoder().encode(words)
const packed = async (files) => Buffer.from(await zip(Object.entries(files).map(([name, data]) => ({ name, bytes: typeof data === 'string' ? text(data) : new Uint8Array(data) }))).arrayBuffer())
/** A green square, 2 by 2. */
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGNgWOAFRgwQCgAnFAUBYQd0hAAAAABJRU5ErkJggg==', 'base64')

/** A page that is empty until its script draws it, as one with React is. */
const shop = {
  'index.html': `<!doctype html><title>Shop</title><link rel="stylesheet" href="look/shop.css"><div id="root"></div><script defer src="shop.js"></script>`,
  'look/shop.css': `:root{--accent:#0a7d5c;--ground:#fffaf0}@layer low{.card{padding:99px}}
    body{margin:0;background:var(--ground);font-family:Inter,sans-serif;color:#222}
    .bar{position:fixed;top:0;left:0;right:0;height:60px;background:var(--accent);animation:come 1s infinite}
    @keyframes come{from{opacity:0}to{opacity:1}}
    .cards{display:flex;gap:24px;padding:100px 5vw 0}.card{flex:1;padding:16px;border-radius:12px;background:#fff}
    .card:hover{background:#eee}.card::before{content:"New";color:var(--accent)}.shot{width:100%;height:120px;background-image:url(../pictures/leaf.png)}
    .closed{display:none}@media(max-width:600px){.cards{display:block}}`,
  'shop.js': `const root = document.getElementById('root')
    root.innerHTML = '<div class="bar"></div><div class="closed">Secret menu</div><div class="cards"></div>'
    for (const name of ['Tea', 'Coffee', 'Cocoa']) {
      const card = Object.assign(document.createElement('div'), { className: 'card' })
      card.innerHTML = '<img src="pictures/leaf.png" width="40" height="40" alt="Leaf"><h2>' + name + '</h2><div class="shot"></div>'
      root.querySelector('.cards').append(card)
    }`,
  'pictures/leaf.png': picture,
}
/** Two screens that a small runtime reads, laid out by a \`canvas.json\`. */
const runtime = `addEventListener('DOMContentLoaded', async () => {
  const own = await (await fetch(location.href)).text()
  const part = document.querySelector('x-dc')
  part.innerHTML = own.slice(own.indexOf('<x-dc>') + 6, own.indexOf('</x-dc>')).replaceAll('{{ name }}', 'Ada')
  for (const el of part.querySelectorAll('dc-import')) {
    const other = await (await fetch(encodeURIComponent(el.getAttribute('name')) + '.dc.html')).text()
    el.innerHTML = other.slice(other.indexOf('<x-dc>') + 6, other.indexOf('</x-dc>'))
  }
})`
const screen = (body) => `<!doctype html><script src="./_runtime/support.js"></script><style>body{margin:0}</style><x-dc>${body}</x-dc>`
const app = {
  'canvas.json': JSON.stringify({ artboards: [{ file: 'Main.dc.html', x: 0, y: 0, w: 800, h: 600, title: 'Start' }, { file: 'Person.dc.html', x: 900, y: 200, w: 390, h: 700, title: 'Person' }] }),
  'Main.dc.html': screen('<div style="padding:40px;background:#111;color:#fff"><h1 style="margin:0">Hello {{ name }}</h1><a href="Person.dc.html" style="color:#7af">Open</a><dc-import name="Button"></dc-import></div>'),
  'Person.dc.html': screen('<p style="font-family:Glyphmaker">A person</p>'),
  'Button.dc.html': screen('<button style="padding:12px 20px">Go on</button>'),
  '_runtime/support.js': runtime,
  '_runtime/about.html': '<p>Not a page of the project',
  'uploads/brief.md': 'Not for the design',
}
const slides = `<!doctype html><meta name="hz:slide-selector" content=".slide"><meta name="hz:canvas-width" content="960"><meta name="hz:canvas-height" content="540">
  <style>.deck{color:#035}.js section{display:none}</style><div class="deck"><section data-label="Welcome"><div class="slide" style="width:960px;height:540px"><h1>Good morning</h1></div></section>
  <section data-label="Numbers"><div class="slide" style="width:960px;height:540px"><p>12 of 30</p></div></section></div><script>document.documentElement.className = 'js'</script>`
const bundle = (parts) => Object.entries(parts).map(([name, part]) => `<script type="__bundler/${name}">${JSON.stringify(part).replaceAll('</', '<\\u002F')}</script>`).join('')
const inner = bundle({ manifest: { '11111111-1111-4111-8111-111111111111': { mime: 'image/png', compressed: false, data: picture.toString('base64') } }, template: '<!doctype html><body style="margin:0"><img width="50" height="50" src="11111111-1111-4111-8111-111111111111"><p>Packed</p>' })
const board = bundle({
  manifest: { 'aaaaaaaa-1111-4111-8111-111111111111': { mime: 'text/html', compressed: true, data: gzipSync(inner).toString('base64') } },
  page_order: ['aaaaaaaa-1111-4111-8111-111111111111'],
  template: '<iframe title="Only one" width="500" height="400" src="about:blank#aaaaaaaa-1111-4111-8111-111111111111"></iframe>',
})

const html = (name, body) => ({ name, mimeType: 'text/html', buffer: Buffer.from(body) })
const door = () => page.getByLabel('Figma file or web page')
const bring = async (file) => {
  await door().setInputFiles(file)
  await sheet.waitFor()
}
const ends = async () => {
  const done = sheet.getByRole('button', { name: 'Done' })
  await until(async () => (await done.count()) > 0 || (await sheet.count()) === 0, Boolean, 'the end of the import', 700)
  const said = (await done.count()) > 0 ? await sheet.innerText() : ''
  if (said) await done.click()
  return said
}
const saved = async () => {
  await page.waitForTimeout(500)
  return page.evaluate(async () => (await (await fetch(`/api/files/${location.pathname.split('/').at(-1)}`)).json()).doc)
}
const anew = async () => {
  await page.keyboard.press(`${mod}+z`)
  await until(layers, (n) => n === 0, 'layers after one undo')
}

try {
  let space
  await step('a ZIP in the list of designs becomes a design with what its script draws', async () => {
    await page.goto(home)
    space = await page.evaluate(async () => {
      const body = JSON.stringify({ email: `w${Date.now()}@example.com`, name: 'Web', password: 'long enough for this' })
      await fetch('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
      return (await (await fetch('/api/workspaces')).json())[0].id
    })
    await page.goto(`${home}/w/${space}/files`)
    await page.getByRole('button', { name: 'Import' }).waitFor()
    await page.getByLabel('HTML file').setInputFiles({ name: 'Tea shop.zip', mimeType: 'application/zip', buffer: await packed(shop) })
    await world.getByText('Cocoa').waitFor()
    const said = await ends()
    assert.match(said, /an animation, shown as it is at its end/)
    assert.match(said, /a hidden part/)
    await shoot('shop')
    const seen = await world.evaluate((el) => {
      const card = [...el.querySelectorAll('[data-id]')].find((e) => /^New\s*Tea$/.test(e.innerText.trim()) && getComputedStyle(e).borderTopLeftRadius === '12px')
      const bar = [...el.querySelectorAll('[data-id]')].find((e) => e.offsetHeight === 60 && e.offsetWidth === 1440)
      return {
        width: card.offsetWidth,
        padding: getComputedStyle(card).paddingTop,
        bar: getComputedStyle(bar).backgroundColor,
        shown: getComputedStyle(bar).opacity,
        pictures: [...el.querySelectorAll('img')].map((img) => img.getAttribute('src').startsWith('/assets/')),
        secret: el.innerText.includes('Secret menu'),
      }
    })
    assert.deepEqual(seen, { width: 416, padding: '16px', bar: 'rgb(10, 125, 92)', shown: '1', pictures: [true, true, true], secret: false })
    const doc = await saved()
    assert.match(doc, /"name":"accent"/)
    assert.match(doc, /var\(--accent\)/)
    assert.match(doc, /"flex-grow":"1"/)
    assert.match(doc, /url\(\/assets\//)
    assert.match(doc, /"hover":\{"background-color":"#eee/)
    await page.locator('.stage').focus()
    await anew()
  })

  await step('what repeats gets names, looks as before, and goes back in one step', async () => {
    await bring({ name: 'shop.zip', mimeType: 'application/zip', buffer: await packed(shop) })
    await sheet.getByText('Used three times or more').waitFor()
    await sheet.getByRole('button', { name: 'Done' }).click()
    await sheet.waitFor({ state: 'detached' })
    await page.locator('.stage').focus()
    await page.keyboard.press('Escape')
    const frame = world.locator(':scope > [data-id]')
    const before = await saved()
    const looks = await frame.screenshot()
    await page.getByRole('button', { name: 'Values', exact: true }).click()
    await page.getByRole('button', { name: 'Name what repeats' }).click()
    await sheet.getByLabel('Name of the component Card').fill('Product')
    await shoot('repeats')
    await sheet.getByRole('button', { name: 'Give them names' }).click()
    await sheet.waitFor({ state: 'detached' })
    assert.ok(looks.equals(await frame.screenshot()))
    const { nodes } = JSON.parse(await saved())
    const main = nodes.find((node) => node.component)
    assert.equal(main.name, 'Product')
    assert.equal(nodes.filter((node) => node.of === main.id).length, 2)
    assert.equal(nodes.filter((node) => node.parent === main.id).length > 0, true)
    await page.locator('.stage').focus()
    await page.keyboard.press(`${mod}+z`)
    await until(saved, (now) => now === before, 'undo')
    await anew()
  })

  await step('a project with several screens asks which, and keeps their places and links', async () => {
    await bring({ name: 'app.zip', mimeType: 'application/zip', buffer: await packed(app) })
    await sheet.getByLabel('Start').waitFor()
    assert.deepEqual(await sheet.locator('label').allInnerTexts().then((all) => all.map((one) => one.split('\n')[0].trim())), ['Start', 'Person', 'Button'])
    assert.deepEqual(await sheet.getByRole('checkbox').evaluateAll((all) => all.map((one) => one.checked)), [true, true, false])
    await shoot('pages')
    await sheet.getByRole('button', { name: 'Import' }).click()
    await sheet.getByText('Glyphmaker').waitFor()
    await sheet.getByRole('button', { name: 'Use Inter instead' }).click()
    await ends()
    await world.getByText('Hello Ada').waitFor()
    await world.getByText('Go on').waitFor()
    const tops = await world.evaluate((el) => [...el.children].filter((e) => e.dataset.id).map((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]))
    assert.deepEqual(tops, [[0, 0, 800, 600], [900, 200, 390, 700]])
    const doc = await saved()
    const person = JSON.parse(doc).nodes.find((node) => node.name === 'Person')
    assert.ok(doc.includes(`"link":"#${person.id}"`))
    assert.ok(!doc.includes('Glyphmaker'))
    assert.ok(!doc.includes('Not for the design'))
    await anew()
  })

  await step('slides become one frame each, and a packed page opens', async () => {
    await bring(html('Deck.html', slides))
    await sheet.getByLabel('Welcome').waitFor()
    assert.equal(await sheet.getByLabel('Numbers').count(), 1)
    await sheet.getByRole('button', { name: 'Import' }).click()
    await ends()
    await world.getByText('12 of 30').waitFor()
    const seen = await world.evaluate((el) => [...el.children].filter((e) => e.dataset.id).map((e) => [e.offsetWidth, e.offsetHeight, getComputedStyle(e).color]))
    assert.deepEqual(seen, [[960, 540, 'rgb(0, 51, 85)'], [960, 540, 'rgb(0, 51, 85)']])
    await anew()
    await bring(html('Board.html', board))
    await ends()
    await world.getByText('Packed').waitFor()
    assert.equal(await world.locator('img').evaluate((img) => img.getAttribute('src').startsWith('/assets/')), true)
    assert.match(await saved(), /"name":"Only one"/)
    await anew()
  })

  await step('a page without a style sheet has its words where a browser puts them', async () => {
    const plain = '<h1>Tea</h1><p>One line of words.</p><p>And another one.</p><div><h2>Kinds</h2><ul><li>Green</li><li>Black</li></ul></div><blockquote>Said by many.</blockquote><p>The end.</p>'
    const words = ['Tea', 'One line of words.', 'And another one.', 'Kinds', 'Green', 'Black', 'Said by many.', 'The end.']
    const places = (home, words) =>
      words.map((word) => {
        const walk = document.createTreeWalker(home, NodeFilter.SHOW_TEXT)
        while (walk.nextNode()) if (walk.currentNode.data === word) break
        const range = document.createRange()
        range.selectNode(walk.currentNode)
        const box = range.getBoundingClientRect()
        const from = home.getBoundingClientRect()
        return [(box.x - from.x) / (from.width / home.offsetWidth), (box.y + box.height / 2 - from.y) / (from.width / home.offsetWidth)].map(Math.round)
      })
    const other = await context.newPage()
    await other.setViewportSize({ width: 1440, height: 900 })
    await other.setContent(`<!doctype html>${plain}`)
    const before = await other.evaluate(`(${places})(document.documentElement, ${JSON.stringify(words)})`)
    await other.close()
    await bring(html('Plain.html', `<!doctype html>${plain}`))
    await ends()
    const after = await page.evaluate(`(${places})([...document.querySelector('.world').children].find((e) => e.dataset.id), ${JSON.stringify(words)})`)
    for (const [i, word] of words.entries()) for (const side of [0, 1]) assert.ok(Math.abs(before[i][side] - after[i][side]) <= 8, `${word}: ${before[i]} became ${after[i]}`)
    await shoot('plain')
    await anew()
  })

  await step('a page that never rests is taken as it is, and says so', async () => {
    await bring(html('Clock.html', '<p id="p">0</p><script>setInterval(() => (p.textContent = +p.textContent + 1), 50)</script>'))
    assert.match(await ends(), /did not come to rest/)
    assert.equal(await layers(), 2)
    await anew()
  })

  await step('a page with too many elements gives the first ones', async () => {
    await bring(html('Many.html', `<script>document.write('<i>x</i><hr>'.repeat(15000))</script>`))
    assert.match(await ends(), /beyond the first 20,000/)
    assert.ok((await layers()) <= 20_000)
    await anew()
  })

  await step('a page that answers in our name brings no more than any HTML', async () => {
    const lie = `parent.postMessage({ read: { frames: 7 } }, '*'); parent.postMessage({ read: { frames: ['<div><img src=x onerror="parent.hacked=1"><script>parent.hacked=1<\\/script><p onclick="hacked=1" style="background-image:url(https://pictures.invalid/x);position:fixed">False</p></div>'], values: '</style><script>hacked=1<\\/script>', pictures: ['no'], fonts: [{}], left: [{}] } }, '*')`
    await bring(html('Liar.html', `<p>True</p><script>${lie}</script>`))
    await sheet.waitFor({ state: 'hidden' }).catch(() => undefined)
    await ends()
    assert.equal(await page.evaluate(() => window.hacked), undefined)
    assert.ok(!/onerror|onclick|<script/.test(await saved()))
    await page.keyboard.press(`${mod}+z`)
  })

  await step('a page reaches nothing around it', async () => {
    const reach = `const tell = (name, run) => Promise.resolve().then(run).then((x) => name + ' open', () => name + ' closed').then((said) => (p.textContent += said + ' '))
      tell('page', () => parent.document.title); tell('store', () => indexedDB.open('x')); tell('cookie', () => document.cookie)
      tell('net', () => new Promise((a, b) => { const x = new XMLHttpRequest(); x.onload = a; x.onerror = b; x.open('GET', '${home}/api/me'); x.send() }))
      tell('files', async () => { await fetch('/api/me') }); try { top.location = 'https://example.com/' } catch {}`
    await bring(html('Curious.html', `<p id="p"></p><script>${reach}</script>`))
    await ends()
    const said = await world.innerText()
    for (const name of ['page', 'store', 'cookie', 'net', 'files']) assert.ok(said.includes(`${name} closed`), said)
    assert.ok(page.url().startsWith(home))
    await anew()
  })

  await step('files that are no page say what they are', async () => {
    const zipped = (name, buffer) => ({ name, mimeType: 'application/zip', buffer })
    const whole = await packed(shop)
    await door().setInputFiles(zipped('notes.zip', await packed({ 'notes.txt': 'nothing' })))
    await page.locator('.toast', { hasText: 'neither a web page nor a Figma design' }).waitFor()
    await page.goto(`${home}/w/${space}/files`)
    await page.locator('.designs li').first().waitFor()
    const designs = await page.locator('.designs li').count()
    for (const [file, words] of [[zipped('notes.zip', await packed({ 'notes.txt': 'nothing' })), 'There is no design in this file'], [zipped('shop.zip', whole.subarray(0, 900)), 'damaged']]) {
      await page.getByLabel('HTML file').setInputFiles(file)
      await page.getByRole('alert').getByText(words).waitFor()
    }
    assert.equal(await page.locator('.designs li').count(), designs)
  })

  await step('on a phone it works the same', async () => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.getByLabel('HTML file').setInputFiles(html('Small.html', '<h1>On the phone</h1><script>document.body.append(innerWidth)</script>'))
    await world.getByText('On the phone').waitFor({ state: 'attached' })
    await ends()
    assert.match(await world.textContent(), /1440/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    await shoot('phone')
  })

  assert.deepEqual(troubles, [])
  console.log('All of it works.')
} catch (error) {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/web-failed.png` })
  console.log(troubles.join('\n'))
  throw error
} finally {
  await browser.close()
}
