import type { IconNode } from 'lucide'
import {
  Bot,
  Cable,
  ChartNoAxesColumn,
  CreditCard,
  Ellipsis,
  LayoutGrid,
  LogOut,
  Palette,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide'
import { createEffect, createMemo, createSignal, For, Match, Show, Switch } from 'solid-js'
import { ago, type Card, get, type Home, patch, post, remove, type Skill, type Workspace } from '../api'
import { askAgain, offered } from '../insights'
import { me, refresh } from '../me'
import { go } from '../route'
import { Face, Icon, look, looks, menuUnder, openMenu, Sheet, tell, tellWhy } from '../ui'
import { figmaName, letWait, looksRight } from '../waiting'
import { Agents, Models, Money, Team } from './settings'
import { Systems } from './systems'
import './desk.css'

type Tab = 'files' | 'trash' | 'systems' | 'team' | 'models' | 'agents' | 'plan'
const tabs: { id: Tab; text: string; icon: IconNode }[] = [
  { id: 'files', text: 'Designs', icon: LayoutGrid },
  { id: 'systems', text: 'Design systems', icon: Palette },
  { id: 'models', text: 'AI models', icon: Bot },
  { id: 'agents', text: 'MCP and keys', icon: Cable },
  { id: 'team', text: 'People', icon: Users },
  { id: 'plan', text: 'Plan and usage', icon: CreditCard },
  { id: 'trash', text: 'Trash', icon: Trash2 },
]

export function Desk(props: { workspace: string; tab: string }) {
  const [home, setHome] = createSignal<Home>()
  const here = createMemo<Workspace | undefined>(() => me()?.workspaces.find((w) => w.id === props.workspace))
  const tab = createMemo(() => tabs.find((t) => t.id === props.tab) ?? tabs[0])
  const load = () => get<Home>(`/workspaces/${props.workspace}`).then(setHome, tellWhy)
  createEffect(
    () => props.workspace,
    () => {
      load()
    },
  )

  const account = (e: { currentTarget: Element }) =>
    menuUnder(e, [
      ...looks(),
      ...(offered() ? [{ text: 'Analytics', icon: ChartNoAxesColumn, line: true, do: askAgain }] : []),
      ...(me()?.local
        ? []
        : [
            {
              text: 'Log out',
              icon: LogOut,
              line: true,
              do: () =>
                post('/logout').then(() => {
                  location.href = '/login'
                }, tellWhy),
            },
          ]),
    ])
  const switchTo = (e: { currentTarget: Element }) =>
    menuUnder(e, [
      ...(me()?.workspaces ?? []).map((w) => ({ text: w.name, do: () => go(`/w/${w.id}`) })),
      {
        text: 'Rename this workspace',
        line: true,
        do: () => {
          const name = prompt('The name of the workspace', here()?.name)
          if (name) patch(`/workspaces/${props.workspace}`, { name }).then(refresh, tellWhy)
        },
      },
      {
        text: 'New workspace',
        icon: Plus,
        do: () => {
          const name = prompt('A name for the new workspace')
          if (name)
            post<{ id: string }>('/workspaces', { name }).then(async ({ id }) => {
              await refresh()
              go(`/w/${id}`)
            }, tellWhy)
        },
      },
    ])

  return (
    <div class="desk">
      <nav class="side" aria-label="Workspace">
        <button type="button" class="btn plain who" onClick={switchTo}>
          <img src="/icon.svg" alt="" width="28" height="28" />
          <span>{here()?.name}</span>
        </button>
        <For each={tabs.filter((t) => t.id !== 'team' || !me()?.local)}>
          {(t) => (
            <a
              href={`/w/${props.workspace}${t.id === 'files' ? '' : `/${t.id}`}`}
              class={tab()?.id === t.id ? 'on' : ''}
            >
              <Icon of={t.icon} /> {t.id === 'plan' && !me()?.sells ? 'Usage' : t.text}
            </a>
          )}
        </For>
        <button type="button" class="btn plain who push-down" onClick={account} aria-label={`Account, look: ${look()}`}>
          <Face name={me()?.user?.name ?? '?'} />
          <span>{me()?.user?.name}</span>
        </button>
      </nav>
      <main>
        <Show when={home()}>
          {(h) => (
            <Switch>
              <Match when={tab()?.id === 'files' || tab()?.id === 'trash'}>
                <Files home={h()} trashed={tab()?.id === 'trash'} />
              </Match>
              <Match when={tab()?.id === 'team'}>
                <Team home={h()} load={load} />
              </Match>
              <Match when={tab()?.id === 'models'}>
                <Models home={h()} />
              </Match>
              <Match when={tab()?.id === 'agents'}>
                <Agents home={h()} />
              </Match>
              <Match when={tab()?.id === 'systems'}>
                <Systems home={h()} />
              </Match>
              <Match when={tab()?.id === 'plan'}>
                <Money home={h()} />
              </Match>
            </Switch>
          )}
        </Show>
      </main>
    </div>
  )
}

function Files(props: { home: Home; trashed: boolean }) {
  const [cards, setCards] = createSignal<Card[]>()
  const [want, setWant] = createSignal('')
  const [making, setMaking] = createSignal(false)
  const base = () => `/workspaces/${props.home.id}`
  const load = () => get<Card[]>(`${base()}/files${props.trashed ? '?trashed=1' : ''}`).then(setCards, tellWhy)
  createEffect(
    () => [props.home.id, props.trashed],
    () => {
      setCards(undefined)
      load()
    },
  )
  const shown = createMemo(() => cards()?.filter((c) => c.name.toLowerCase().includes(want().toLowerCase())))
  const may = () => props.home.role !== 'viewer'
  const none = () => !props.trashed && cards()?.length === 0
  const after = (work: Promise<unknown>, said?: string) =>
    work.then(() => {
      if (said) tell(said)
      return load()
    }, tellWhy)

  let figma: HTMLInputElement | undefined
  /** Makes a design for a Figma file. It asks which pages to take when it is open. */
  const bring = async (file: File) => {
    if (!(await looksRight(file)))
      return tell('This is not a Figma file. In Figma, choose “Save local copy” in the File menu to get one.')
    return post<Card>(`${base()}/files`, { name: figmaName(file), system: '' }).then((card) => {
      letWait(card.id, file)
      go(`/d/${card.id}`)
    }, tellWhy)
  }

  const items = (c: Card) =>
    props.trashed
      ? [
          { text: 'Take out of the trash', do: () => after(post(`/files/${c.id}/restore`)) },
          {
            text: 'Delete for good',
            danger: true,
            do: () => {
              if (confirm(`Delete “${c.name}” for good? Nobody can bring it back.`)) after(remove(`/files/${c.id}`))
            },
          },
        ]
      : [
          { text: 'Open', do: () => go(`/d/${c.id}`) },
          {
            text: 'Rename',
            do: () => {
              const name = prompt('The name of the design', c.name)
              if (name) after(patch(`/files/${c.id}`, { name }))
            },
          },
          { text: 'Make a copy', do: () => after(post(`${base()}/files`, { name: `${c.name} copy`, from: c.id })) },
          {
            text: 'Move to the trash',
            danger: true,
            line: true,
            do: () => after(post(`/files/${c.id}/trash`), 'It is in the trash.'),
          },
        ]

  return (
    <>
      <header class="head">
        <h1>{props.trashed ? 'Trash' : 'Designs'}</h1>
        <Show when={!none()}>
          <label class="search">
            <Icon of={Search} size={15} />
            <input
              placeholder="Search"
              aria-label="Search designs"
              value={want()}
              onInput={(e) => setWant(e.currentTarget.value)}
            />
          </label>
        </Show>
        <Show when={!props.trashed && may()}>
          <button type="button" class="btn plain" onClick={() => figma?.click()}>
            Import from Figma
          </button>
          <input
            ref={figma}
            type="file"
            hidden
            accept=".fig,.zip"
            aria-label="Figma file"
            onChange={(e) => {
              const [file] = e.currentTarget.files ?? []
              e.currentTarget.value = ''
              if (file) bring(file)
            }}
          />
        </Show>
        <Show when={!props.trashed && may() && !none()}>
          <button type="button" class="btn main" onClick={() => setMaking(true)}>
            <Icon of={Plus} /> New design
          </button>
        </Show>
      </header>
      <Show when={none()}>
        <div class="first">
          <h2>Start your first design</h2>
          <p class="hint">Draw it by hand, paste HTML, or ask an AI model. It all lands on the same canvas.</p>
          <Show when={may()}>
            <button type="button" class="btn main large" onClick={() => setMaking(true)}>
              <Icon of={Plus} /> New design
            </button>
          </Show>
          <a href={`/w/${props.home.id}/models`}>Connect an AI model</a>
        </div>
      </Show>
      <Show when={shown()?.length === 0 && !none()}>
        <div class="empty">
          <p>{props.trashed ? 'The trash is empty.' : want() ? `No design has “${want()}” in its name.` : ''}</p>
        </div>
      </Show>
      <ul class="cards">
        <For each={shown()}>
          {(c) => (
            <li
              onContextMenu={(e) => {
                e.preventDefault()
                openMenu(e.clientX, e.clientY, items(c))
              }}
            >
              <a href={props.trashed ? undefined : `/d/${c.id}`} class="cover" aria-label={c.name}>
                <Cover id={c.id} />
              </a>
              <div class="row">
                <div class="name">
                  <strong>{c.name}</strong>
                  <span class="hint">
                    {c.trashed ? `Thrown away ${ago(c.trashed)}` : `Changed ${ago(c.updated)}`}
                    {c.share ? ' · shared' : ''}
                  </span>
                </div>
                <Show when={may()}>
                  <button
                    type="button"
                    class="btn plain icon small push"
                    aria-label={`More for ${c.name}`}
                    onClick={(e) => menuUnder(e, items(c))}
                  >
                    <Icon of={Ellipsis} />
                  </button>
                </Show>
              </div>
            </li>
          )}
        </For>
      </ul>
      <Show when={making()}>
        <NewDesign home={props.home} close={() => setMaking(false)} />
      </Show>
    </>
  )
}

/** The first frame of a design, drawn small. It has no scripts, and loads only when it comes into view. */
function Cover(props: { id: string }) {
  const fit = (frame: HTMLIFrameElement) => {
    frame.addEventListener('load', () => {
      const box = frame.parentElement?.getBoundingClientRect()
      if (box) frame.style.scale = String(box.width / 1280)
      frame.style.opacity = '1'
    })
  }
  return (
    <iframe
      ref={fit}
      src={`/api/files/${props.id}/thumb`}
      loading="lazy"
      tabindex="-1"
      title="Preview"
      aria-hidden="true"
    />
  )
}

function NewDesign(props: { home: Home; close: () => void }) {
  const [looks, setLooks] = createSignal<Skill[]>([])
  get<Skill[]>(`/workspaces/${props.home.id}/skills`).then(
    (all) => setLooks(all.filter((k) => k.kind === 'look')),
    tellWhy,
  )
  const groups = () => [...new Set(looks().map((k) => k.group))]
  const make = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    post<Card>(`/workspaces/${props.home.id}/files`, {
      name: String(form.get('name')),
      system: String(form.get('system') ?? ''),
    }).then((card) => go(`/d/${card.id}`), tellWhy)
  }
  return (
    <Sheet title="New design" close={props.close}>
      <form class="stack" onSubmit={make}>
        <label class="label">
          Name
          <input class="input" name="name" value="Untitled" autofocus onFocus={(e) => e.currentTarget.select()} />
        </label>
        <label class="label">
          Look
          <select class="input" name="system">
            <option value="">Choose later</option>
            <For each={groups()}>
              {(group) => (
                <optgroup label={group === 'Yours' ? 'Your design systems' : group}>
                  <For each={looks().filter((k) => k.group === group)}>
                    {(k) => (
                      <option value={k.id}>
                        {k.name}: {k.about}
                      </option>
                    )}
                  </For>
                </optgroup>
              )}
            </For>
          </select>
        </label>
        <div class="row">
          <button type="submit" class="btn main push">
            Create
          </button>
        </div>
      </form>
    </Sheet>
  )
}
