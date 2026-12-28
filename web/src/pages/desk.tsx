import type { IconNode } from 'lucide'
import {
  Bot,
  Cable,
  ChartNoAxesColumn,
  CreditCard,
  LayoutGrid,
  LogOut,
  Palette,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Trash2,
  Users,
} from 'lucide'
import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch } from 'solid-js'
import { get, type Home, patch, post, type Workspace } from '../api'
import { askAgain, offered } from '../insights'
import { me, refresh } from '../me'
import { go, path } from '../route'
import { Face, Icon, look, looks, menuUnder, tellWhy } from '../ui'
import {
  DesignList,
  Doors,
  Finder,
  First,
  ImportButton,
  imports,
  NewDesign,
  Picking,
  Refusal,
  Screens,
  Trash,
  useDesigns,
} from './designs'
import { Agents, Models, Money, Team } from './settings'
import { Systems } from './systems'
import './desk.css'

type Tab = 'files' | 'trash' | 'systems' | 'team' | 'models' | 'agents' | 'plan'
const tabs: Tab[] = ['files', 'trash', 'systems', 'team', 'models', 'agents', 'plan']
const settings: { id: Tab; text: string; icon: IconNode }[] = [
  { id: 'models', text: 'AI models', icon: Bot },
  { id: 'agents', text: 'MCP and keys', icon: Cable },
  { id: 'team', text: 'People', icon: Users },
  { id: 'plan', text: 'Plan and usage', icon: CreditCard },
]

/** On a narrow window the list of designs is a page of its own, and the panel a drawer. */
const slim = matchMedia('(width < 760px)')

export function Desk(props: { workspace: string; tab: string; file: string }) {
  const [home, setHome] = createSignal<Home>()
  const here = createMemo<Workspace | undefined>(() => me()?.workspaces.find((w) => w.id === props.workspace))
  const tab = createMemo(() => tabs.find((t) => t === props.tab) ?? 'files')
  const designs = useDesigns(
    () => props.workspace,
    () => (here()?.role ?? 'viewer') !== 'viewer',
  )
  const [want, setWant] = createSignal('')
  const [narrow, setNarrow] = createSignal(slim.matches)
  const [open, setOpen] = createSignal(false)
  const [finding, setFinding] = createSignal(false)
  const [packed, setPacked] = createSignal(localStorage.getItem('panel') === 'hidden')
  const pack = (to: boolean) => {
    localStorage.setItem('panel', to ? 'hidden' : '')
    setPacked(to)
  }
  onSettled(() => {
    const turn = () => setNarrow(slim.matches)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    slim.addEventListener('change', turn)
    document.addEventListener('keydown', key)
    return () => {
      slim.removeEventListener('change', turn)
      document.removeEventListener('keydown', key)
    }
  })
  createEffect(path, () => {
    setOpen(false)
  })
  const none = () => designs.cards()?.length === 0
  /** The design whose screens are shown. A wide window has room for the last one that changed, beside the list. */
  const chosen = createMemo(() => {
    if (tab() !== 'files') return
    const all = designs.cards()
    return all?.find((c) => c.id === props.file) ?? (narrow() ? undefined : all?.[0])
  })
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

  const to = (t: Tab) => `/w/${props.workspace}/${t}`
  const inSettings = () => settings.some((t) => t.id === tab())
  const link = (t: Tab, text: string, icon: IconNode, on: boolean) => (
    <a
      class={on ? 'item on' : 'item'}
      href={t === 'files' ? `/w/${props.workspace}` : to(t)}
      aria-current={on ? 'page' : undefined}
    >
      <Icon of={icon} size={18} /> {text}
    </a>
  )

  return (
    <div class={packed() && !narrow() ? 'desk packed' : 'desk'}>
      <Show when={!narrow() && packed()}>
        <button type="button" class="btn plain icon unpack" aria-label="Show the panel" onClick={() => pack(false)}>
          <Icon of={PanelLeft} size={18} />
        </button>
      </Show>
      <Show when={narrow()}>
        <button
          type="button"
          class={open() ? 'behind open' : 'behind'}
          tabindex="-1"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      </Show>
      <nav class={open() ? 'side open' : 'side'} aria-label="Workspace" inert={narrow() ? !open() : packed()}>
        <div class="side-head">
          <button type="button" class="btn plain who" onClick={switchTo}>
            <img src="/icon.svg" alt="" width="24" height="24" />
            <span>{here()?.name}</span>
          </button>
          <Show when={!narrow()}>
            <Show when={designs.may()}>
              <button
                type="button"
                class="btn plain icon"
                aria-label="New design"
                title="New design"
                onClick={() => designs.setMaking(true)}
              >
                <Icon of={Plus} size={18} />
              </button>
            </Show>
            <button
              type="button"
              class="btn plain icon"
              aria-label="Hide the panel"
              title="Hide the panel"
              onClick={() => pack(true)}
            >
              <Icon of={PanelLeft} size={18} />
            </button>
          </Show>
        </div>
        <Show when={!narrow()} fallback={link('files', 'Designs', LayoutGrid, tab() === 'files')}>
          <Show when={!designs.picks()} fallback={<Picking of={designs} />}>
            <Finder want={want()} set={setWant} what="Search designs" />
          </Show>
          <DesignList of={designs} want={want()} chosen={chosen()?.id ?? ''} />
        </Show>
        <div class="side-end">
          <Show when={designs.may() && !narrow()}>
            <Refusal of={designs} />
            <ImportButton of={designs} />
          </Show>
          {link('systems', 'Design systems', Palette, tab() === 'systems')}
          {link('trash', 'Trash', Trash2, tab() === 'trash')}
          {link('models', 'Settings', Settings, inSettings())}
          <button type="button" class="item account" onClick={account} aria-label={`Account, look: ${look()}`}>
            <Face name={me()?.user?.name ?? '?'} />
            <span>{me()?.user?.name}</span>
          </button>
        </div>
      </nav>
      <main>
        <Show when={narrow() && !chosen()}>
          <header class="bar">
            <button type="button" class="btn plain icon" aria-label="Open the panel" onClick={() => setOpen(true)}>
              <Icon of={PanelLeft} size={20} />
            </button>
            <Show when={inSettings()}>
              <strong>Settings</strong>
            </Show>
            <Show when={tab() === 'files'}>
              <h1>Designs</h1>
              <Show when={!none()}>
                <button
                  type="button"
                  class="btn plain icon"
                  aria-label="Search"
                  aria-expanded={finding() ? 'true' : 'false'}
                  onClick={() => {
                    setWant('')
                    setFinding(!finding())
                  }}
                >
                  <Icon of={Search} size={20} />
                </button>
              </Show>
              <Show when={designs.may()}>
                <button
                  type="button"
                  class="btn main icon"
                  aria-label="New design or import"
                  disabled={designs.importing()}
                  onClick={(e) =>
                    menuUnder(e, [
                      { text: 'New design', icon: Plus, do: () => designs.setMaking(true) },
                      ...imports().map((c, i) => ({
                        ...c,
                        text: `Import ${c.text.replace('A ', 'a ')}`,
                        line: i === 0,
                      })),
                    ])
                  }
                >
                  <Show when={designs.importing()} fallback={<Icon of={Plus} size={20} />}>
                    <i class="spin" />
                  </Show>
                </button>
              </Show>
            </Show>
          </header>
        </Show>
        <Show when={tab() === 'files'}>
          <Show when={narrow() && !chosen()}>
            <Show when={finding() && !designs.picks()}>
              <Finder want={want()} set={setWant} what="Search designs" focus />
            </Show>
            <Picking of={designs} />
            <Show when={designs.importing()}>
              <p class="hint going" role="status">
                <i class="spin" /> Importing
              </p>
            </Show>
            <Refusal of={designs} />
            <Show when={!none()}>
              <DesignList of={designs} want={want()} chosen="" />
            </Show>
          </Show>
          <Show when={none()}>
            <First of={designs} />
          </Show>
          <Show when={chosen()}>{(card) => <Screens of={designs} card={card()} back={narrow()} />}</Show>
        </Show>
        <Show when={tab() === 'trash'}>
          <Trash of={designs} />
        </Show>
        <Show when={inSettings()}>
          <nav class="pills" aria-label="Settings">
            <For each={settings.filter((t) => t.id !== 'team' || !me()?.local)}>
              {(t) => (
                <a href={to(t.id)} aria-current={tab() === t.id ? 'page' : undefined}>
                  <Icon of={t.icon} /> {t.id === 'plan' && !me()?.sells ? 'Usage' : t.text}
                </a>
              )}
            </For>
          </nav>
        </Show>
        <Show when={home()}>
          {(h) => (
            <Switch>
              <Match when={tab() === 'team'}>
                <Team home={h()} load={load} />
              </Match>
              <Match when={tab() === 'models'}>
                <Models home={h()} />
              </Match>
              <Match when={tab() === 'agents'}>
                <Agents home={h()} />
              </Match>
              <Match when={tab() === 'systems'}>
                <Systems home={h()} />
              </Match>
              <Match when={tab() === 'plan'}>
                <Money home={h()} />
              </Match>
            </Switch>
          )}
        </Show>
      </main>
      <Doors of={designs} />
      <Show when={designs.making() && home()}>
        {(h) => <NewDesign home={h()} close={() => designs.setMaking(false)} />}
      </Show>
    </div>
  )
}
