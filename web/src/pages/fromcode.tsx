import { ArrowLeft, ArrowRight, Check, Copy } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { type Card, get, post, remove, why } from '../api'
import { Wait } from '../opening'
import { go } from '../route'
import { Act, copyText, Icon, Trouble, useWork, Way } from '../ui'
import './fromcode.css'

import type { Element as View } from 'solid-js'

type Value = { name: string; value: string; dark?: string; kind: string }
type Piece = { id: string; name: string; file: string; about: string; state: string; why: string; html: string }
type Change = {
  id: string
  name: string
  what: string
  kind: 'new' | 'changed' | 'gone'
  about: string
  before: string
  after: string
  on: boolean
}
type Reading = {
  id: string
  name: string
  state: 'open' | 'done' | 'left'
  file: string
  system: string
  is_new: boolean
  was: number
  paper: string
  values: Value[]
  items: Piece[]
  changes: Change[]
}

const COMMAND = 'blooddesign from-code'
/** How often the page asks whether the command sent something. */
const ASK_MS = 2000
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const lastOf = (path: string) => path.split('/').at(-1) ?? path

/** The way from a project to a design system: how to begin, what to bring in, and later what changed in the code. */
export function FromCode(props: { workspace: string; id: string }) {
  return (
    <Show when={props.id} keyed fallback={<Begin workspace={props.workspace} />}>
      {(id) => <Read workspace={props.workspace} id={id} />}
    </Show>
  )
}

function Frame(props: { workspace: string; title: string; children: View; foot?: View }) {
  return (
    <div class="from-code">
      <header>
        <a class="btn plain icon" href={`/w/${props.workspace}/systems`} aria-label="Design systems">
          <Icon of={ArrowLeft} size={20} />
        </a>
        <strong>{props.title}</strong>
      </header>
      <main>{props.children}</main>
      <Show when={props.foot}>
        <footer>
          <div>{props.foot}</div>
        </footer>
      </Show>
    </div>
  )
}

function Command(props: { text: string }) {
  return (
    <div class="command">
      <code>{props.text}</code>
      <button
        type="button"
        class="btn plain icon"
        aria-label={`Copy “${props.text}”`}
        onClick={() => copyText(props.text)}
      >
        <Icon of={Copy} />
      </button>
    </div>
  )
}

function Begin(props: { workspace: string }) {
  const [lost, setLost] = createSignal('')
  onSettled(() => {
    let timer = 0
    let gone = false
    const ask = async () => {
      clearTimeout(timer)
      if (document.visibilityState === 'visible') {
        try {
          const { id } = await get<{ id: string }>(`/workspaces/${props.workspace}/code`)
          if (gone) return
          setLost('')
          if (id) {
            go(`/w/${props.workspace}/from-code/${id}`)
            return
          }
        } catch (error) {
          if (!gone) setLost(why(error))
        }
      }
      if (!gone) timer = window.setTimeout(ask, ASK_MS)
    }
    const back = () => {
      if (document.visibilityState === 'visible') ask()
    }
    ask()
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
  })
  return (
    <Frame workspace={props.workspace} title="New design system">
      <div class="title">
        <h1>Start from your code</h1>
        <p>Get your colours and components as a design system that stays linked to your code.</p>
      </div>
      <div class="two">
        <section class="box">
          <div>
            <h2>In a terminal</h2>
            <p>Run this in the folder of your project.</p>
          </div>
          <Command text={COMMAND} />
        </section>
        <section class="box">
          <div>
            <h2>With your agent</h2>
            <p>Paste this into the agent that works on your project.</p>
          </div>
          <Command text={`Use ${COMMAND}`} />
        </section>
      </div>
      <section class="box">
        <h2>What happens</h2>
        <ul class="happens">
          <For
            each={[
              'It reads style and component files. It does not run your app or change your files.',
              'You choose what to bring in before anything is created.',
              'It works with React and Tailwind CSS 4.',
            ]}
          >
            {(text) => (
              <li>
                <Icon of={Check} /> {text}
              </li>
            )}
          </For>
        </ul>
      </section>
      <p class="waiting" role="status">
        <i class="spin" /> {lost() ? `${lost()} Trying again` : 'Waiting for your project'}
      </p>
    </Frame>
  )
}

/** A component as it looks, in the middle of its place and never larger than that. It is a page without scripts. */
function Look(props: { html: string; paper: string; what: string }) {
  let box: HTMLSpanElement | undefined
  let frame: HTMLIFrameElement | undefined
  const [near, setNear] = createSignal(false)
  onSettled(() => {
    const seer = new IntersectionObserver((all) => all.some((x) => x.isIntersecting) && setNear(true), {
      rootMargin: '400px',
    })
    const sizes = new ResizeObserver(() => fit())
    if (box) {
      seer.observe(box)
      sizes.observe(box)
    }
    return () => {
      seer.disconnect()
      sizes.disconnect()
    }
  })
  const fit = () => {
    const page = frame?.contentDocument
    const body = page?.body
    if (!frame || !body?.classList.contains('dy')) return
    body.style.transform = 'none'
    const { width, height } = body.getBoundingClientRect()
    if (width === 0 || height === 0) return
    const k = Math.min(1, (frame.clientWidth - 24) / width, (frame.clientHeight - 24) / height)
    body.style.transform = `translate(-50%, -50%) scale(${Math.max(k, 0)})`
    frame.style.opacity = '1'
  }
  const opened = () => {
    const page = frame?.contentDocument
    const body = page?.body
    if (!frame || !page || !body?.classList.contains('dy')) return
    // The colour may be one of the values, which only the page inside has.
    if (props.paper) {
      body.style.backgroundColor = props.paper
      frame.style.background = frame.contentWindow?.getComputedStyle(body).backgroundColor ?? ''
    }
    Object.assign(page.documentElement.style, { height: '100%', overflow: 'hidden', background: 'transparent' })
    Object.assign(body.style, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: 'max-content',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      background: 'transparent',
    })
    for (const part of [...body.children] as HTMLElement[]) part.style.flexShrink = '0'
    fit()
  }
  return (
    <span class="look" ref={box} aria-hidden="true">
      <Show when={near() && props.html}>
        <iframe
          ref={frame}
          title={props.what}
          tabindex="-1"
          sandbox="allow-same-origin"
          srcdoc={props.html}
          onLoad={opened}
        />
      </Show>
    </span>
  )
}

/** A set of names that boxes turn on and off, one by one or as a group. */
function useChosen(first: string[]) {
  const [chosen, setChosen] = createSignal(new Set(first))
  const has = (id: string) => chosen().has(id)
  const put = (ids: string[], on: boolean) => {
    const next = new Set(chosen())
    for (const id of ids) on ? next.add(id) : next.delete(id)
    setChosen(next)
  }
  return { has, put, all: () => [...chosen()] }
}
type Chosen = ReturnType<typeof useChosen>

/** A box for one or several. With only some of them chosen it shows a line. */
function Tick(props: { of: Chosen; ids: string[]; label?: string; off: boolean }) {
  const n = createMemo(() => props.ids.filter(props.of.has).length)
  let box: HTMLInputElement | undefined
  createEffect(n, (some) => {
    if (box) box.indeterminate = some > 0 && some < props.ids.length
  })
  return (
    <input
      ref={box}
      type="checkbox"
      aria-label={props.label}
      disabled={props.off}
      checked={n() === props.ids.length}
      onChange={(e) => props.of.put(props.ids, e.currentTarget.checked)}
    />
  )
}

function Group(props: { title: string; of: Chosen; ids: string[]; off: boolean; children: View }) {
  return (
    <section class="group">
      <label class="group-head">
        <Tick of={props.of} ids={props.ids} off={props.off} />
        <h2>{props.title}</h2>
        <span class="soft">
          {props.ids.filter(props.of.has).length} of {props.ids.length}
        </span>
      </label>
      {props.children}
    </section>
  )
}

const kinds: { kind: string; name: string }[] = [
  { kind: 'color', name: 'Colours' },
  { kind: 'size', name: 'Sizes' },
  { kind: 'font', name: 'Typefaces' },
  { kind: 'shadow', name: 'Shadows' },
  { kind: 'number', name: 'Numbers' },
]

function Values(props: { values: Value[]; of: Chosen; off: boolean }) {
  const sets = createMemo(() =>
    kinds
      .map((k) => {
        const own = props.values.filter((v) => v.kind === k.kind)
        const radius = k.kind === 'size' && own.every((v) => v.name.includes('radius'))
        return { ...k, name: radius ? 'Corner radius' : k.name, own }
      })
      .filter((k) => k.own.length > 0),
  )
  return (
    <div class="box rows">
      <For each={sets()}>
        {(k) => (
          <label class="value">
            <Tick of={props.of} ids={k.own.map((v) => `value ${v.name}`)} off={props.off} />
            <span class="words">
              <strong>{k.name}</strong>
              <span class="soft">
                {k.own.length}
                {k.own.some((v) => v.dark) ? ', light and dark' : ''}
              </span>
            </span>
            <Show
              when={k.kind === 'color'}
              fallback={
                <span class="soft sample">
                  {k.own
                    .slice(0, 3)
                    .map((v) => (k.kind === 'shadow' ? v.name : v.value.split(',')[0]?.replaceAll(/['"]/g, '')))
                    .join(', ')}
                </span>
              }
            >
              <Swatches values={k.own} all={props.values} />
            </Show>
          </label>
        )}
      </For>
    </div>
  )
}

/** The names that a value stands on are those of the project, so they are set around the colours. */
function Swatches(props: { values: Value[]; all: Value[] }) {
  const names = () => Object.fromEntries(props.all.map((v) => [`--${v.name}`, v.value]))
  return (
    <span class="colours" style={names()} aria-hidden="true">
      <For each={props.values.slice(0, 8)}>{(v) => <i style={{ background: v.value }} />}</For>
    </span>
  )
}

function Read(props: { workspace: string; id: string }) {
  const [reading, setReading] = createSignal<Reading>()
  const [lost, setLost] = createSignal('')
  const path = () => `/workspaces/${props.workspace}/code/${props.id}`
  const load = () => get<Reading>(path()).then(setReading, (error) => setLost(why(error)))
  onSettled(() => {
    load()
  })
  const cancel = async () => {
    await remove(path())
    await go(`/w/${props.workspace}/systems`)
  }
  return (
    <Show
      when={reading()}
      keyed
      fallback={
        <Wait what="Loading what was read" lost={lost()} again={load}>
          <Way to={`/w/${props.workspace}/systems`} text="Design systems" />
        </Wait>
      }
    >
      {(r) => {
        const take = (body: unknown) => post<Reading>(path(), body).then(setReading)
        if (r.state === 'left') return <Left workspace={props.workspace} />
        if (r.state === 'done') return <Ready workspace={props.workspace} of={r} />
        if (r.is_new) return <Choose workspace={props.workspace} of={r} take={take} cancel={cancel} />
        return <Changes workspace={props.workspace} of={r} take={take} cancel={cancel} />
      }}
    </Show>
  )
}

type Deciding = {
  workspace: string
  of: Reading
  take: (body: unknown) => Promise<unknown>
  cancel: () => Promise<unknown>
}

function Choose(props: Deciding) {
  const { of: r } = props
  const work = useWork()
  const off = () => work.busy() !== ''
  const whole = r.items.filter((i) => i.state === 'whole')
  const part = r.items.filter((i) => i.state === 'part')
  const none = r.items.filter((i) => i.state === 'none')
  const ids = (some: Piece[]) => some.map((i) => `part ${i.id}`)
  const values = r.values.map((v) => `value ${v.name}`)
  const chosen = useChosen([...values, ...ids(whole), ...ids(part)])
  const those = (head: string) =>
    chosen
      .all()
      .filter((id) => id.startsWith(head))
      .map((id) => id.slice(head.length))
  const selected = () =>
    `${count(those('part ').length, 'component')} and ${count(those('value ').length, 'value')} selected`
  return (
    <Frame
      workspace={props.workspace}
      title="From code"
      foot={
        <>
          <p class="soft">
            {selected()}
            <Show when={those('value ').length < values.length && those('part ').length > 0}>
              . Values that these components use come along
            </Show>
          </p>
          <Trouble of={work} />
          <Act of={work} what="cancel" text="Cancel" now="Leaving" do={props.cancel} />
          <Act
            of={work}
            class="btn main"
            text="Create design system"
            now="Creating"
            disabled={chosen.all().length === 0}
            do={() => props.take({ items: those('part '), values: those('value ') })}
          />
        </>
      }
    >
      <div class="title">
        <h1>Choose what to bring in</h1>
        <p>
          {r.name}, React and Tailwind, {count(new Set(r.items.map((i) => i.file)).size, 'component file')}
        </p>
      </div>
      <Show when={values.length > 0}>
        <Group title="Colours and sizes" of={chosen} ids={values} off={off()}>
          <Values values={r.values} of={chosen} off={off()} />
        </Group>
      </Show>
      <Show when={whole.length > 0}>
        <Group title="Components" of={chosen} ids={ids(whole)} off={off()}>
          <ul class="pieces">
            <For each={whole}>
              {(i) => (
                <li>
                  <label class="box piece">
                    <Look html={i.html} paper={r.paper} what={`How ${i.name} looks`} />
                    <span class="piece-words">
                      <Tick of={chosen} ids={[`part ${i.id}`]} off={off()} />
                      <span class="words">
                        <strong>{i.name}</strong>
                        <span class="soft">{i.about}</span>
                        <code class="soft">{lastOf(i.file)}</code>
                        <Show when={i.why}>
                          <span class="soft">{i.why}</span>
                        </Show>
                      </span>
                    </span>
                  </label>
                </li>
              )}
            </For>
          </ul>
        </Group>
      </Show>
      <Show when={part.length > 0}>
        <Group title="Read in part" of={chosen} ids={ids(part)} off={off()}>
          <div class="box rows">
            <For each={part}>
              {(i) => (
                <label class="reason">
                  <Tick of={chosen} ids={[`part ${i.id}`]} off={off()} />
                  <strong>{i.name}</strong>
                  <span class="soft">{i.why}</span>
                </label>
              )}
            </For>
          </div>
        </Group>
      </Show>
      <Show when={none.length > 0}>
        <section class="group">
          <div class="group-head">
            <h2>Not read</h2>
            <span class="soft">{none.length}</span>
          </div>
          <div class="box rows">
            <For each={none}>
              {(i) => (
                <div class="reason bare">
                  <strong>{i.name}</strong>
                  <span class="soft">
                    {i.why} <code>{i.file}</code>
                  </span>
                </div>
              )}
            </For>
          </div>
        </section>
      </Show>
    </Frame>
  )
}

function Ready(props: { workspace: string; of: Reading }) {
  const { of: r } = props
  const work = useWork()
  const [open, setOpen] = createSignal(false)
  const some = r.items.filter((i) => i.state !== 'none')
  const part = r.items.filter((i) => i.state === 'part')
  const names = part.map((i) => i.name)
  const listed = names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  const design = async () => {
    const made = await post<Card>(`/workspaces/${props.workspace}/files`, { name: 'Untitled', system: r.system })
    await go(`/d/${made.id}`)
  }
  return (
    <Frame
      workspace={props.workspace}
      title="From code"
      foot={
        <>
          <p />
          <Trouble of={work} />
          <Act of={work} text="New design" now="Creating" do={design} />
          <Way class="btn main" to={`/d/${r.file}`} text="Open design system" />
        </>
      }
    >
      <div class="title">
        <h1>{r.name} is ready</h1>
        <p>
          {count(some.length, 'component')} and {count(r.values.length, 'value')}, linked to your code
        </p>
      </div>
      <ul class="pieces few">
        <For each={[...some].sort((a, b) => Number(a.state === 'part') - Number(b.state === 'part')).slice(0, 4)}>
          {(i) => (
            <li class="box piece">
              <Look html={i.html} paper={r.paper} what={`How ${i.name} looks`} />
            </li>
          )}
        </For>
      </ul>
      <div class="box rows">
        <Show when={part.length > 0}>
          <div class="note">
            <div class="words">
              <strong>
                {count(part.length, 'component')} {part.length === 1 ? 'was' : 'were'} read in part
              </strong>
              <span class="soft">
                {listed} {part.length === 1 ? 'shows its' : 'show their'} usual state.
              </span>
              <Show when={open()}>
                <ul class="reasons">
                  <For each={part}>
                    {(i) => (
                      <li>
                        <strong>{i.name}</strong> <span class="soft">{i.why}</span>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </div>
            <button
              type="button"
              class="btn"
              aria-expanded={open() ? 'true' : 'false'}
              onClick={() => setOpen(!open())}
            >
              {open() ? 'Hide' : 'Show'}
            </button>
          </div>
        </Show>
        <div class="note">
          <div class="words">
            <strong>When your code changes</strong>
            <span class="soft">Run {COMMAND} again. You see what changed and decide what to take over.</span>
          </div>
        </div>
      </div>
    </Frame>
  )
}

function Left(props: { workspace: string }) {
  return (
    <Frame workspace={props.workspace} title="From code">
      <div class="title">
        <h1>Nothing was changed</h1>
        <p>You left this without choosing anything. Run {COMMAND} again to come back to it.</p>
      </div>
    </Frame>
  )
}

const told: Record<Change['kind'], string> = { new: 'New', changed: 'Changed', gone: 'Deleted' }
const thing = (c: Change) =>
  c.what === 'component'
    ? told[c.kind]
    : `${told[c.kind]} ${{ color: 'colour', size: 'size', font: 'typeface', shadow: 'shadow' }[c.what] ?? 'value'}`

function Changes(props: Deciding) {
  const { of: r } = props
  const work = useWork()
  const off = () => work.busy() !== ''
  const chosen = useChosen(r.changes.filter((c) => c.on).map((c) => c.id))
  const day = new Date(r.was).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const side = (c: Change, text: string) => (
    <span class="side-of">
      <Show when={text} fallback={<span class="soft">None</span>}>
        <Show
          when={c.what === 'component'}
          fallback={
            <span class="one-value">
              <Show when={c.what === 'color'}>
                <Swatches values={[{ name: c.name, value: text, kind: 'color' }]} all={r.values} />
              </Show>
              <code>{text}</code>
            </span>
          }
        >
          <Look html={text} paper={r.paper} what={`How ${c.name} looks`} />
        </Show>
      </Show>
    </span>
  )
  return (
    <Frame
      workspace={props.workspace}
      title={r.name}
      foot={
        <>
          <p class="soft">
            {chosen.all().length} of {r.changes.length} selected
          </p>
          <Trouble of={work} />
          <Act of={work} what="cancel" text="Not now" now="Leaving" do={props.cancel} />
          <Act
            of={work}
            class="btn main"
            text="Update design system"
            now="Updating"
            disabled={chosen.all().length === 0}
            do={() => props.take({ changes: chosen.all() })}
          />
        </>
      }
    >
      <div class="title">
        <h1>{count(r.changes.length, 'change')} in your code</h1>
        <p>Since {day}</p>
      </div>
      <div class="box rows">
        <For each={r.changes}>
          {(c) => (
            <label class="change">
              <span class="piece-words">
                <Tick of={chosen} ids={[c.id]} off={off()} />
                <span class="words">
                  <span>
                    <strong>{c.name}</strong> <span class="soft">{thing(c)}</span>
                  </span>
                  <span class="soft">{c.about}</span>
                </span>
              </span>
              <span class="sides">
                {side(c, c.before)}
                <Icon of={ArrowRight} />
                {side(c, c.after)}
              </span>
            </label>
          )}
        </For>
      </div>
    </Frame>
  )
}
