// Makes the icons that are no SVG from web/public/icon.svg: node tools/icons.mjs. CHROME_BIN names the browser.
// Safari on an iPhone shows only a PNG, and some programs ask only for favicon.ico.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const { chromium } = createRequire(new URL('./try/', import.meta.url))('playwright-core')
const folder = new URL('../web/public/', import.meta.url).pathname
const svg = readFileSync(`${folder}icon.svg`, 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
const page = await browser.newPage()

/** The logo has 14 pixels a side. Each one becomes `cell` whole pixels, and the rest is an even space around it. */
const draw = async (side, cell, ground) => {
  const space = (side - 14 * cell) / 2
  await page.setViewportSize({ width: side, height: side })
  await page.setContent(`<style>body { margin: 0; background: ${ground} } svg { position: absolute; inset: ${space}px; width: ${14 * cell}px }</style>${svg}`)
  return page.screenshot({ omitBackground: true })
}

// iOS cuts the corners, and shows what is transparent as black.
writeFileSync(`${folder}apple-touch-icon.png`, await draw(180, 9, '#f4f3f1'))

const sizes = [[16, 1], [32, 2]]
const pictures = []
for (const [side, cell] of sizes) pictures.push(await draw(side, cell, 'transparent'))
const head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(sizes.length, 4)
let at = head.length
sizes.forEach(([side], i) => {
  const entry = 6 + 16 * i
  head.writeUInt8(side, entry)
  head.writeUInt8(side, entry + 1)
  head.writeUInt16LE(1, entry + 4)
  head.writeUInt16LE(32, entry + 6)
  head.writeUInt32LE(pictures[i].length, entry + 8)
  head.writeUInt32LE(at, entry + 12)
  at += pictures[i].length
})
writeFileSync(`${folder}favicon.ico`, Buffer.concat([head, ...pictures]))
await browser.close()
