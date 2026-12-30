// Makes a design system from the code of the small project in tools/try/harbor, changes that code, and takes over a part of it.
// It starts a server of its own from bin/ with a new data folder: node tools/try/fromcode.mjs (takes bin/server, bin/blooddesign and
// web/dist). CHROME_BIN names the browser, and SHOTS a folder for pictures.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, globSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const root = resolve(import.meta.dirname, '../..')
const bin = resolve(process.env.BIN ?? join(root, 'bin'))
const port = Number(process.env.PORT ?? 8098)
const home = `http://localhost:${port}`
const at = realpathSync(mkdtempSync(join(tmpdir(), 'blooddesign-from-code-')))
const project = join(at, 'harbor')
const env = { PATH: process.env.PATH, HOME: at, BLOODDESIGN_ADDRESS: home }
const running = new Set()
const start = (program, args, more = {}) => {
  const child = spawn(program, args, { env, stdio: ['ignore', 'pipe', 'pipe'], ...more })
  child.said = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (child.said += part))
  running.add(child)
  child.on('exit', () => running.delete(child))
  return child
}
const until = async (what, is, ms = 20_000) => {
  const end = Date.now() + ms
  for (;;) {
    if (await is()) return
    if (Date.now() > end) throw new Error(`This did not happen: ${what}`)
    await new Promise((go) => setTimeout(go, 100))
  }
}
const command = async (...args) => {
  const child = start(join(bin, 'blooddesign'), ['from-code', project, ...args])
  await until(`the end of from-code ${args.join(' ')}`, () => !running.has(child))
  assert.equal(child.exitCode, 0, child.said)
  return child.said
}
const edit = (path, was, now) => {
  const text = readFileSync(join(project, path), 'utf8')
  assert.ok(text.includes(was), `${path} has ${was}`)
  writeFileSync(join(project, path), text.replace(was, now))
}
const step = async (name, run) => {
  await run()
  console.log(`${name}: ok`)
}
const kept = ['.cache', 'Library/Caches'].map((path) => `${process.env.HOME}/${path}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const troubles = []
let browser

try {
  cpSync(join(root, 'tools/try/harbor'), project, { recursive: true })
  const server = start(join(bin, 'server'), ['--local', String(port)], { env: { ...env, ORIGIN: home, DATA: join(at, 'data'), PAGE: join(root, 'web/dist'), WORKER_KEY: 'w'.repeat(40), SECRET: 's'.repeat(40) } })
  await until('the server begins', async () => running.has(server) && (await fetch(`${home}/health`).catch(() => undefined))?.ok)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
  })
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, colorScheme: 'light' })
  const page = await context.newPage()
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.setDefaultTimeout(8_000)
  const shoot = async (name) => {
    if (!process.env.SHOTS) return
    for (const [size, width, height] of [['desk', 1280, 900], ['phone', 390, 844]]) {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: size === 'phone' ? 'dark' : 'light' })
      await page.waitForTimeout(400)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits a ${size}`)
      await page.screenshot({ path: `${process.env.SHOTS}/from-code-${name}-${size}.png`, fullPage: size === 'phone' })
    }
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.emulateMedia({ colorScheme: 'light' })
  }
  const heading = (name) => page.getByRole('heading', { name, level: 1 })
  const box = (name) => page.getByRole('checkbox', { name })

  await step('a project is listed without a server', async () => {
    const said = await command('--list')
    assert.match(said, /Button, .*button\.tsx/)
    assert.match(said, /Not read \(1\)\n {2}Tide/i)
  })

  await step('the page waits for the command, and opens what it sent', async () => {
    await page.goto(home)
    await page.getByRole('link', { name: 'Design systems' }).first().click()
    await page.getByRole('button', { name: 'New design system' }).first().click()
    await page.getByRole('button', { name: 'From code' }).click()
    await shoot('way')
    await page.getByRole('link', { name: 'Start from your code' }).click()
    await heading('Start from your code').waitFor()
    await page.getByText('Waiting for your project').waitFor()
    await shoot('begin')
    const said = await command()
    assert.match(said, /Choose what to bring in: http/)
    await heading('Choose what to bring in').waitFor()
  })

  await step('people choose what to bring in', async () => {
    await page.locator('.look iframe').first().waitFor()
    await shoot('choose')
    await box(/^Switch/).uncheck()
    await box('Corner radius').uncheck()
    await page.getByText(/^\d+ components and \d+ values selected/).waitFor()
    await page.getByRole('button', { name: 'Create design system' }).click()
    await heading('Harbor is ready').waitFor()
    await page.getByRole('button', { name: 'Show' }).click()
    await shoot('ready')
    assert.match(await command(), /Nothing changed since the last time/)
  })

  await step('later only the changes in the code are asked', async () => {
    edit('src/index.css', '--primary: #1d52e9', '--primary: #1746c7')
    edit('src/index.css', '--danger: #c02b2b;', '--danger: #c02b2b;\n  --warning: #8a5a00;')
    edit('src/components/ui/button.tsx', 'gap-2 rounded-md', 'gap-2 rounded-full')
    rmSync(join(project, 'src/components/ui/input.tsx'))
    const said = await command()
    const address = said.match(/Choose what to take over: (http\S+)/)?.[1]
    assert.ok(address, said)
    await page.goto(address)
    await heading(/changes in your code/).waitFor()
    await page.locator('.look iframe').first().waitFor()
    await shoot('changes')
    assert.equal(await box(/^Input/).isChecked(), false, 'nothing is deleted without a person')
    await box(/^primary/i).uncheck()
    await page.getByRole('button', { name: 'Update design system' }).click()
    await heading('Harbor is ready').waitFor()
    await page.getByRole('link', { name: 'Open design system' }).click()
    await page.waitForURL(/\/d\//)
    const file = new URL(page.url()).pathname.split('/')[2]
    const { doc } = await page.evaluate(async (file) => (await fetch(`/api/files/${file}`)).json(), file)
    const design = JSON.parse(doc)
    assert.equal(design.tokens.find((t) => t.name === 'primary').value, '#1d52e9')
    assert.ok(design.nodes.some((n) => n.name?.startsWith('Input')))
    await page.waitForTimeout(1500)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/from-code-design.png` })
  })

  await step('who leaves gets nothing', async () => {
    const address = (await command()).match(/Choose what to take over: (http\S+)/)?.[1]
    await page.goto(address)
    await page.getByRole('button', { name: 'Not now' }).click()
    await page.waitForURL(/\/systems$/)
    await page.goto(address)
    await heading('Nothing was changed').waitFor()
    assert.match(await command('--yes'), /Harbor is ready/)
  })

  assert.deepEqual(troubles, [])
} catch (error) {
  console.error(troubles, [...running].map((child) => child.said.split('\n').filter((line) => !/ -> [23]\d\d /.test(line)).slice(-20).join('\n')))
  if (process.env.SHOTS) await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: `${process.env.SHOTS}/from-code-failed.png` })
  throw error
} finally {
  await browser?.close()
  for (const child of running) child.kill()
  rmSync(at, { recursive: true, force: true })
}
