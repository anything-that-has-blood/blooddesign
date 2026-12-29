import { Copy, Plus, Trash2 } from 'bloodicons/nodes'
import { createEffect, createSignal, For, Show } from 'solid-js'
import {
  ago,
  type Font,
  get,
  type Home,
  type Key,
  type Model,
  type Picture,
  type Plan,
  post,
  type Role,
  remove,
} from '../api'
import { NAME } from '../brand'
import { me } from '../me'
import { keepFont, TypefaceSheet, weightName } from '../Typefaces'
import { Act, copyText, Face, Icon, Sheet, Trouble, tell, tellWhy, useWork } from '../ui'
import { ways } from '../ways'

/** The title of a page, or with `part` of one part of the settings. */
export function Head(props: { title: string; about: string; part?: boolean }) {
  return (
    <header class="head">
      <div>
        <Show when={props.part} fallback={<h1>{props.title}</h1>}>
          <h2>{props.title}</h2>
        </Show>
        <p class="hint">{props.about}</p>
      </div>
    </header>
  )
}

export function Secret(props: { text: string; about: string; close: () => void }) {
  return (
    <Sheet title="Copy this now" close={props.close}>
      <div class="stack">
        <p>{props.about}</p>
        <div class="row">
          <input
            class="input mono"
            readonly
            value={props.text}
            aria-label="The text to copy"
            onFocus={(e) => e.currentTarget.select()}
          />
          <button type="button" class="btn main" onClick={() => copyText(props.text)}>
            <Icon of={Copy} /> Copy
          </button>
        </div>
      </div>
    </Sheet>
  )
}

const roles: { id: Role; text: string }[] = [
  { id: 'viewer', text: 'Can look and comment' },
  { id: 'editor', text: 'Can edit' },
  { id: 'admin', text: 'Can manage' },
]

export function Team(props: { home: Home; load: () => unknown }) {
  const [link, setLink] = createSignal('')
  const manages = () => props.home.role === 'owner' || props.home.role === 'admin'
  const base = () => `/workspaces/${props.home.id}`
  const inviting = useWork()
  const invite = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const box = e.currentTarget
    const form = new FormData(box)
    inviting.run(async () => {
      const { link } = await post<{ link: string }>(`${base()}/invites`, {
        email: form.get('email'),
        role: form.get('role'),
      })
      box.reset()
      if (me()?.mail) tell('The invitation is on its way.')
      else setLink(link)
      await props.load()
    })
  }
  return (
    <>
      <Head
        part
        title="People"
        about={
          me()?.sells
            ? `${props.home.usage.people} of ${props.home.plan.people} seats are taken. Invitations take a seat too.`
            : 'Everybody here works in the same designs.'
        }
      />
      <Show when={manages()}>
        <form class="row line-form" onSubmit={invite}>
          <input class="input" type="email" name="email" required placeholder="name@company.com" aria-label="Email" />
          <select class="input" name="role" aria-label="What they can do">
            <For each={roles.filter((r) => r.id !== 'admin' || props.home.role === 'owner')}>
              {(r) => (
                <option value={r.id} selected={r.id === 'editor'}>
                  {r.text}
                </option>
              )}
            </For>
          </select>
          <Act of={inviting} class="btn main" text="Invite" now="Inviting" />
          <Trouble of={inviting} />
        </form>
      </Show>
      <ul class="lines">
        <For each={props.home.people}>
          {(p) => {
            const work = useWork()
            return (
              <li>
                <Face name={p.name} />
                <div class="name">
                  <strong>{p.name}</strong>
                  <span class="hint">{p.email}</span>
                </div>
                <Show
                  when={manages() && p.role !== 'owner' && p.id !== me()?.user?.id}
                  fallback={
                    <span class="hint push">
                      {p.role === 'owner' ? 'Owner' : roles.find((r) => r.id === p.role)?.text}
                    </span>
                  }
                >
                  <select
                    class="input push short"
                    aria-label={`What ${p.name} can do`}
                    value={p.role}
                    disabled={work.busy() !== ''}
                    onChange={(e) => {
                      const box = e.currentTarget
                      work.run(async () => {
                        try {
                          await post(`${base()}/members`, { user: p.id, role: box.value })
                        } catch (error) {
                          box.value = p.role
                          throw error
                        }
                        await props.load()
                      }, 'role')
                    }}
                  >
                    <For each={roles}>{(r) => <option value={r.id}>{r.text}</option>}</For>
                  </select>
                  <Show when={work.busy() === 'role'}>
                    <span class="hint going" role="status">
                      <i class="spin" /> Saving
                    </span>
                  </Show>
                  <Act
                    of={work}
                    what="out"
                    class="btn plain icon"
                    only
                    icon={Trash2}
                    text={`Take out ${p.name}`}
                    now="Taking out"
                    sure={`Take ${p.name} out of this workspace?`}
                    do={() => post(`${base()}/members`, { user: p.id, role: '' }).then(props.load)}
                  />
                </Show>
                <Trouble of={work} />
              </li>
            )
          }}
        </For>
        <For each={props.home.invites}>
          {(i) => {
            const work = useWork()
            return (
              <li>
                <Face name={i.email} color="var(--ink-3)" />
                <div class="name">
                  <strong>{i.email}</strong>
                  <span class="hint">Invited, has not joined yet</span>
                </div>
                <Act
                  of={work}
                  class="btn small push"
                  text="Take back"
                  now="Taking back"
                  do={() => remove(`${base()}/invites/${i.id}`).then(props.load)}
                />
                <Trouble of={work} />
              </li>
            )
          }}
        </For>
      </ul>
      <Show when={link()}>
        <Secret
          text={link()}
          about="This server sends no mail, so send this link yourself. It works for the invited address only, for 14 days."
          close={() => setLink('')}
        />
      </Show>
    </>
  )
}

const places: { name: string; kind: Model['kind']; address: string; model: string }[] = [
  { name: 'Anthropic', kind: 'anthropic', address: 'https://api.anthropic.com', model: 'claude-opus-5-6' },
  { name: 'OpenAI', kind: 'openai', address: 'https://api.openai.com/v1', model: '' },
  {
    name: 'Google Gemini',
    kind: 'openai',
    address: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: '',
  },
  { name: 'OpenRouter', kind: 'openai', address: 'https://openrouter.ai/api/v1', model: '' },
  { name: 'Mistral', kind: 'openai', address: 'https://api.mistral.ai/v1', model: '' },
  { name: 'Ollama', kind: 'openai', address: 'http://localhost:11434/v1', model: '' },
  { name: 'Custom', kind: 'openai', address: 'https://', model: '' },
]

export function Models(props: { home: Home }) {
  const [models, setModels] = createSignal<Model[]>([])
  const [adding, setAdding] = createSignal(false)
  const [place, setPlace] = createSignal(places[0])
  const base = () => `/workspaces/${props.home.id}/models`
  const load = () => get<Model[]>(base()).then(setModels, tellWhy)
  const manages = () => props.home.role === 'owner' || props.home.role === 'admin'
  createEffect(base, () => {
    load()
  })
  const adds = useWork()
  const add = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '').trim()
    adds.run(async () => {
      await post(base(), {
        kind: field('kind'),
        name: field('name') || field('model'),
        address: field('address'),
        key: field('key'),
        model: field('model'),
        vision: form.has('vision'),
      })
      await load()
      setAdding(false)
    })
  }
  return (
    <>
      <Head
        part
        title="AI models"
        about="Any model can design here. Add your own with a key, and there is no limit on its runs. Keys are kept encrypted, and nobody can read them again."
      />
      <ul class="lines">
        <For each={models()}>
          {(m) => {
            const work = useWork()
            return (
              <li>
                <Face name={m.name} />
                <div class="name">
                  <strong>{m.name}</strong>
                  <span class="hint mono">
                    {m.ours ? 'Included in your plan' : `${m.model} · ${m.address.replace('https://', '')}`}
                  </span>
                </div>
                <span class="hint push">{m.vision ? 'Sees its work' : 'Works without seeing'}</span>
                <Show when={!m.ours && manages()}>
                  <Act
                    of={work}
                    class="btn plain icon"
                    only
                    icon={Trash2}
                    text={`Remove ${m.name}`}
                    now="Removing"
                    sure={`Remove ${m.name}?`}
                    do={() => remove(`${base()}/${m.id}`).then(load)}
                  />
                </Show>
                <Trouble of={work} />
              </li>
            )
          }}
        </For>
      </ul>
      <Show when={models().length === 0}>
        <p class="empty">No model is set up yet.</p>
      </Show>
      <Show when={manages()}>
        <button type="button" class="btn main" onClick={() => setAdding(true)}>
          <Icon of={Plus} /> Add a model
        </button>
      </Show>
      <Show when={adding()}>
        <Sheet title="Add a model" close={() => setAdding(false)}>
          <form class="stack" onSubmit={add}>
            <fieldset class="picks" aria-label="Who runs it">
              <For each={places}>
                {(p) => (
                  <button
                    type="button"
                    class={place() === p ? 'btn small on' : 'btn small'}
                    onClick={() => setPlace(p)}
                  >
                    {p.name}
                  </button>
                )}
              </For>
            </fieldset>
            <input type="hidden" name="kind" value={place()?.kind} />
            <label class="label">
              API base URL
              <input class="input mono" name="address" required value={place()?.address} />
              <span class="hint">
                {place()?.kind === 'anthropic' ? 'Speaks the Messages API' : 'Speaks the chat completions API'}
              </span>
            </label>
            <label class="label">
              Model ID
              <input
                class="input mono"
                name="model"
                required
                value={place()?.model}
                placeholder="The name that the provider uses"
              />
            </label>
            <label class="label">
              API key
              <input
                class="input mono"
                name="key"
                type="password"
                autocomplete="off"
                placeholder="Empty when it needs none"
              />
            </label>
            <label class="label">
              Display name (optional)
              <input class="input" name="name" placeholder="The name of the model" />
            </label>
            <label class="row">
              <input type="checkbox" name="vision" checked /> Supports images
            </label>
            <div class="row">
              <Trouble of={adds} />
              <Act of={adds} class="btn main push" text="Add" now="Adding" />
            </div>
          </form>
        </Sheet>
      </Show>
    </>
  )
}

export function Agents(props: { home: Home }) {
  const [keys, setKeys] = createSignal<Key[]>([])
  const [secret, setSecret] = createSignal('')
  const base = () => `/workspaces/${props.home.id}/keys`
  const load = () => get<Key[]>(base()).then(setKeys, tellWhy)
  createEffect(base, () => {
    load()
  })
  const install = `curl -fsSL ${location.origin}/install.sh | sh`
  const makes = useWork()
  const make = async () => {
    const name = prompt('What is the key for?', 'My agent')
    if (!name) return
    const { link } = await post<{ link: string }>(base(), { name })
    setSecret(link)
    await load()
  }
  return (
    <>
      <Head
        part
        title="MCP and keys"
        about={`Agents outside of ${NAME} can read, draw and edit your designs. ${me()?.local ? 'They need no login and no key here.' : 'Most of them ask you to log in and need no key.'}`}
      />
      <ul class="connects">
        <For each={ways()}>
          {(w) => (
            <li>
              <strong>{w.name}</strong>
              <code class="mono">{w.text}</code>
              <button type="button" class="btn small" onClick={() => copyText(w.text)}>
                <Icon of={Copy} size={14} /> Copy
              </button>
            </li>
          )}
        </For>
      </ul>
      <Show when={!me()?.local}>
        <h2 class="sub-head">In a terminal</h2>
        <p class="hint">
          The command <code class="mono">blooddesign</code> lists, reads, draws and takes pictures of designs. It runs
          on Linux (x86-64) and asks for a key.
        </p>
        <ul class="connects">
          <li>
            <strong>Install</strong>
            <code class="mono">{install}</code>
            <button type="button" class="btn small" onClick={() => copyText(install)}>
              <Icon of={Copy} size={14} /> Copy
            </button>
          </li>
        </ul>
      </Show>
      <h2 class="sub-head">Keys and apps</h2>
      <p class="hint">
        For scripts and agents without a login. Send a key as “Authorization: Bearer …”. A key can do what you can do in
        this workspace.
      </p>
      <ul class="lines">
        <For each={keys()}>
          {(k) => {
            const work = useWork()
            return (
              <li>
                <div class="name">
                  <strong>{k.name}</strong>
                  <span class="hint">
                    {k.kind === 'oauth' ? 'App' : 'Key'} · made {ago(k.created)} ·{' '}
                    {k.used ? `used ${ago(k.used)}` : 'never used'}
                  </span>
                </div>
                <Act
                  of={work}
                  class="btn small push danger"
                  text="Take back"
                  now="Taking back"
                  do={() => remove(`${base()}/${k.id}`).then(load)}
                />
                <Trouble of={work} />
              </li>
            )
          }}
        </For>
      </ul>
      <Act of={makes} class="btn main" icon={Plus} text="New key" now="Making the key" do={make} />
      <Trouble of={makes} />
      <Show when={secret()}>
        <Secret text={secret()} about="This key is shown once. Keep it in a safe place." close={() => setSecret('')} />
      </Show>
    </>
  )
}

/** What takes the room for pictures, and a way to have it back. */
function Pictures(props: { home: Home }) {
  const [pictures, setPictures] = createSignal<Picture[]>([])
  const base = () => `/workspaces/${props.home.id}/pictures`
  const load = () => get<Picture[]>(base()).then(setPictures, tellWhy)
  createEffect(base, () => {
    load()
  })
  return (
    <section class="stack kept" hidden={pictures().length === 0}>
      <h2>Pictures</h2>
      <ul class="lines">
        <For each={pictures()}>
          {(p) => {
            const work = useWork()
            return (
              <li>
                <img class="thumb" src={`/assets/${p.id}`} alt="" loading="lazy" width="40" height="40" />
                <div class="name">
                  <strong>{p.name}</strong>
                  <span class="hint">
                    {size(p.size)} · added {ago(p.at)}
                  </span>
                </div>
                <Show when={props.home.role !== 'viewer'}>
                  <Act
                    of={work}
                    class="btn plain icon push"
                    only
                    icon={Trash2}
                    text={`Delete ${p.name}`}
                    now="Deleting"
                    sure={`Delete ${p.name}? Designs that show it lose it.`}
                    do={() => remove(`${base()}/${p.id}`).then(load)}
                  />
                </Show>
                <Trouble of={work} />
              </li>
            )
          }}
        </For>
      </ul>
    </section>
  )
}

/** The typefaces that all designs of the workspace can use. */
function Typefaces(props: { home: Home }) {
  const [fonts, setFonts] = createSignal<Font[]>([])
  const [adding, setAdding] = createSignal(false)
  const base = () => `/workspaces/${props.home.id}/fonts`
  const load = () => get<Font[]>(base()).then(setFonts, tellWhy)
  const edits = () => props.home.role !== 'viewer'
  createEffect(base, () => {
    load()
  })
  const rules = () =>
    fonts()
      .map(
        (f) =>
          `@font-face{font-family:"kept-${f.id}";font-weight:${f.weight};font-style:${f.italic ? 'italic' : 'normal'};src:url(/assets/${f.id})}`,
      )
      .join('')
  return (
    <section class="stack kept">
      <h2>Typefaces</h2>
      <p class="hint">Upload the fonts of your brand. Every design here can use them by name, and so can agents.</p>
      <style>{rules()}</style>
      <Show when={fonts().length > 0}>
        <ul class="lines">
          <For each={fonts()}>
            {(f) => {
              const work = useWork()
              return (
                <li>
                  <div class="name">
                    <strong
                      class="sample"
                      style={{
                        'font-family': `"kept-${f.id}"`,
                        'font-weight': f.weight.includes(' ') ? '500' : f.weight,
                        'font-style': f.italic ? 'italic' : 'normal',
                      }}
                    >
                      {f.family}
                    </strong>
                    <span class="hint">
                      {weightName(f.weight)}
                      {f.italic ? ', italic' : ''} · {size(f.size)} · added {ago(f.at)}
                    </span>
                  </div>
                  <Show when={edits()}>
                    <Act
                      of={work}
                      class="btn plain icon push"
                      only
                      icon={Trash2}
                      text={`Delete ${f.family}, ${weightName(f.weight)}${f.italic ? ', italic' : ''}`}
                      now="Deleting"
                      sure={`Delete this file of ${f.family}? Designs that use it show another font.`}
                      do={() => remove(`${base()}/${f.id}`).then(load)}
                    />
                  </Show>
                  <Trouble of={work} />
                </li>
              )
            }}
          </For>
        </ul>
      </Show>
      <Show when={edits()}>
        <div>
          <button type="button" class="btn" onClick={() => setAdding(true)}>
            <Icon of={Plus} /> Add a typeface
          </button>
        </div>
      </Show>
      <Show when={adding()}>
        <TypefaceSheet
          first={[]}
          most={10_000_000}
          keep={(one) => keepFont(props.home.id, one)}
          done={load}
          close={() => setAdding(false)}
        />
      </Show>
    </section>
  )
}

const size = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : bytes > 0 && bytes < 1e6
      ? `${Math.ceil(bytes / 1e3)} KB`
      : `${Math.round(bytes / 1e6)} MB`
const many = (n: number) => (n >= 1e6 ? 'No limit' : n.toLocaleString())

export function Money(props: { home: Home }) {
  const visits = useWork()
  const visit = async (path: string, id: string) => {
    const page = await post<{ url?: string; error?: string }>(`/workspaces/${props.home.id}/${path}`, { id })
    if (!page.url) throw new Error(page.error ?? 'The payment page did not open.')
    location.href = page.url
  }
  const meters = () => {
    const { usage, plan } = props.home
    return [
      { name: 'Designs', is: usage.files, of: plan.files, text: many(plan.files) },
      { name: 'Seats', is: usage.people, of: plan.people, text: many(plan.people) },
      { name: 'Runs with our model this month', is: usage.runs, of: plan.runs, text: many(plan.runs) },
      {
        name: 'Pictures and fonts',
        is: usage.asset_bytes,
        of: plan.asset_bytes,
        text: size(plan.asset_bytes),
        shown: size(usage.asset_bytes),
      },
    ]
  }
  const facts = (p: Plan) => [
    `${p.files >= 1e6 ? 'Designs without limit' : `${p.files} designs`}`,
    `${p.people} seats`,
    `${p.runs.toLocaleString()} runs a month with our model`,
    'Your own models without limit',
    `Versions for ${p.versions_days >= 365 ? `${p.versions_days / 365} years` : `${p.versions_days} days`}`,
    `${size(p.asset_bytes)} for pictures and fonts`,
  ]
  return (
    <>
      <Head
        part
        title={me()?.sells ? 'Plan and usage' : 'Usage'}
        about={me()?.sells ? `This workspace has the ${props.home.plan.name} plan.` : 'What this workspace uses.'}
      />
      <ul class="meters">
        <For each={meters()}>
          {(m) => (
            <li>
              <span>{m.name}</span>
              <span class="hint">
                {m.shown ?? m.is.toLocaleString()}
                {me()?.sells && ` of ${m.text}`}
              </span>
              <Show when={me()?.sells}>
                <meter min="0" max={m.of} value={m.is} high={m.of * 0.9} aria-label={m.name} />
              </Show>
            </li>
          )}
        </For>
        <li>
          <span>Tokens this month</span>
          <span class="hint">
            {props.home.usage.tokens_in.toLocaleString()} read, {props.home.usage.tokens_out.toLocaleString()} written
          </span>
        </li>
      </ul>
      <Show when={me()?.sells}>
        <ul class="plans">
          <For each={props.home.plans}>
            {(p) => (
              <li class={p.id === props.home.plan.id ? 'on' : ''}>
                <h2>{p.name}</h2>
                <ul>
                  <For each={facts(p)}>{(f) => <li>{f}</li>}</For>
                </ul>
                <Show
                  when={p.id === props.home.plan.id}
                  fallback={
                    <Show when={p.id !== 'free' && props.home.role === 'owner'}>
                      <Act
                        of={visits}
                        what={p.id}
                        class="btn main"
                        text={`Choose ${p.name}`}
                        now="Opening"
                        do={() => visit('buy', p.id)}
                      />
                    </Show>
                  }
                >
                  <span class="hint">Your plan</span>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.home.paid && props.home.role === 'owner'}>
        <Act
          of={visits}
          what="portal"
          text="Bills, card and ending the plan"
          now="Opening"
          do={() => visit('portal', '')}
        />
      </Show>
      <Trouble of={visits} />
      <Typefaces home={props.home} />
      <Show when={props.home.usage.asset_bytes > 0}>
        <Pictures home={props.home} />
      </Show>
    </>
  )
}
