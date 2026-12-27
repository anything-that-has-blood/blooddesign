// Gives words of a text a look of their own, as people do, in a real browser: the server has to run. CHROME_BIN names the browser.
import assert from 'node:assert/strict'
import { globSync } from 'node:fs'
import { chromium } from 'playwright-core'

const home = process.env.SERVER ?? 'http://localhost:8080'
const kept = ['.cache', 'Library/Caches'].map((at) => `${process.env.HOME}/${at}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
})
const troubles = []
const watch = (page) => {
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.setDefaultTimeout(8000)
  return page
}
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
const shoot = async (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/words-${name}.png` })

/** The words of the text that somebody writes in, or of the first that has `some` in it. */
const inside = (page, some = '') =>
  page.evaluate(
    (some) =>
      (document.querySelector('.typing') ?? [...document.querySelectorAll('.world [data-id]')].findLast((el) => el.textContent.includes(some) && !el.querySelector('[data-id]')))?.innerHTML,
    some,
  )
const is = (page, html, some) => until(() => inside(page, some), (now) => now === html, `not ${html}`)
/** Selects words with the mouse, as people do. */
const select = async (page, words) => {
  const at = await page.evaluate(async (words) => {
    // A look that is new can still wait for its typeface, and the words move when it comes.
    document.body.getBoundingClientRect()
    await document.fonts.ready
    const el = document.querySelector('.typing')
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const spots = []
    while (walk.nextNode()) for (let i = 0; i < walk.currentNode.data.length; i++) spots.push([walk.currentNode, i])
    const from = el.textContent.indexOf(words)
    const box = (spot, after) => {
      const range = document.createRange()
      range.setStart(spot[0], spot[1])
      range.setEnd(spot[0], spot[1] + 1)
      const at = range.getBoundingClientRect()
      return [after ? at.right - 0.5 : at.left + 0.5, at.top + at.height / 2]
    }
    return [box(spots[from], false), box(spots[from + words.length - 1], true)]
  }, words)
  // From inside a selection one would drag its words.
  await page.mouse.click(...at[0])
  await page.mouse.down()
  await page.mouse.move(...at[1], { steps: 4 })
  await page.mouse.up()
  await until(() => page.evaluate(() => getSelection().toString()), (now) => now === words, `the selection of ${words}`)
  await page.locator('.word-bar').waitFor()
}
const open = async (page, words) => {
  await page.locator('.world [data-id]', { hasText: words }).last().dblclick()
  if ((await page.locator('.typing').count()) === 0) await page.keyboard.press('Enter')
  await page.locator('.typing').waitFor()
}
const press = (page, name) => page.locator('.word-bar').getByLabel(name, { exact: true }).click()
/** The key End does something else on a Mac. */
const toEnd = (page) =>
  page.evaluate(() => {
    getSelection().selectAllChildren(document.querySelector('.typing'))
    getSelection().collapseToEnd()
  })
const selected = (page) => page.evaluate(() => getSelection().toString())
const styleOf = (page, some, name) =>
  page.evaluate(([some, name]) => [...document.querySelectorAll('.world [data-id]')].findLast((el) => el.textContent.includes(some)).style.getPropertyValue(name), [some, name])

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = watch(await context.newPage())
  await page.goto(`${home}/signup`)
  await page.fill('[name=email]', `words-${Date.now()}@yard.test`)
  await page.fill('[name=name]', 'Ada')
  await page.fill('[name=password]', 'long enough password')
  await page.click('button[type=submit]')
  await page.waitForURL('**/w/**')
  await page.goto(home)
  await page.click('text=New design')
  await page.fill('dialog [name=name]', 'Words')
  await page.click('dialog button[type=submit]')
  await page.locator('.stage').waitFor()
  await page.click('.left .tabs >> text=Layers')
  await page.evaluate(() => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', '<div data-name="Card" style="width:520px;padding:40px;background:#fff;color:#222;display:flex;flex-direction:column;gap:20px"><p style="font-size:24px">one two three four</p><h2 style="font-size:30px;font-weight:700">Loud words here</h2></div>')
    document.querySelector('.stage').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }))
  })
  await page.locator('.world >> text=one two three four').waitFor()
  const other = watch(await context.newPage())
  await other.goto(page.url())
  await other.locator('.world >> text=one two').waitFor()

  await step('keys', async () => {
    await open(page, 'one two')
    await select(page, 'two')
    await page.keyboard.press('Control+b')
    await is(page, 'one <b>two</b> three four')
    assert.equal(await selected(page), 'two')
    await page.keyboard.press('Control+i')
    await page.keyboard.press('Control+u')
    await is(page, 'one <b><i><u>two</u></i></b> three four')
    await select(page, 'two three')
    await page.keyboard.press('Control+b')
    await is(page, 'one <b><i><u>two</u></i> three</b> four')
    await page.keyboard.press('Control+b')
    await is(page, 'one <i><u>two</u></i> three four')
    await shoot(page, 'light')
  })

  await step('steps back while one writes', async () => {
    await page.keyboard.press('Control+z')
    await is(page, 'one <b><i><u>two</u></i> three</b> four')
    await page.keyboard.press('Control+z')
    await is(page, 'one <b><i><u>two</u></i></b> three four')
    await page.keyboard.press('Control+Shift+z')
    await page.keyboard.press('Control+Shift+z')
    await is(page, 'one <i><u>two</u></i> three four')
    await toEnd(page)
    await page.keyboard.type(' five')
    await is(page, 'one <i><u>two</u></i> three four five')
    await page.keyboard.press('Control+z')
    await is(page, 'one <i><u>two</u></i> three four')
  })

  await step('the bar, a colour and taking all away', async () => {
    await select(page, 'three')
    await press(page, 'Bold')
    await press(page, 'Strike through')
    await is(page, 'one <i><u>two</u></i> <b><s>three</s></b> four')
    assert.equal(await selected(page), 'three')
    await page.locator('.word-bar .swatch').click()
    await page.waitForTimeout(100)
    const field = await page.locator('.pop .shade-field').boundingBox()
    await page.mouse.move(field.x + 100, field.y + 100)
    await page.mouse.down()
    await page.mouse.move(field.x + 150, field.y + 40, { steps: 5 })
    await page.mouse.move(field.x + field.width, field.y, { steps: 5 })
    await page.mouse.up()
    await until(() => inside(page), (now) => now.includes('three') && /#ff0000|rgb\(255, 0, 0\)/.test(now), 'the colour of the picker')
    assert.equal(await page.locator('.typing').count(), 1)
    const text = page.locator('.pop input')
    await text.fill('#0055ff')
    await shoot(page, 'colour')
    await text.press('Enter')
    await until(() => inside(page), (now) => /<span style="color: ?(#0055ff|rgb\(0, 85, 255\));">/.test(now), 'the colour')
    await page.keyboard.press('Escape')
    await until(() => page.locator('.pop').count(), (n) => n === 0, 'the picker is closed')
    await until(() => selected(page), (now) => now === 'three', 'the selection after the picker')
    await press(page, 'Take the styles away')
    await is(page, 'one <i><u>two</u></i> three four')
  })

  await step('links', async () => {
    await page.keyboard.press('Control+k')
    const field = page.getByLabel('Address of the link')
    await field.fill('javascript:alert(1)')
    await shoot(page, 'link')
    await field.press('Enter')
    await page.locator('.toast', { hasText: 'https://' }).first().waitFor()
    await is(page, 'one <i><u>two</u></i> three four')
    await field.fill('example.com/a?b=1&c=2')
    await field.press('Enter')
    await is(page, 'one <i><u>two</u></i> <a href="https://example.com/a?b=1&amp;c=2"><u>three</u></a> four')
    assert.equal(await selected(page), 'three')
    // The caret in a link is enough.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Control+k')
    assert.equal(await field.inputValue(), 'https://example.com/a?b=1&c=2')
    await press(page, 'Take the link away')
    await is(page, 'one <i><u>two</u></i> three four')
    await page.keyboard.press('Control+k')
    await field.fill('ada@example.com')
    await press(page, 'Set the link')
    await is(page, 'one <i><u>two</u></i> <a href="mailto:ada@example.com"><u>three</u></a> four')
    await page.keyboard.press('Control+k')
    await field.press('Escape')
    assert.equal(await page.locator('.typing').count(), 1)
    assert.equal(await selected(page), 'three')
  })

  await step('the panel changes the selected words, and the rest stays', async () => {
    await select(page, 'four')
    await page.locator('.right').getByLabel('Weight').selectOption('500')
    await is(page, 'one <i><u>two</u></i> <a href="mailto:ada@example.com"><u>three</u></a> <span style="font-weight: 500;">four</span>')
    await until(() => selected(page), (now) => now === 'four', 'the selection after the panel')
    await page.locator('.right').getByRole('button', { name: 'Italic' }).click()
    const colour = page.locator('.right').getByLabel('Colour of the letters', { exact: true })
    await colour.fill('red')
    await colour.press('Enter')
    await until(() => inside(page), (now) => now.includes('color: red') && now.includes('font-weight: 500'), 'the colour of the panel')
    await until(() => selected(page), (now) => now === 'four', 'the selection after the colour')
    await select(page, 'two')
    assert.equal(await page.locator('.right').getByRole('button', { name: 'Italic' }).getAttribute('aria-pressed'), 'true')
    await shoot(page, 'panel')
  })

  await step('one step to undo, and live for others', async () => {
    await page.keyboard.press('Escape')
    await until(() => page.locator('.typing, .word-bar').count(), (n) => n === 0, 'the end of writing')
    const html = await inside(page, 'one two')
    assert.ok(!html.includes('<span><') && html.includes('<a href="mailto:ada@example.com">'), html)
    await until(() => inside(other, 'one two'), (now) => now === html, 'what the other sees')
    await page.keyboard.press('Control+z')
    await is(page, 'one two three four', 'one two')
    await until(() => inside(other, 'one two'), (now) => now === 'one two three four', 'what the other sees after undo')
    await page.keyboard.press('Control+Shift+z')
    await is(page, html, 'one two')
    // Only looking changes nothing.
    await open(page, 'one two')
    await page.keyboard.press('Escape')
    await is(page, html, 'one two')
    await page.keyboard.press('Control+z')
    await is(page, 'one two three four', 'one two')
  })

  await step('what all words share belongs to the text', async () => {
    await open(page, 'one two')
    await until(() => selected(page), (now) => now === 'one two three four', 'all of it')
    await page.keyboard.press('Control+b')
    await page.keyboard.press('Escape')
    await is(page, 'one two three four', 'one two')
    assert.equal(await styleOf(page, 'one two', 'font-weight'), '700')
    await page.keyboard.press('Control+z')
    await until(() => styleOf(page, 'one two', 'font-weight'), (now) => now === '', 'one step')
    await is(page, 'one two three four', 'one two')
  })

  await step('a heading that is bold already', async () => {
    await open(page, 'Loud words')
    await select(page, 'words')
    assert.equal(await page.locator('.word-bar').getByLabel('Bold').getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Control+b')
    await is(page, 'Loud <span style="font-weight: 400;">words</span> here')
    await page.keyboard.press('Control+b')
    await is(page, 'Loud words here')
    // A caret in a word means the word. A double click selects one.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Control+i')
    await is(page, 'Loud <i>words</i> here')
    await page.locator('.typing i').dblclick()
    assert.equal((await selected(page)).trim(), 'words')
    // Several lines, and pressing somewhere else ends it.
    await toEnd(page)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Below')
    await page.mouse.click(400, 800)
    await is(page, 'Loud <i>words</i> here<br>Below', 'Loud')
  })

  await step('a link on the canvas leads nowhere', async () => {
    await open(page, 'one two')
    await select(page, 'one')
    await page.keyboard.press('Control+k')
    await page.getByLabel('Address of the link').fill('https://example.com')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    const url = page.url()
    await page.locator('.world a').first().click()
    await page.waitForTimeout(300)
    assert.equal(page.url(), url)
  })

  await step('a copy of a component keeps its own words', async () => {
    await page.locator('.line .title', { hasText: 'Card' }).first().click()
    await page.locator('.stage').focus()
    await page.keyboard.press('Control+Alt+k')
    await page.click('text=Put a copy on the canvas')
    await until(() => page.locator('.world [data-kind=instance]').count(), (n) => n === 1, 'a copy')
    await page.keyboard.press('Shift+Digit1')
    const line = page.locator('.world [data-kind=instance] >> text=Below').last()
    for (let i = 0; i < 3 && (await page.locator('.typing').count()) === 0; i++) await line.dblclick()
    await select(page, 'Loud')
    await press(page, 'Underline')
    await page.keyboard.press('Escape')
    await until(() => page.locator('.world [data-kind=instance]').innerHTML(), (now) => now.includes('<u>Loud</u> <i>words</i>'), 'the copy')
    assert.equal(await page.locator('.world u', { hasText: 'Loud' }).count(), 1)
  })

  await step('who may only look has none of it', async () => {
    await page.locator('.top >> text=Share').click()
    await page.click('text=Everyone with the link')
    await page.waitForFunction(() => document.querySelector('[aria-label="The link"]')?.value)
    const guest = watch(await (await browser.newContext()).newPage())
    await guest.goto(await page.getByLabel('The link', { exact: true }).inputValue())
    const text = guest.locator('.world >> text=three four').first()
    await text.waitFor()
    for (let i = 0; i < 3; i++) await text.dblclick()
    assert.equal(await guest.locator('.typing, .word-bar').count(), 0)
    await guest.context().close()
    await page.keyboard.press('Escape')
  })

  await step('on a phone, in the dark', async () => {
    const phone = watch(await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' })).newPage())
    await phone.goto(`${home}/try?sample=ferry`)
    const text = phone.locator('.world >> text=Hold my seats').first()
    await text.waitFor()
    await phone.waitForTimeout(500)
    for (let i = 0; i < 4 && (await phone.locator('.typing').count()) === 0; i++) await text.dblclick()
    await phone.locator('.word-bar').waitFor()
    const { x, y, width } = await phone.locator('.word-bar').boundingBox()
    assert.ok(x >= 0 && x + width <= 390 && y > 48, `the bar is at ${x}, ${y}`)
    await phone.locator('.word-bar').getByLabel('Italic').tap()
    await until(() => inside(phone), (now) => now.startsWith('<i>'), 'a tap')
    await shoot(phone, 'phone')
    await phone.context().close()
  })
  assert.deepEqual(troubles, [])
} catch (error) {
  for (const context of browser.contexts()) for (const [i, page] of context.pages().entries()) await shoot(page, `failed-${i}`)
  console.log(troubles)
  throw error
} finally {
  await browser.close()
}
