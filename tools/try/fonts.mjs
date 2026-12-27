// Brings a typeface into a design as people do, in a real browser: the server and a worker have to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const home = process.env.SERVER ?? 'http://localhost:8080'
const kept = ['.cache', 'Library/Caches'].map((at) => `${process.env.HOME}/${at}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
})
const troubles = []
const until = async (ask, is, what) => {
  let got
  for (let i = 0; i < 80; i++) {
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
page.on('console', (said) => /Content Security Policy|decode downloaded font/i.test(said.text()) && troubles.push(said.text()))
// Nobody else may hear the name of a typeface that somebody brought.
context.on('request', (request) => /google|gstatic/.test(new URL(request.url()).host) && troubles.push(`${request.url()} is asked`))
page.setDefaultTimeout(8000)
page.on('dialog', (dialog) => dialog.accept())
const shoot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/fonts-${name}.png` })
const right = page.locator('.right')
const sheet = page.locator('dialog[open]')

/** A file of ours under another name stands for the one of a brand. */
const sheetOf = await (await fetch(`${home}/fonts/Unbounded.css`)).text()
const at = sheetOf.match(/url\(["']?([^)"']*-latin-wght-normal[^)"']*)/)[1]
const brand = Buffer.from(await (await fetch(new URL(at, `${home}/fonts/`))).arrayBuffer())
const files = [{ name: 'NightFerry-Variable.woff2', mimeType: 'font/woff2', buffer: brand }]
const words = '<div data-name="Poster" style="width:900px;padding:72px;background:#12263a;color:#ffcf3f;display:flex;flex-direction:column;gap:20px"><h1 style="font-size:76px;font-weight:700;line-height:1.05">Tonight across the bay</h1><p style="font-size:24px;color:#e8eff3">Seven crossings each night, all year.</p></div>'

const paste = async (html) => {
  await page.evaluate((html) => {
    const data = new DataTransfer()
    data.setData('text/plain', html)
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, html)
}
/** Picks a text inside its frame. */
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const pick = async (title) => {
  await page.locator('.world [data-kind=text]', { hasText: title }).click({ modifiers: [mod], force: true })
  await right.getByLabel('Font', { exact: true }).waitFor()
}
/** The first font of an element, and whether a file for it is there. */
const fontOf = (text, of = page) =>
  of.evaluate(async (text) => {
    const el = [...document.querySelectorAll('.world [data-id]')].find((e) => e.textContent === text && !e.querySelector('[data-id]'))
    const family = getComputedStyle(el).fontFamily.split(',')[0].replaceAll('"', '')
    const loaded = [...document.fonts].some((f) => f.family.replaceAll('"', '') === family && f.status === 'loaded')
    return { family, loaded, width: el.scrollWidth }
  }, text)
const bring = async () => {
  await right.getByRole('button', { name: 'Add a typeface' }).click()
  await sheet.locator('input[type=file]').setInputFiles(files)
  await sheet.locator('.brought li').waitFor()
  assert.equal(await sheet.getByLabel('Name', { exact: true }).inputValue(), 'Night Ferry')
  assert.equal(await sheet.getByLabel('Weight', { exact: true }).inputValue(), '100 900')
}
const saved = async () => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export', exact: true }).last().click()])
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) }
}
const save = async (kind) => {
  await page.locator('header, .top').getByRole('button', { name: 'Export' }).first().click()
  await page.locator('.menu').getByText('All pages, or some of them').click()
  await sheet.getByLabel('Save as').selectOption(kind)
  return saved()
}

try {
  let design
  let desk
  await step('an account and a design', async () => {
    await page.goto(home)
    const { file, space } = await page.evaluate(async () => {
      const ask = async (method, path, body, csrf = '') => {
        const res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, ...(body ? { body: JSON.stringify(body) } : {}) })
        if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
        return res.json()
      }
      const { csrf } = await ask('POST', '/signup', { email: `f${Date.now()}@example.com`, name: 'Fonts', password: 'long enough for this' })
      const [space] = await ask('GET', '/workspaces')
      const made = await ask('POST', `/workspaces/${space.id}/files`, { name: 'Poster' }, csrf)
      return { file: made.id, space: space.id }
    })
    design = `${home}/d/${file}`
    desk = `${home}/w/${space}/plan`
    await page.goto(design)
    await page.locator('.stage').waitFor()
    await paste(words)
    await page.locator('.world >> text=Tonight across the bay').waitFor()
  })

  // Somebody else who has the design open all the time.
  const beside = await context.newPage()
  await beside.goto(design)
  await beside.locator('.world >> text=Tonight across the bay').waitFor()
  await page.bringToFront()

  await step('a typeface comes in at the font field', async () => {
    await pick('Tonight across')
    const before = await fontOf('Tonight across the bay')
    await bring()
    await page.waitForTimeout(400)
    await shoot('sheet')
    await sheet.getByRole('button', { name: 'Add 1 file' }).click()
    const now = await until(() => fontOf('Tonight across the bay'), (f) => f.family === 'Night Ferry' && f.loaded, 'the text has the font')
    assert.notEqual(now.width, 0)
    assert.notEqual(before.family, now.family)
    await sheet.waitFor({ state: 'detached' })
    await until(async () => (await right.getByLabel('Height', { exact: true }).getAttribute('placeholder')) ?? '', (h) => Math.round(Number(h)) === 160, 'the panel measures again')
    await shoot('canvas')
    await until(() => fontOf('Tonight across the bay', beside), (f) => f.family === 'Night Ferry' && f.loaded, 'the other page has it too')
    await beside.close()
  })

  await step('undo takes the font from the text, and redo gives it back', async () => {
    await page.locator('.stage').focus()
    await page.keyboard.press(`${mod}+z`)
    await until(() => fontOf('Tonight across the bay'), (f) => f.family !== 'Night Ferry', 'undo')
    await page.keyboard.press(`${mod}+Shift+z`)
    await until(() => fontOf('Tonight across the bay'), (f) => f.family === 'Night Ferry', 'redo')
  })

  await step('a file twice is refused with a reason', async () => {
    await bring()
    await sheet.getByRole('button', { name: 'Add 1 file' }).click()
    await sheet.getByText('is there already').waitFor()
    await sheet.getByLabel('Close').click()
  })

  await step('it is there after loading, and by name in the next design', async () => {
    await page.waitForTimeout(400)
    await page.reload()
    await until(() => fontOf('Tonight across the bay').catch(() => ({})), (f) => f.family === 'Night Ferry' && f.loaded, 'after loading')
    await pick('Seven crossings')
    const field = right.getByLabel('Font', { exact: true })
    assert.ok((await page.locator('datalist#fonts option').evaluateAll((all) => all.map((o) => o.value))).includes('Night Ferry'))
    await field.fill('Night Ferry')
    await field.press('Enter')
    await until(() => fontOf('Seven crossings each night, all year.'), (f) => f.family === 'Night Ferry' && f.loaded, 'typed name')
  })

  await step('Play shows it', async () => {
    await page.getByRole('button', { name: /^Play/ }).first().click()
    const frame = page.frameLocator('.play iframe')
    await frame.getByText('Tonight across the bay').waitFor()
    await until(() => frame.locator('body').evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family)), (all) => all.some((f) => f.includes('Night Ferry')), 'fonts in Play')
    await page.getByRole('button', { name: 'Stop playing' }).click()
  })

  await step('an agent names it, also in a live frame', async () => {
    const said = await page.evaluate(
      async ([space, design]) => {
        const { csrf } = await (await fetch('/api/me')).json()
        const { link } = await (
          await fetch(`/api/workspaces/${space}/keys`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: '{"name":"agent"}' })
        ).json()
        const call = async (name, args) => {
          const res = await fetch('/mcp', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${link}` },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { design, ...args } } }),
          })
          return (await res.json()).result.content[0].text
        }
        const read = await call('read_design', {})
        const html = '<style>h1{font:700 40px "Night Ferry"}</style><h1>Boarding now</h1>'
        const made = await call('draw_live', { name: 'Board', width: 600, height: 200, html })
        return { read, made, code: await call('get_code', { node: made.split('New: ')[1] }) }
      },
      [desk.split('/').at(-2), design.split('/').at(-1)],
    )
    assert.ok(said.read.includes('Typefaces of this workspace: Night Ferry'))
    assert.ok(said.made.startsWith('Done'), said.made)
    const live = async () => {
      for (const frame of page.frames()) {
        const fonts = await frame.evaluate(() => document.body?.textContent.includes('Boarding now') && self !== top && [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family)).catch(() => false)
        if (fonts) return fonts
      }
      return []
    }
    await page.keyboard.press('Shift+1')
    await until(live, (all) => all.some((f) => f.includes('Night Ferry')), 'fonts in a live frame')
    await shoot('live')
    await page.locator('.line', { hasText: 'Board' }).first().click()
    await page.keyboard.press('Delete')
  })

  await step('a web page has the font in it', async () => {
    const { name, bytes } = await save('html')
    const text = bytes.toString()
    assert.ok(name.endsWith('.html') && text.includes('url(data:font/woff2;base64,') && !text.includes('/assets/') && !text.includes('googleapis'))
    const other = await context.newPage()
    await other.setContent(text)
    await other.evaluate(() => document.fonts.ready)
    assert.ok(await other.evaluate(() => [...document.fonts].some((f) => f.family.includes('Night Ferry') && f.status === 'loaded')))
    await other.close()
  })

  await step('React and Godot get the file', async () => {
    for (const [kind, path] of [
      ['react', 'public/assets/'],
      ['godot', 'night_ferry_100_900.woff2'],
    ]) {
      const { bytes } = await save(kind)
      assert.ok(bytes.includes(path), `${kind} has ${path}`)
      assert.ok(bytes.includes(brand.subarray(0, 400)), `${kind} has the font`)
    }
  })

  await step('a picture from the server shows the font', async () => {
    const shot = async () => (await save('png')).bytes
    const own = await shot()
    await page.locator('.line', { hasText: 'Tonight across' }).first().click()
    const field = right.getByLabel('Font', { exact: true })
    await field.fill('Inter')
    await field.press('Enter')
    await until(() => fontOf('Tonight across the bay'), (f) => f.family === 'Inter', 'Inter')
    const plain = await shot()
    await field.fill('Unbounded')
    await field.press('Enter')
    await until(() => fontOf('Tonight across the bay'), (f) => f.family === 'Unbounded' && f.loaded, 'the same font of ours')
    const ours = await shot()
    /** How much of two pictures is not the same. */
    const apart = (one, other) =>
      page.evaluate(
        async (both) => {
          const [a, b] = await Promise.all(
            both.map(async (text) => {
              const map = await createImageBitmap(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]))
              const c = new OffscreenCanvas(900, 420).getContext('2d')
              c.drawImage(map, 0, 0)
              return c.getImageData(0, 0, 900, 420).data
            }),
          )
          let off = 0
          for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 60) off += 1
          return off / (a.length / 4)
        },
        [one, other].map((bytes) => bytes.toString('base64')),
      )
    const [near, far] = [await apart(own, ours), await apart(own, plain)]
    assert.ok(near < 0.002 && far > 0.02, `like the same font of ours: ${near}, like Inter: ${far}`)
    if (process.env.SHOTS) (await import('node:fs')).writeFileSync(`${process.env.SHOTS}/fonts-camera.png`, own)
  })

  await step('the settings list it, and take it away', async () => {
    await page.goto(desk)
    const row = page.locator('.lines li', { hasText: 'Night Ferry' })
    await row.waitFor()
    await page.waitForTimeout(300)
    await shoot('settings')
    await row.getByRole('button', { name: /^Delete Night Ferry/ }).click()
    await row.waitFor({ state: 'detached' })
  })

  await step('without an account the design itself has the file', async () => {
    const guest = await browser.newContext({ viewport: { width: 1600, height: 900 } })
    const other = await guest.newPage()
    other.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
    other.setDefaultTimeout(8000)
    await other.goto(`${home}/try?sample=ferry`)
    await other.locator('.world >> text=Hold my seats').waitFor()
    const data = await other.evaluateHandle(
      ([text, name]) => {
        const all = new DataTransfer()
        all.items.add(new File([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], name))
        return all
      },
      [brand.toString('base64'), files[0].name],
    )
    await other.locator('.stage').dispatchEvent('drop', { dataTransfer: data })
    await other.locator('dialog[open]').getByRole('button', { name: 'Add 1 file' }).click()
    await until(
      () => other.evaluate(() => [...document.fonts].some((f) => f.family.includes('Night Ferry'))),
      (is) => is,
      'the design has the font',
    )
    await other.waitForTimeout(400)
    await other.reload()
    await until(() => other.evaluate(() => [...document.fonts].some((f) => f.family.includes('Night Ferry'))), (is) => is, 'after loading')
    await guest.close()
  })
  assert.deepEqual(troubles, [])
} catch (error) {
  await shoot('trouble')
  console.error(troubles)
  throw error
} finally {
  await browser.close()
}
