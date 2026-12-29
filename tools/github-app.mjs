// Makes a GitHub App for a server, so that designs can live in repositories, and writes its settings into a file.
//   ORIGIN=https://design.example.com node tools/github-app.mjs [--org NAME] [--name NAME] [--out FILE]
// GitHub asks you in the browser. What it answers comes back to this computer and goes nowhere else.
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { parseArgs } from 'node:util'

const GITHUB = process.env.GITHUB_LOGIN ?? 'https://github.com'
const API = process.env.GITHUB_API ?? 'https://api.github.com'
const { values } = parseArgs({ options: { org: { type: 'string', default: '' }, name: { type: 'string', default: '' }, out: { type: 'string', default: 'github-app.env' }, port: { type: 'string', default: '8791' } } })
const origin = (process.env.ORIGIN ?? '').replace(/\/$/, '')
const stop = (why) => { console.error(why); process.exit(1) }
if (!URL.canParse(origin)) stop('Set ORIGIN to the address of your server, such as https://design.example.com')
if (existsSync(values.out)) stop(`${values.out} is there already. It may hold the only copy of a key, so move it away first, or name another file with --out.`)

const { hostname } = new URL(origin)
const isHere = /^(localhost|.*\.localhost|127\.|\[::1\]|10\.|192\.168\.)/.test(hostname)
const here = `http://127.0.0.1:${values.port}`
const state = randomBytes(24).toString('hex')
const manifest = {
  name: (values.name || `Designs of ${hostname}`).slice(0, 34),
  url: origin,
  description: 'Keeps designs in step with folders in your repositories, and proposes changes as pull requests.',
  hook_attributes: { url: `${isHere ? 'https://example.com' : origin}/hooks/github`, active: !isHere },
  redirect_url: `${here}/made`,
  callback_urls: [`${origin}/with/repositories`],
  public: true,
  default_permissions: { contents: 'write', pull_requests: 'write', metadata: 'read' },
  default_events: ['push', 'pull_request'],
}
const attribute = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const page = (body) => `<!doctype html><meta charset="utf-8"><title>GitHub App</title><body style="font: 16px system-ui; max-width: 32em; margin: 4em auto">${body}`
const newApp = `${GITHUB}${values.org ? `/organizations/${encodeURIComponent(values.org)}` : ''}/settings/apps/new?state=${state}`

const settingsOf = (app) => ({
  GITHUB_APP_ID: app.id,
  GITHUB_APP_SLUG: app.slug,
  GITHUB_APP_CLIENT: app.client_id,
  GITHUB_APP_SECRET: app.client_secret,
  GITHUB_APP_HOOK: app.webhook_secret ?? randomBytes(24).toString('hex'),
  GITHUB_APP_KEY: Buffer.from(app.pem).toString('base64'),
})

const server = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, here)
  const say = (status, body) => { res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }); res.end(page(body)) }
  if (pathname === '/') {
    say(200, `<h1>A GitHub App for ${attribute(hostname)}</h1><p>GitHub shows you the name of the App and asks you to make it.</p><form method="post" action="${attribute(newApp)}"><input type="hidden" name="manifest" value="${attribute(JSON.stringify(manifest))}"><button>Go to GitHub</button></form>`)
    return
  }
  if (pathname !== '/made' || searchParams.get('state') !== state) { say(404, '<p>There is nothing here.</p>'); return }
  const made = await fetch(`${API}/app-manifests/${encodeURIComponent(searchParams.get('code') ?? '')}/conversions`, { method: 'POST', headers: { accept: 'application/vnd.github+json', 'user-agent': 'github-app-setup' } })
  if (!made.ok) { say(502, `<p>GitHub did not make the App: it answered ${made.status}. Begin again.</p>`); return }
  const app = await made.json()
  writeFileSync(values.out, `${Object.entries(settingsOf(app)).map(([key, value]) => `${key}=${value}`).join('\n')}\n`, { mode: 0o600, flag: 'wx' })
  say(200, '<h1>Done</h1><p>The settings are in the file that the terminal names. You can close this page.</p>')
  console.log(`The App ${app.name} is there. Its settings are in ${values.out}: put them into the settings of the server, and start it again.`)
  if (isHere) console.log('GitHub cannot reach this address, so a design looks for changes only when somebody presses "Look for changes".')
  else if (!app.webhook_secret) console.log('GitHub made no secret for its messages. Put the value of GITHUB_APP_HOOK into the settings of the App at GitHub, as the webhook secret.')
  server.close()
})
server.listen(Number(values.port), '127.0.0.1', () => console.log(`Open ${here}`))
