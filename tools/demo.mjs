// Finishes the demo that demo.sh builds. GitHub Pages sends no headers of ours, so the policies go into the pages.
import { readFileSync, writeFileSync } from 'node:fs'

const main = readFileSync('server/main.blood', 'utf8')
const policy = (name) => {
  const all = main.match(new RegExp(`^const ${name}: str = "(.*)"$`, 'm'))?.[1]
  if (!all) throw new Error(`${name} is not in server/main.blood`)
  // These two work only as headers. live.ts, webread.ts and the two pages see to the closed frame.
  return all.split('; ').filter((rule) => !/^(sandbox|frame-ancestors) /.test(rule)).join('; ')
}
const guard = (html, name) => {
  const mark = '<meta charset="utf-8" />'
  if (!html.includes(mark)) throw new Error(`There is no place for ${name}`)
  return html.replace(mark, `${mark}\n<meta http-equiv="content-security-policy" content="${policy(name)}" />`)
}
const write = (name, text) => writeFileSync(`web/demo/${name}`, text)

for (const name of ['live.html', 'read.html']) write(name, guard(readFileSync(`web/demo/${name}`, 'utf8'), 'LIVE_POLICY'))
const home = 'https://anything-that-has-blood.github.io/blooddesign/'
const card = `<meta property="og:title" content="blooddesign" />
    <meta property="og:description" content="A design tool where you and any AI model work on the same canvas." />
    <meta property="og:url" content="${home}" />
    <meta property="og:image" content="${home}cover.jpg" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>`
const page = guard(readFileSync('web/demo/index.html', 'utf8'), 'POLICY').replace('</head>', card)
// Pages answers /try with try.html, and every address that it does not know with 404.html.
for (const name of ['index.html', 'try.html', '404.html']) write(name, page)
