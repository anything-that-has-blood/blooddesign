// Plays a design whose frames give way to each other with motion, in a real browser: the server has to run. CHROME_BIN names the browser, or BROWSER=firefox and BROWSER=webkit take those of Playwright.
import assert from 'node:assert/strict'
import { globSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright-core'

const home = process.env.SERVER ?? 'http://localhost:8080'
const kept = ['.cache', 'Library/Caches'].map((at) => `${process.env.HOME}/${at}/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell`)
const other = { firefox, webkit }[process.env.BROWSER]
const browser = other ? await other.launch() : await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? ['/usr/bin/google-chrome', ...kept.flatMap((path) => globSync(path))].findLast((path) => globSync(path).length > 0),
})
const troubles = []
const until = async (ask, is, what) => {
  let got
  for (let i = 0; i < 100; i++) {
    got = await ask()
    if (is(got)) return got
    await new Promise((done) => setTimeout(done, 30))
  }
  assert.fail(`${what}: ${JSON.stringify(got)}`)
}
const step = async (name, run) => {
  await run()
  console.log(`${name}: ok`)
}

const row = (name, colour, time, more = '') =>
  `<div data-name="Card ${name}" ${more} style="display:flex;align-items:center;gap:16px;padding:16px;border-radius:20px;background:#fff"><div data-name="Picture ${name}" style="width:72px;height:72px;border-radius:14px;background:linear-gradient(150deg,#12263a,${colour})"></div><p data-name="Name ${name}" style="font-size:20px;font-weight:700">${name}</p><p data-name="Time ${name}" style="font-size:20px;margin-left:auto">${time}</p></div>`
const phone = 'width:390px;height:844px;background:#e8eff3;color:#12263a;font-family:Schibsted Grotesk;padding:32px 20px;display:flex;flex-direction:column;gap:14px'
const DESIGN = `<div id="list" data-name="List" style="${phone}"><h1 data-name="Title" style="font-size:34px;font-weight:700;padding-bottom:10px">Tonight</h1>${row('Harbour', '#2f6f8f', '19:40', 'data-link="#one" data-motion="move 600"')}${row('Lighthouse', '#ffcf3f', '20:55', 'data-link="#buy" data-motion="from-bottom 500"')}${row('Saltmarsh', '#b81937', '22:10', 'data-link="#wide" data-motion="from-right 500"')}<p data-link="#help" style="font-size:17px;margin-top:auto">Help</p><p data-link="#later" data-motion="move 600" style="font-size:17px">Later</p></div>
<div id="one" data-name="Crossing" style="${phone}"><div data-name="Picture Harbour" style="width:350px;height:360px;border-radius:28px;background:linear-gradient(150deg,#12263a,#2f6f8f)"></div><p data-name="Price" style="position:absolute;left:36px;top:48px;padding:8px 14px;border-radius:12px;background:#fff">From 12 €</p><p data-name="Name Harbour" style="font-size:44px;font-weight:700">Harbour</p><p data-name="Time Harbour" style="font-size:20px">19:40</p><p style="font-size:17px;color:#5b6b78">A quiet crossing with a warm kitchen, 35 minutes.</p><button data-name="Back" data-link="back" style="margin-top:auto;padding:18px;border-radius:16px;background:#ffcf3f;font-size:18px;font-weight:700">Back to the list</button></div>
<div id="buy" data-name="Ticket" style="${phone}"><h1 style="font-size:34px;font-weight:700">Your ticket</h1><button data-link="back" style="padding:18px;border-radius:16px;background:#ffcf3f;font-size:18px;font-weight:700">Close</button></div>
<div id="wide" data-name="Map" style="width:900px;height:500px;background:#12263a;color:#fff;padding:40px;font-family:Lora"><p data-link="back" style="font-size:30px">All piers</p></div>
<div id="help" data-name="Help" style="${phone}"><p data-link="back" style="font-size:30px">How can we help?</p></div>
<div id="later" data-name="Later" style="${phone}"><h1 data-name="Title" style="font-size:22px;font-weight:700">Tonight</h1><p data-link="back" style="font-size:17px">Nothing more</p></div>
<div id="long" data-name="Long" style="width:1000px;height:3000px;background:#fff;position:relative"><p data-link="#news" data-motion="from-right 400" style="position:absolute;left:40px;top:1700px;font-size:30px">Read on</p></div>
<div id="news" data-name="News" style="width:1000px;height:3000px;background:#e8eff3;padding:40px"><p data-link="back" style="font-size:30px">Back to the top story</p></div>`

const start = async (options = {}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, ...options })
  const page = await context.newPage()
  page.on('pageerror', (error) => troubles.push(error.stack ?? error.message))
  page.setDefaultTimeout(8000)
  await page.goto(`${home}/try?sample=ferry`)
  await page.locator('.world >> text=Hold my seats').waitFor()
  await page.locator('.stage').focus()
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+a`)
  await page.keyboard.press('Delete')
  await page.evaluate((html) => {
    const data = new DataTransfer()
    data.setData('text/plain', html)
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, DESIGN)
  await page.locator('.world >> text=Your ticket').waitFor()
  return page
}
const page = await start()
const shoot = async (name, of = page) => process.env.SHOTS && of.screenshot({ path: `${process.env.SHOTS}/motion-${name}.png` })
const inside = (run, arg, of = page) => of.frameLocator('.play iframe').locator('body').evaluate(run, arg)
const play = async (of = page) => {
  await of.keyboard.press('Escape')
  await of.locator('.line', { hasText: 'List' }).first().click()
  await of.getByRole('button', { name: /^Play/ }).first().click()
  await of.frameLocator('.play iframe').getByText('Tonight').waitFor()
}
const press = (text, of = page) => of.frameLocator('.play iframe').getByText(text, { exact: true }).click()
/** Stops the motion that runs at a part of its way, and says what is in it. */
const hold = (part) =>
  until(
    () =>
      inside((_, part) => {
        const all = document.getAnimations().filter((a) => a.effect?.pseudoElement?.startsWith('::view-transition'))
        const whole = Math.max(...all.map((a) => a.effect.getComputedTiming().endTime))
        for (const a of all) {
          a.pause()
          a.currentTime = whole * part
        }
        return all.map((a) => a.effect.pseudoElement)
      }, part),
    (all) => all.length > 0,
    'a motion',
  )
const release = () => inside(() => document.getAnimations().forEach((a) => a.finish()))
const calm = (words, of = page) =>
  until(
    () => inside((body) => ({ words: body.textContent, moving: document.getAnimations().length, left: body.querySelectorAll('[style*="view-transition-name: l"]').length, rules: document.querySelectorAll('style[data-motion]').length }), undefined, of),
    (now) => now.words.includes(words) && now.moving === 0 && now.left === 0 && now.rules === 0,
    `${words} at rest`,
  )
const sizeOf = () => page.evaluate(() => { const f = document.querySelector('.play iframe'); return [f.offsetWidth, f.offsetHeight, f.classList.contains('moving')] })

try {
  await step('layers of the same name move', async () => {
    await play()
    await press('Harbour')
    const all = await hold(0.4)
    for (const name of ['picture-harbour']) assert.ok(all.includes(`::view-transition-group(l-${name})`), `${name} in ${all}`)
    assert.ok(!all.some((one) => one.includes('saltmarsh')))
    const at = await inside(() => {
      const { width, height } = getComputedStyle(document.documentElement, '::view-transition-group(l-picture-harbour)')
      return [parseFloat(width), parseFloat(height)]
    })
    assert.ok(at[0] > 80 && at[0] < 349 && at[1] > 80 && at[1] < 359, `on its way: ${at}`)
    await shoot('move')
    await release()
    await calm('A quiet crossing')
  })

  await step('back is the same the other way round', async () => {
    await press('Back to the list')
    assert.ok((await hold(0.5)).includes('::view-transition-group(l-picture-harbour)'))
    await release()
    await calm('Tonight')
  })

  await step('words travel when nothing is in their way, and are there once', async () => {
    const both = () => inside(() => {
      const of = (side) => { const look = getComputedStyle(document.documentElement, `::view-transition-${side}(l-title)`); return Number(look.opacity) }
      return of('old') + of('new')
    })
    await press('Harbour')
    // The name would cross the picture, so it goes and comes.
    assert.ok(!(await hold(0.5)).includes('::view-transition-new(l-name-harbour)'))
    await release()
    await calm('A quiet crossing')
    await press('Back to the list')
    await release()
    await calm('Lighthouse')
    await press('Later')
    for (const part of [0, 0.2, 0.4, 0.9]) {
      assert.ok((await hold(part)).includes('::view-transition-new(l-title)'))
      assert.ok(Math.abs((await both()) - 1) < 0.02, `once at ${part}: ${await both()}`)
    }
    await hold(0.2)
    await shoot('words')
    await release()
    await calm('Nothing more')
    await press('Nothing more')
    await release()
    await calm('Lighthouse')
  })

  await step('the card that was pressed opens into the next frame, and the page before stays below', async () => {
    const look = () => inside(() => {
      const of = (part) => getComputedStyle(document.documentElement, `::view-transition-${part}`)
      const { width, height } = of('group(the-door)')
      return { w: parseFloat(width), h: parseFloat(height), below: [of('old(root)'), of('new(root)')].filter((l) => l.display !== 'none').map((l) => Number(l.opacity)) }
    })
    const check = async (to, back) => {
      let last
      for (const part of [0, 0.1, 0.25, 0.5, 0.99]) {
        const all = await hold(part)
        assert.ok(all.includes('::view-transition-group(the-door)'), `${all}`)
        // Words belong to the card or to the page, and what lies on a picture stays above it.
        assert.ok(!all.some((one) => /l-(name|time)-/.test(one)), `only pictures travel: ${all}`)
        assert.ok(all.includes(`::view-transition-group(${back ? 'o' : 'u'}-0)`), `the price on the picture: ${all}`)
        const now = await look()
        assert.equal(now.below.length, 1)
        assert.ok(now.below[0] > 0.8, `the page below is there at ${part}: ${now.below}`)
        if (last) assert.ok(back ? now.h < last.h : now.h > last.h, `${last.h} to ${now.h}`)
        last = now
        if (part === 0.1) await shoot(back ? 'door-back' : 'door')
      }
      await release()
      await calm(to)
    }
    await press('Harbour')
    await check('A quiet crossing', false)
    await press('Back to the list')
    await check('Lighthouse', true)
  })

  await step('back on the way turns the motion round', async () => {
    await press('Harbour')
    await inside(() => {
      window.top.seen = []
      const look = () => {
        const on = document.getAnimations().find((a) => a.effect?.pseudoElement === '::view-transition-group(l-picture-harbour)')
        if (on) window.top.seen.push([Number.parseFloat(getComputedStyle(document.documentElement, '::view-transition-group(l-picture-harbour)').width), on.playbackRate])
        else window.top.seen.push([document.body.textContent.includes('Lighthouse') ? 0 : -1, 0])
        if (window.top.seen.length < 90) requestAnimationFrame(look)
      }
      look()
    })
    await page.waitForTimeout(100)
    await inside(() => [...document.querySelectorAll('[data-link=back]')][0].click())
    await calm('Lighthouse')
    const seen = await until(() => page.evaluate(() => window.seen), (all) => all.length >= 90, 'what was seen')
    const at = seen.findIndex(([, rate]) => rate === -1)
    assert.ok(at > 0, 'it turned round')
    assert.ok(Math.abs(seen[at][0] - seen[at - 1][0]) < 80, `no jump: ${seen.slice(at - 2, at + 2)}`)
    const last = seen.findLast(([, rate]) => rate === -1)
    assert.ok(last[0] < 130, `it goes all the way home: ${last}`)
    // The page of the way out must not show for a moment.
    assert.ok(seen.slice(at).every(([w, rate]) => rate !== 0 || w === 0), 'the list is there at once')
  })

  await step('a frame comes from below, and goes there again', async () => {
    const shifted = (side) => inside((_, side) => new DOMMatrix(getComputedStyle(document.documentElement, `::view-transition-${side}(root)`).transform).f, side)
    await press('Lighthouse')
    await hold(0.3)
    assert.ok((await shifted('new')) > 20)
    await shoot('below')
    await release()
    await calm('Your ticket')
    await press('Close')
    await hold(0.3)
    assert.ok((await shifted('old')) > 20)
    await release()
    await calm('Tonight')
  })

  await step('a frame of another size', async () => {
    await press('Saltmarsh')
    await hold(0.5)
    assert.equal((await sizeOf())[2], true)
    await shoot('wide')
    await release()
    await calm('All piers')
    await until(sizeOf, ([w, h, moving]) => w === 900 && h === 500 && !moving, 'the size of the new frame')
    await press('All piers')
    await until(sizeOf, ([w, h, moving]) => w === 390 && h === 844 && !moving, 'the size of the list')
    await calm('Tonight')
  })

  await step('the way back leads to the place where somebody was', async () => {
    await page.keyboard.press('Escape')
    await page.locator('.line', { hasText: 'Long' }).first().click()
    await page.getByRole('button', { name: /^Play/ }).first().click()
    await page.frameLocator('.play iframe').getByText('Read on').waitFor()
    const scrolled = () => inside(() => Math.round(window.scrollY))
    await inside(() => window.scrollTo(0, 1400))
    await press('Read on')
    await calm('Back to the top story')
    assert.equal(await scrolled(), 0)
    await press('Back to the top story')
    await calm('Read on')
    assert.equal(await scrolled(), 1400)
    await play()
  })

  await step('no motion, no waiting', async () => {
    await press('Help')
    await calm('How can we help?')
    await press('How can we help?')
    await calm('Tonight')
  })

  await step('somebody who does not wait', async () => {
    await press('Harbour')
    await page.waitForTimeout(120)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(900)
    const { words } = await calm('')
    assert.ok(words.includes('Your ticket') || words.includes('A quiet crossing'), words)
    assert.equal((await sizeOf())[2], false)
    await page.keyboard.press('Escape')
    await page.locator('.play').waitFor({ state: 'detached' })
  })

  await step('the panel sets how a frame comes', async () => {
    await page.keyboard.press('Escape')
    await page.locator('.line', { hasText: 'List' }).first().locator('button').first().click()
    await page.locator('.line', { hasText: 'Card Harbour' }).first().click()
    const right = page.locator('.right')
    const kind = right.getByLabel('How the next frame comes')
    await kind.scrollIntoViewIfNeeded()
    assert.equal(await kind.inputValue(), 'move')
    await shoot('panel')
    await kind.selectOption('fade')
    // The panel shows a change with the next picture.
    await until(() => right.getByText('Layers with the same name').count(), (n) => n === 0, 'the hint goes')
    await right.getByLabel('How long it takes').selectOption('200')
    await play()
    await press('Harbour')
    assert.ok((await hold(0.5)).every((one) => /\((root|the-frame)\)/.test(one)))
    await release()
    await calm('A quiet crossing')
  })

  await step('who asked for less motion gets a short fade, and nothing travels', async () => {
    const quiet = await start({ reducedMotion: 'reduce' })
    await play(quiet)
    await press('Harbour', quiet)
    const names = await until(() => inside(() => document.getAnimations().map((a) => a.effect?.pseudoElement).filter((one) => one?.startsWith('::view-transition')), undefined, quiet), (all) => all.length > 0, 'a fade')
    assert.ok(!names.some((one) => one.includes('l-')), `only the frame: ${names}`)
    await calm('A quiet crossing', quiet)
    await quiet.context().close()
  })

  await step('on a phone nothing in the bar lies on something else', async () => {
    const phone = await start({ viewport: { width: 390, height: 700 } })
    await phone.getByRole('button', { name: /^Play/ }).first().click()
    await phone.locator('.play iframe').waitFor()
    await shoot('phone', phone)
    for (const width of [390, 320]) {
      await phone.setViewportSize({ width, height: 700 })
      const boxes = await phone.locator('.play-bar > *').evaluateAll((all) => all.map((el) => { const { left, right } = el.getBoundingClientRect(); return [el.className, left, right] }))
      boxes.forEach(([name, left, right], i) => {
        assert.ok(left >= 0 && right <= width, `${name} in ${width}: ${left} to ${right}`)
        if (i > 0) assert.ok(left >= boxes[i - 1][2] - 0.5, `${boxes[i - 1][0]} and ${name} at ${width}`)
      })
      const picks = boxes.find(([name]) => name === 'play-size')
      assert.ok(picks[2] - picks[1] >= 80, `room for the size: ${picks}`)
    }
    await shoot('phone-small', phone)
    await phone.context().close()
  })
  assert.deepEqual(troubles, [])
} catch (error) {
  await shoot('trouble')
  console.error(troubles)
  throw error
} finally {
  await browser.close()
}
