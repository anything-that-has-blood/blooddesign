// Logs in with a mail, Google and GitHub, and buys, changes and ends a plan, with this script in the place of Stripe, Resend,
// Google and GitHub. It starts a server and a worker of its own from bin/, with a new data folder.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'

const folder = mkdtempSync(`${tmpdir()}/blooddesign-`)
const [port, far] = [8091, 9455]
const home = `http://localhost:${port}`
const asked = []
let broken = false
let google = {}
let nonce
const answers = {
  '/token': () => ({ id_token: `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'google-id', exp: Date.now() / 1000 + 60 | 0, email: 'eve@yard.test', email_verified: true, name: 'Eve', sub: '1', nonce, ...google })).toString('base64url')}.x` }),
  '/login/oauth/access_token': () => ({ access_token: 'hub-key', scope: 'user:email', token_type: 'bearer' }),
  '/user': () => ({ id: 1, login: 'eve', name: null }),
  '/user/emails?per_page=100': () => [{ email: 'other@yard.test', primary: false, verified: true, visibility: null }, { email: 'eve@yard.test', primary: true, verified: true, visibility: 'public' }],
}
const stand = createServer(async (req, res) => {
  const text = Buffer.concat(await Array.fromAsync(req)).toString()
  const { url, headers } = req
  asked.push({ url, key: headers.authorization, once: headers['idempotency-key'], body: headers['content-type']?.includes('json') ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text)) })
  res.writeHead(broken ? 500 : 200, { 'content-type': 'application/json' })
  if (answers[url]) return res.end(JSON.stringify(answers[url]()))
  res.end(broken ? '{"error":{}}' : JSON.stringify({ id: `${url.includes('checkout') ? 'cs' : 'x'}_${asked.length}`, url: `https://pay.test${url}` }))
}).listen(far, '127.0.0.1')

const env = {
  PATH: process.env.PATH, ORIGIN: home, DATA: folder, PAGE: 'web/dist', SIGNUP_ALLOW: '*', LOCAL_MODELS: '1',
  SECRET: 's'.repeat(40), WORKER_KEY: 'w'.repeat(40), SERVER: `http://127.0.0.1:${port}`, CHROME: '127.0.0.1:1',
  STRIPE_KEY: 'sk_test', STRIPE_WEBHOOK_SECRET: 'whsec', STRIPE_PRICE_PRO: 'price_pro', STRIPE_PRICE_TEAM: 'price_team', STRIPE_API: `http://127.0.0.1:${far}`,
  GOOGLE_ID: 'google-id', GOOGLE_SECRET: 'google-secret', GOOGLE_API: `http://127.0.0.1:${far}`,
  GITHUB_ID: 'hub-id', GITHUB_SECRET: 'hub-secret', GITHUB_LOGIN: `http://127.0.0.1:${far}`, GITHUB_API: `http://127.0.0.1:${far}`,
  RESEND_KEY: 're_test', MAIL_FROM: 'blooddesign <hello@yard.test>', RESEND_API: `http://127.0.0.1:${far}`,
}
const bin = process.env.BIN ?? 'bin'
const running = [spawn(`${bin}/server`, ['127.0.0.1', String(port)], { env, stdio: ['ignore', 'inherit', 'ignore'] }), ...['quick', 'post'].map((what) => spawn(`${bin}/worker`, [what], { env, stdio: 'inherit' }))]

const until = async (ask, what) => {
  for (let i = 0; i < 100; i++) {
    const got = await Promise.resolve(ask()).catch(() => undefined)
    if (got) return got
    await new Promise((done) => setTimeout(done, 100))
  }
  assert.fail(what)
}
let cookie = ''
let csrf = ''
const call = async (method, path, body) => {
  const res = await fetch(home + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf }, body: body && JSON.stringify(body) })
  const text = await res.text()
  if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
  return { status: res.status, body: text ? JSON.parse(text) : undefined }
}
/** Tells the server something in the way that Stripe does. */
const tell = async (type, created, object, secret = 'whsec') => {
  const text = JSON.stringify({ type, created, data: { object } })
  const at = Math.floor(Date.now() / 1000)
  const sign = createHmac('sha256', secret).update(`${at}.${text}`).digest('hex')
  return (await fetch(`${home}/hooks/stripe`, { method: 'POST', headers: { 'stripe-signature': `t=${at},v1=${sign}` }, body: text })).status
}

try {
  await until(async () => (await fetch(`${home}/health`)).ok, 'the server does not start')
  const email = 'ada@yard.test'
  assert.equal((await call('POST', '/api/signup', { email, name: 'Ada', password: 'long enough password' })).status, 501)
  assert.equal((await call('POST', '/api/link', { email, name: 'Ada', next: '/try' })).status, 200)
  const mail = await until(() => asked.find((a) => a.url === '/emails'), 'no mail came')
  assert.deepEqual([mail.key, mail.body.to, mail.body.from], ['Bearer re_test', [email], env.MAIL_FROM])
  const [, link] = mail.body.text.match(new RegExp(`${home}/enter/([a-z0-9]+)\\?next=%2Ftry`))

  let challenge
  const eve = async (kind, state) => {
    const { url, key } = (await call('POST', '/api/leave', { kind })).body
    const { searchParams: sent } = new URL(url)
    nonce = sent.get('nonce')
    challenge = sent.get('code_challenge')
    const got = (await call('POST', '/api/social', { kind, key, state: state ?? sent.get('state'), code: 'c 1' })).body
    if (!got.secret) return got.error
    const { body } = await call('POST', '/api/enter', { secret: got.secret })
    cookie = ''
    return `${body.user.id} ${body.user.name} ${body.user.email}`
  }
  const first_eve = await eve('google')
  assert.match(first_eve, / Eve eve@yard\.test$/)
  const { body: form } = asked.find((a) => a.url === '/token')
  const { code_verifier, ...rest } = form
  assert.equal(createHash('sha256').update(code_verifier).digest('base64url'), challenge)
  assert.deepEqual(rest, { grant_type: 'authorization_code', code: 'c 1', redirect_uri: `${home}/with/google`, client_id: 'google-id', client_secret: 'google-secret' })
  assert.equal(await eve('github'), first_eve, 'the same address is the same account')
  assert.equal(asked.find((a) => a.url === '/user/emails?per_page=100').key, 'Bearer hub-key')
  for (google of [{ aud: 'somebody else' }, { iss: 'https://evil.test' }, { exp: 1 }, { nonce: 'of another login' }, { email_verified: false }]) assert.match(await eve('google'), /did not accept|checked/)
  assert.match(await eve('github', 'of somebody else'), /did not begin/)
  console.log('Google and GitHub let people in, but only with an answer for this server')

  const me = await call('POST', '/api/enter', { secret: link })
  csrf = me.body.csrf
  assert.equal((await call('POST', '/api/enter', { secret: link })).status, 404)
  console.log('a mailed link lets its owner in, once')
  const w = me.body.workspaces[0].id
  assert.equal(me.body.sells, true)
  const plan = async () => (await call('GET', `/api/workspaces/${w}`)).body.plan.id
  const paid = (id, status, price = 'price_pro', workspace = w) => ({ id, customer: 'cus_1', status, metadata: { workspace }, items: { data: [{ price: { id: price } }] } })

  for (const name of ['One', 'Two', 'Three']) assert.equal((await call('POST', `/api/workspaces/${w}/files`, { name })).status, 201)
  assert.equal((await call('POST', `/api/workspaces/${w}/files`, { name: 'Four' })).status, 422)

  const shop = await call('POST', `/api/workspaces/${w}/buy`, { id: 'pro' })
  assert.equal(shop.body.url, 'https://pay.test/v1/checkout/sessions')
  const sent = asked.at(-1)
  assert.ok(sent.once, 'a payment page that is asked for again must not be a second one')
  assert.equal(sent.key, 'Bearer sk_test')
  assert.equal(sent.body['line_items[0][price]'], 'price_pro')
  assert.equal(sent.body['subscription_data[metadata][workspace]'], w)
  assert.equal(sent.body.customer_email, email)
  assert.equal(await plan(), 'free', 'a visit to the shop is no payment')
  console.log('the payment page opens')

  assert.equal(await tell('customer.subscription.created', 100, paid('sub_1', 'active'), 'wrong'), 401)
  assert.equal(await plan(), 'free')
  assert.equal(await tell('customer.subscription.updated', 100, paid('sub_1', 'active')), 200)
  assert.equal(await tell('customer.subscription.created', 100, paid('sub_1', 'incomplete')), 200)
  assert.equal(await tell('checkout.session.completed', 100, { customer: 'cus_1', subscription: 'sub_1', client_reference_id: w }), 200)
  assert.equal(await plan(), 'pro')
  assert.equal((await call('POST', `/api/workspaces/${w}/files`, { name: 'Four' })).status, 201)
  console.log('a payment gives the plan, in whatever order Stripe tells it')

  assert.equal((await call('POST', `/api/workspaces/${w}/buy`, { id: 'team' })).body.url, 'https://pay.test/v1/billing_portal/sessions')
  assert.equal(asked.at(-1).body.customer, 'cus_1')
  await tell('customer.subscription.updated', 200, paid('sub_1', 'active', 'price_team'))
  assert.equal(await plan(), 'team')
  assert.equal((await call('DELETE', `/api/workspaces/${w}`, {})).status, 422)
  console.log('a plan is changed where it is paid, and its workspace cannot be deleted')

  await tell('customer.subscription.deleted', 300, paid('sub_0', 'canceled'))
  assert.equal(await plan(), 'team', 'the end of another subscription')
  await tell('customer.subscription.deleted', 400, paid('sub_1', 'canceled'))
  assert.equal(await plan(), 'free')
  await tell('customer.subscription.updated', 200, paid('sub_1', 'active', 'price_team'))
  assert.equal(await plan(), 'free', 'an old message')
  assert.equal((await call('GET', `/api/workspaces/${w}/files`)).body.length, 4, 'nothing is lost')
  assert.equal((await call('POST', `/api/workspaces/${w}/files`, { name: 'Five' })).status, 422)
  console.log('an ended plan ends, and the designs stay')

  const buy = () => call('POST', `/api/workspaces/${w}/buy`, { id: 'pro' })
  const had = asked.length
  assert.equal((await buy()).status, 200)
  const first = `cs_${asked.length}`
  assert.equal((await buy()).status, 200)
  await until(() => asked.slice(had).find((a) => a.url === `/v1/checkout/sessions/${first}/expire`), 'the first page to pay on stays open')
  await tell('customer.subscription.created', 500, paid('sub_2', 'active'))
  await tell('customer.subscription.created', 501, paid('sub_3', 'active'))
  const second = await until(() => asked.find((a) => a.url === '/v1/subscriptions/sub_3'), 'the second subscription goes on')
  assert.equal(second.body.cancel_at_period_end, 'true')
  await tell('customer.subscription.deleted', 600, paid('sub_3', 'canceled'))
  assert.equal(await plan(), 'pro', 'the end of the second subscription')
  await tell('customer.subscription.deleted', 700, paid('sub_2', 'canceled'))
  assert.equal(await plan(), 'free')
  console.log('nobody pays twice')

  broken = true
  assert.match((await call('POST', `/api/workspaces/${w}/buy`, { id: 'pro' })).body.error, /did not open/)
  broken = false
  console.log('a failure of Stripe is told')

  assert.equal((await call('POST', `/api/workspaces/${w}/invites`, { email: 'bob@yard.test', role: 'editor' })).status, 201)
  await until(() => asked.find((a) => a.url === '/emails' && a.body.to[0] === 'bob@yard.test'), 'no invitation came')
  assert.equal(asked.filter((a) => a.url === '/emails').length, 2, 'nobody else gets mail')
  console.log('mail brings an invitation')
  assert.equal((await call('DELETE', `/api/workspaces/${w}`, {})).status, 200)
} finally {
  for (const p of running) p.kill()
  stand.close()
  rmSync(folder, { recursive: true, force: true })
}
