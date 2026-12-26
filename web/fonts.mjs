// Puts the typefaces of the list into public/fonts/, so that nobody has to ask Google for them.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

export const putFonts = (names) => {
  const to = join(here, 'public/fonts')
  rmSync(to, { recursive: true, force: true })
  mkdirSync(join(to, 'files'), { recursive: true })
  for (const name of names) {
    const slug = name.toLowerCase().replaceAll(' ', '-')
    const from = ['@fontsource-variable', '@fontsource'].map((home) => join(here, 'node_modules', home, slug)).find((path) => existsSync(path))
    if (!from) throw new Error(`There is no package for the typeface ${name}`)
    const sheets = readdirSync(from).filter((file) => /^(wght|wght-italic|[1-9]00|400-italic|700-italic)\.css$/.test(file))
    const css = sheets
      .map((file) => readFileSync(join(from, file), 'utf8'))
      .join('\n')
      .replaceAll(`'${name} Variable'`, `'${name}'`)
      .replace(/, url\([^)]*\.woff\) format\('woff'\)/g, '')
    if (!css.includes(`font-family: '${name}'`)) throw new Error(`The package for ${name} has another name in it`)
    for (const [, file] of css.matchAll(/url\(\.\/files\/([^)]+)\)/g)) copyFileSync(join(from, 'files', file), join(to, 'files', file))
    writeFileSync(join(to, `${name.replaceAll(' ', '-')}.css`), css)
  }
}
