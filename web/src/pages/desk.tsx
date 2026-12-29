import type { IconNode } from 'bloodicons/nodes'
import {
  Bot,
  Cable,
  ChartNoAxesColumn,
  CreditCard,
  LogOut,
  Palette,
  PanelLeft,
  Plus,
  Server as ServerIcon,
  Settings,
  Trash2,
  Users,
} from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch } from 'solid-js'
import { get, type Home, patch, post, type Workspace, why } from '../api'
import { askAgain, offered } from '../insights'
import { me, refresh } from '../me'
import { Wait } from '../opening'
import { go, path, prepare } from '../route'
import { Face, Icon, look, looks, menuUnder, Trouble, tellWhy, useWork } from '../ui'
import {
  DesignList,
  Doors,
  Finder,
  First,
  Hollows,
  ImportButton,
  NewDesign,
  Overview,
  Picking,
  Refusal,
  Screens,
  Trash,
  useDesigns,
} from './designs'
import { Server } from './server'
import { Agents, Models, Money, Team } from './settings'
import { Systems } from './systems'
import './desk.css'

type Tab = 'files' | 'trash' | 'systems' | 'team' | 'models' | 'agents' | 'plan' | 'server'
const tabs: Tab[] = ['files', 'trash', 'systems', 'team', 'models', 'agents', 'plan', 'server']
const settings: { id: Tab; text: string; icon: IconNode }[] = [
  { id: 'models', text: 'AI models', icon: Bot },
  { id: 'agents', text: 'MCP and keys', icon: Cable },
  { id: 'team', text: 'People', icon: Users },
  { id: 'plan', text: 'Plan and usage', icon: CreditCard },
  { id: 'server', text: 'This server', icon: ServerIcon },
]

/** On a narrow window the panel is a drawer, with the same things in it. */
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
  const [packed, setPacked] = createSignal(localStorage.getItem('panel') === 'hidden')
  /** Whether the panel is out of sight, on any window. */
  const hidden = () => (narrow() ? !open() : packed())
  const pack = (to: boolean) => {
    if (narrow()) {
      setOpen(!to)
      return
    }
    localStorage.setItem('panel', to ? 'hidden' : '')
    setPacked(to)
  }
  onSettled(() => {
    const turn = () => setNarrow(slim.matches)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    // Also a link to what is open already closes the drawer.
    const follow = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('.side a')) setOpen(false)
    }
    // What is needed next loads while somebody looks, so that Open answers at once.
    const soon = setTimeout(() => prepare('d').catch(() => undefined), 1500)
    document.addEventListener('click', follow)
    slim.addEventListener('change', turn)
    document.addEventListener('keydown', key)
    return () => {
      clearTimeout(soon)
      document.removeEventListener('click', follow)
      slim.removeEventListener('change', turn)
      document.removeEventListener('keydown', key)
    }
  })
  createEffect(path, () => {
    setOpen(false)
  })
  // Whoever selects designs needs the list.
  createEffect(
    () => designs.picks() !== undefined,
    (picking) => {
      if (picking && slim.matches) setOpen(true)
    },
  )
  const none = () => designs.cards()?.length === 0
  /** The design in the address, whose screens are shown. Without one, all designs are. */
  const chosen = createMemo(() => {
    if (tab() !== 'files') return
    return designs.cards()?.find((c) => c.id === props.file)
  })
  const [lost, setLost] = createSignal('')
  const load = () =>
    get<Home>(`/workspaces/${props.workspace}`).then(setHome, (error) => {
      if (home()) tellWhy(error)
      else setLost(why(error))
    })
  createEffect(
    () => props.workspace,
    () => {
      load()
    },
  )

  const people = useWork()
  const spaces = useWork()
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
                people.run(async () => {
                  await post('/logout')
                  location.href = '/login'
                }),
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
          if (name) spaces.run(() => patch(`/workspaces/${props.workspace}`, { name }).then(refresh), 'Renaming')
        },
      },
      {
        text: 'New workspace',
        icon: Plus,
        do: () => {
          const name = prompt('A name for the new workspace')
          if (name)
            spaces.run(async () => {
              const { id } = await post<{ id: string }>('/workspaces', { name })
              await refresh()
              await go(`/w/${id}`)
            }, 'Making a workspace')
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
      <Show when={hidden()}>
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
      <nav class={open() ? 'side open' : 'side'} aria-label="Workspace" inert={hidden()}>
        <div class="side-head">
          <button type="button" class="btn plain who" disabled={spaces.busy() !== ''} onClick={switchTo}>
            <Show when={spaces.busy()} fallback={<img src="/icon.svg" alt="" width="24" height="24" />}>
              <i class="spin" />
            </Show>
            <span>{spaces.busy() || here()?.name}</span>
          </button>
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
        </div>
        <Trouble of={spaces} />
        <Show when={!designs.picks()} fallback={<Picking of={designs} />}>
          <Finder want={want()} set={setWant} what="Search designs" />
        </Show>
        <DesignList of={designs} want={want()} chosen={chosen()?.id ?? ''} seen={!hidden()} />
        <div class="side-end">
          <Show when={designs.may()}>
            <Refusal of={designs} />
            <ImportButton of={designs} />
          </Show>
          {link('systems', 'Design systems', Palette, tab() === 'systems')}
          {link('trash', 'Trash', Trash2, tab() === 'trash')}
          {link('models', 'Settings', Settings, inSettings())}
          <button
            type="button"
            class="item account"
            disabled={people.busy() !== ''}
            onClick={account}
            aria-label={people.busy() ? 'Logging out' : `Account, look: ${look()}`}
          >
            <Show when={people.busy()} fallback={<Face name={me()?.user?.name ?? '?'} />}>
              <i class="spin" />
            </Show>
            <span>{people.busy() ? 'Logging out' : me()?.user?.name}</span>
          </button>
          <Trouble of={people} />
        </div>
      </nav>
      <main>
        <Show when={tab() === 'files' && props.file && !designs.cards()}>
          <div class="head hollow-title" aria-hidden="true">
            <span class="hollow bar" />
          </div>
          <Hollows as="shots" what="Loading the designs" lost={designs.lost()} again={designs.load} />
        </Show>
        <Show when={tab() === 'files'}>
          <Show when={none()}>
            <First of={designs} />
          </Show>
          <Show when={chosen()}>{(card) => <Screens of={designs} card={card()} />}</Show>
          <Show when={!none() && !chosen() && (designs.cards() || !props.file)}>
            <Overview of={designs} want={want()} />
          </Show>
        </Show>
        <Show when={tab() === 'trash'}>
          <Trash of={designs} />
        </Show>
        <Show when={inSettings()}>
          <header class="head">
            <h1>Settings</h1>
          </header>
          <nav class="pills" aria-label="Settings">
            <For
              each={settings.filter((t) => (t.id !== 'team' || !me()?.local) && (t.id !== 'server' || me()?.operator))}
            >
              {(t) => (
                <a href={to(t.id)} aria-current={tab() === t.id ? 'page' : undefined}>
                  <Icon of={t.icon} /> {t.id === 'plan' && !me()?.sells ? 'Usage' : t.text}
                </a>
              )}
            </For>
          </nav>
        </Show>
        <Show when={tab() !== 'files' && tab() !== 'trash' && !home()}>
          <Wait what="Loading" lost={lost()} again={load} />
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
              <Match when={tab() === 'server'}>
                <Server />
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
