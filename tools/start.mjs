// Takes the pictures of the editor for the start page, light and dark, and puts them in web/public/start/.
// They show the demo as it is: sh tools/demo.sh, then node tools/start.mjs. Run it again when the editor looks different.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { createServer } from 'node:http'

const { chromium } = createRequire(new URL('./try/', import.meta.url))('playwright-core')
const root = new URL('..', import.meta.url).pathname
const out = join(root, 'web/public/start')
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.webp': 'image/webp' }
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace('/blooddesign', '')
  const file = join(root, 'web/demo', extname(path) ? path : 'index.html')
  try {
    res.setHeader('content-type', kinds[extname(file)] ?? 'application/octet-stream').end(readFileSync(file))
  } catch {
    res.writeHead(404).end()
  }
}).listen(0)
const home = `http://localhost:${server.address().port}/blooddesign`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
// The policy of the page allows no pictures from data, so an empty one turns them into WebP.
const blank = await browser.newPage()
const sizes = {
  editor: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 },
  phone: { viewport: { width: 390, height: 523 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
for (const [name, size] of Object.entries(sizes)) {
  for (const look of ['light', 'dark']) {
    const page = await (await browser.newContext({ ...size, colorScheme: look })).newPage()
    await page.goto(`${home}/try`)
    const first = page.locator('.world >> text=Where to next?').first()
    await first.waitFor()
    await page.waitForLoadState('networkidle')
    if (name === 'editor') {
      await first.click()
      await page.waitForTimeout(400)
      // The list scrolled to its end. The window grows by what is cut of the row at the top.
      const cut = await page.locator('.lines-box').evaluate((list) => list.scrollTop % list.querySelector('.line').offsetHeight)
      await page.setViewportSize({ width: 1440, height: 900 + Math.round(cut) })
    }
    await page.waitForTimeout(600)
    const png = (await page.screenshot()).toString('base64')
    const webp = await blank.evaluate(async (png) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
      const canvas = new OffscreenCanvas(image.width, image.height)
      canvas.getContext('2d').drawImage(image, 0, 0)
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.86 })).arrayBuffer())
      return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    }, png)
    const data = Buffer.from(webp, 'base64')
    writeFileSync(join(out, `${name}-${look}.webp`), data)
    console.log(`${name}-${look}.webp: ${Math.round(data.length / 1024)} KB`)
  }
}
await browser.close()
server.close()
