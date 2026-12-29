// Lets components of a design stand for those of Ant Design and for a file, as an agent does, and compiles the React code that comes out
// against the exact version in code/package.json. It starts a server of its own from bin/, with a new data folder:
// (cd tools/try/code && npm ci), then node tools/try/code.mjs (takes bin/server). KEEP names a folder for the code.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const bin = resolve(process.env.BIN ?? join(import.meta.dirname, '../../bin'))
const modules = join(import.meta.dirname, 'code/node_modules')
const port = Number(process.env.PORT ?? 8097)
const home = `http://localhost:${port}`
const at = mkdtempSync(join(tmpdir(), 'blooddesign-code-'))
const app = join(at, 'app')
const write = (path, text) => {
  mkdirSync(dirname(join(app, path)), { recursive: true })
  writeFileSync(join(app, path), text)
}
const step = async (name, go) => {
  await go()
  console.log(`${name}: ok`)
}
const tool = async (name, args) => {
  const res = await fetch(`${home}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  const { result } = await res.json()
  return result.content[0].text
}
const compile = () => spawnSync(process.execPath, [join(modules, 'typescript/bin/tsc'), '--project', app], { cwd: app, encoding: 'utf8' })
/** The two files in the answer of get_code. */
const code = async (design, node) => {
  const text = await tool('get_code', { design, node, format: 'react' })
  const [, name, jsx, css] = text.match(/^\/\/ (\w+)\.tsx\n([\s\S]*?)\n\n\/\* \w+\.module\.css \*\/\n([\s\S]*)$/) ?? assert.fail(text)
  return { name, jsx, css }
}

const part = (name, family, variant, inside) =>
  `<div data-name="${name}" data-component="true" data-family="${family}" data-variant="${variant}" style="display:flex;padding:10px 18px"><span data-name="Mark" style="width:8px;height:8px;background:#1a56db"></span><p data-name="Words">${inside}</p></div>`
const links = {
  Button: { from: 'antd', name: 'Button', props: { '': { htmlType: 'button' }, 'size=large': { size: 'large' }, 'tone=main': { type: 'primary' }, 'tone=danger': { type: 'primary', danger: 'true' } }, text: 'children' },
  Field: { from: 'antd', name: 'Input', props: { '': { 'aria-label': 'Name on the "ticket"', allowClear: 'true' } }, text: 'placeholder' },
  Dialog: { from: 'antd', name: 'Modal', props: { '': { open: 'true', okText: 'Pay' } }, text: 'title' },
  Seats: { from: 'src/ui/Seats.tsx', name: 'Seats', props: { 'side=left': { side: 'left' } }, text: 'label' },
}

const server = spawn(join(bin, 'server'), ['--local', String(port)], {
  env: { PATH: process.env.PATH, HOME: at, ORIGIN: home, DATA: join(at, 'data'), PAGE: resolve('web/dist'), WORKER_KEY: 'w'.repeat(40), SECRET: 's'.repeat(40) },
  stdio: 'ignore',
})
try {
  for (let i = 0; !(await fetch(`${home}/health`).catch(() => undefined))?.ok; i++) {
    assert.ok(i < 100 && server.exitCode === null, 'the server does not start')
    await new Promise((go) => setTimeout(go, 100))
  }
  const design = (await tool('create_design', { name: 'Ferry' })).match(/\/d\/([\w-]+)/)[1]
  const ids = {}
  let screen

  await step('an agent draws components and says which code they are', async () => {
    const drawn = await tool('draw', { design, html: [part('Button large', 'Button', 'size=large, tone=main', 'Go'), part('Button danger', 'Button', 'size=small, tone=danger', 'Stop'), part('Field', 'Field', 'kind=text', 'Name'), part('Dialog', 'Dialog', 'kind=ask', 'Sure?'), part('Seats', 'Seats', 'side=left', 'Two seats')].join('') })
    const [large, danger, field, dialog, seats] = drawn.replace('Done. New: ', '').split(', ')
    Object.assign(ids, { large, danger, field, dialog, seats })
    const edits = [[large, links.Button], [field, links.Field], [dialog, links.Dialog], [seats, links.Seats]].map(([id, link]) => ({ id, set: { stands_for: JSON.stringify(link) } }))
    assert.equal(await tool('edit_nodes', { design, edits }), 'Done.')
    const outline = await tool('read_design', { design })
    assert.match(outline, /in code <Button> from antd/)
    assert.match(outline, /in code <Seats> from src\/ui\/Seats\.tsx/)
    const words = (await tool('read_design', { design, node: large, format: 'html' })).match(/data-id="([^"]+)"[^>]*data-name="Words"/)[1]
    const made = await tool('draw', {
      design,
      html: `<div data-name="Pay" style="width:390px;height:600px;display:flex;flex-direction:column;gap:12px"><h1>Pay</h1><instance of="${large}"><set target="${words}" key="text" value="Pay 24.00 &amp; go"></set></instance><instance of="${danger}" style="width:100%"></instance><instance of="${field}"></instance><instance of="${dialog}"></instance><instance of="${seats}"></instance></div>`,
    })
    screen = made.replace('Done. New: ', '')
  })

  await step('the code uses them, and compiles against their exact version', async () => {
    const { name, jsx, css } = await code(design, screen)
    assert.equal(name, 'Pay')
    assert.ok(jsx.startsWith('import { Button, Input, Modal } from "antd";\nimport { Seats } from "src/ui/Seats";\nimport "./Pay.css";\n'), jsx)
    assert.ok(jsx.includes('<Button htmlType="button" size="large" type="primary">Pay 24.00 &amp; go</Button>'), jsx)
    assert.ok(jsx.includes('{/* In the design: width: 100% */}\n        <Button htmlType="button" type="primary" danger={true}>Stop</Button>'), jsx)
    assert.ok(jsx.includes('<Modal open={true} okText="Pay" title="Sure?" />'), jsx)
    assert.match(jsx, /<h1 className="[\w-]+">Pay<\/h1>/)
    write(`src/${name}.tsx`, jsx)
    write(`src/${name}.css`, css)
    write('src/ui/Seats.tsx', 'export function Seats(props: { side: "left" | "right"; label: string }) {\n  return <p data-side={props.side}>{props.label}</p>;\n}\n')
    write('src/files.d.ts', 'declare module "*.css";\n')
    write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true, jsx: 'react-jsx', target: 'es2023', module: 'esnext', moduleResolution: 'bundler', lib: ['es2023', 'dom'], skipLibCheck: true, types: [], paths: { 'src/*': ['./src/*'] } }, include: ['src'] }))
    symlinkSync(modules, join(app, 'node_modules'))
    const got = compile()
    assert.equal(got.status, 0, got.stdout + got.stderr)
    // It would notice a value that the library does not have.
    write(`src/${name}.tsx`, jsx.replace('size="large"', 'size="huge"'))
    assert.match(compile().stdout, /"huge"/)
    write(`src/${name}.tsx`, jsx)
  })

  await step('without a link the code has the layers', async () => {
    await tool('edit_nodes', { design, edits: [ids.large, ids.field, ids.dialog, ids.seats].map((id) => ({ id, set: { stands_for: '' } })) })
    const { jsx, css } = await code(design, screen)
    assert.ok(!/antd|In the design/.test(jsx) && jsx.startsWith('import "./Pay.css";\n'), jsx)
    assert.ok(!css.includes('@layer'))
    assert.match(jsx, />Pay 24\.00 &amp; go<\/p>/)
  })

  await step('nobody writes code through a link', async () => {
    const bad = [
      { from: 'antd"; alert(1); "', name: 'Button' },
      { from: '../../secret.ts', name: 'Button' },
      { from: 'antd', name: 'Button onClick={alert}' },
      { from: 'antd', name: 'Button', props: { '': { onClick: 'alert(1)' } } },
      { from: 'antd', name: 'Button', props: { '': { href: 'javascript:alert(1)' } } },
      { from: 'antd', name: 'Button', text: 'dangerouslySetInnerHTML' },
    ]
    for (const link of bad) assert.match(await tool('edit_nodes', { design, edits: [{ id: ids.large, set: { stands_for: JSON.stringify(link) } }] }), /^Nothing was changed\.\nNot done:\n- "/)
    await tool('edit_nodes', { design, edits: [{ id: ids.large, set: { stands_for: JSON.stringify({ from: 'antd', name: 'Button', props: { '': { title: '"}><script>{alert(1)}</script>' } }, text: 'children' }) } }] })
    const { jsx } = await code(design, screen)
    write('src/Pay.tsx', jsx)
    const got = compile()
    assert.equal(got.status, 0, got.stdout + got.stderr)
    assert.ok(!jsx.includes('<script'))
  })
} finally {
  if (process.env.KEEP) cpSync(app, process.env.KEEP, { recursive: true, verbatimSymlinks: true })
  server.kill()
  if (server.exitCode === null) await new Promise((done) => server.on('exit', done))
  rmSync(at, { recursive: true, force: true })
}
