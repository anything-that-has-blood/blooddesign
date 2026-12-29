// Merges two branches with a design in a real repository: node tools/try/merge.mjs (takes bin/blooddesign)
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const program = resolve(process.env.PROGRAM ?? join(import.meta.dirname, '../../bin/blooddesign'))
const at = realpathSync(mkdtempSync(join(tmpdir(), 'blooddesign-merge-')))
// The Git settings of this computer stay out of it, and it learns nothing.
const env = { ...process.env, HOME: at, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CEILING_DIRECTORIES: at }
for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[name]
const git = (...args) => execFileSync('git', args, { cwd: at, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const write = (path, value) => {
  mkdirSync(dirname(join(at, path)), { recursive: true })
  writeFileSync(join(at, path), typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`)
}
const read = (path) => JSON.parse(readFileSync(join(at, path), 'utf8'))
const change = (path, turn) => write(path, turn(read(path)) ?? assert.fail('nothing came back'))
const commit = (words) => {
  git('add', '-A')
  git('commit', '-qm', words)
}

const text = (id, words, color) => ({ id, kind: 'text', text: words, style: { color, 'font-size': '17px' } })
const pay = 'design/screens/pay.json'

try {
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Try')
  git('config', 'user.email', 'try@example.com')
  git('config', 'commit.gpgsign', 'false')
  git('config', 'merge.blooddesign.driver', `'${program}' merge-file %O %A %B %P`)
  write('.gitattributes', 'design/**/*.json merge=blooddesign\n')
  write('design/design.json', { format: 'blooddesign-folder', version: 1, name: 'Ferry', pages: [{ id: 'page1', name: 'Page 1', layers: ['screens/pay.json'] }] })
  write('design/values.json', { values: [{ name: 'accent', value: '#1a56db', dark: '#8ab4ff' }] })
  write(pay, { id: 'a', name: 'Pay', layers: [text('b', 'Total', 'red'), text('c', '24.00', 'red')] })
  commit('A design')

  git('switch', '-qc', 'other')
  change(pay, (screen) => ({ ...screen, layers: [...screen.layers.map((l) => (l.id === 'c' ? { ...l, text: '30.00' } : l)), text('o', 'Other', 'red')] }))
  change('design/values.json', ({ values }) => ({ values: [{ ...values[0], dark: 'white' }] }))
  write('design/screens/ticket.json', { id: 't', name: 'Ticket' })
  change('design/design.json', (d) => ({ ...d, pages: [{ ...d.pages[0], layers: [...d.pages[0].layers, 'screens/ticket.json'] }] }))
  commit('The other branch')

  git('switch', '-q', 'main')
  change(pay, (screen) => ({ ...screen, layers: [...screen.layers.map((l) => ({ ...l, style: { ...l.style, color: 'blue' } })), text('m', 'Main', 'red')] }))
  change('design/values.json', ({ values }) => ({ values: [{ ...values[0], value: 'black' }] }))
  write('design/screens/map.json', { id: 'p', name: 'Map' })
  change('design/design.json', (d) => ({ ...d, name: 'Ferry app', pages: [{ ...d.pages[0], layers: [...d.pages[0].layers, 'screens/map.json'] }] }))
  commit('Main')

  git('merge', '-q', '--no-edit', 'other')
  const screen = read(pay)
  assert.deepEqual(screen.layers.map((l) => l.id), ['b', 'c', 'm', 'o'])
  assert.equal(screen.layers[1].text, '30.00')
  assert.equal(screen.layers[1].style.color, 'blue')
  assert.deepEqual(read('design/values.json').values[0], { name: 'accent', value: 'black', dark: 'white' })
  assert.deepEqual(read('design/design.json').pages[0].layers, ['screens/pay.json', 'screens/map.json', 'screens/ticket.json'])
  assert.equal(git('status', '--porcelain'), '')
  console.log('changes in the same files come together: ok')

  git('switch', '-qc', 'later')
  change(pay, (s) => ({ ...s, layers: s.layers.map((l) => (l.id === 'b' ? { ...l, text: 'Sum' } : l)) }))
  commit('Later')
  git('switch', '-q', 'main')
  change(pay, (s) => ({ ...s, name: 'Till', layers: s.layers.map((l) => (l.id === 'b' ? { ...l, text: 'To pay' } : l)) }))
  commit('Main again')
  const merge = spawnSync('git', ['merge', '--no-edit', 'later'], { cwd: at, env, encoding: 'utf8' })
  assert.notEqual(merge.status, 0)
  assert.match(merge.stderr + merge.stdout, /Layer "To pay", text: we have "To pay", and they have "Sum"/)
  assert.match(git('status', '--porcelain'), /^UU design\/screens\/pay\.json$/m)
  assert.equal(read(pay).layers[0].text, 'To pay')
  assert.equal(read('design/.blooddesign/conflicts/screens/pay.json').layers[0].text, 'Sum')
  assert.doesNotMatch(git('status', '--porcelain'), /\.blooddesign/)
  git('add', pay)
  git('commit', '-q', '--no-edit')
  assert.ok(existsSync(join(at, pay)))
  console.log('a conflict stops the merge, and the file stays readable: ok')
} finally {
  rmSync(at, { recursive: true, force: true })
}
