import { ArrowLeft, Check, Ellipsis, Import, Pencil, Play as PlayIcon, Plus, Search } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { ago, type Card, get, type Home, patch, post, remove, type Skill, why } from '../api'
import { isDesignFile, openDesigns, saveDesigns } from '../bundle'
import type { Screen } from '../editor/engine'
import { Wait } from '../opening'
import { go, leaving } from '../route'
import { Act, type Choice, Doing, Icon, menuUnder, openMenu, Sheet, Trouble, tell, tellWhy, useWork, Way } from '../ui'
import { figmaName, letWait } from '../waiting'
import { sourceOf, webName } from '../webfile'

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** How many designs from before the count of screens get one when somebody sees the list. */
const MOST_COUNTED = 30

/** The designs of a workspace and what somebody does with them. The panel and the page beside it share one of these. */
export function useDesigns(space: () => string, may: () => boolean) {
  const [cards, setCards] = createSignal<Card[]>()
  const base = () => `/workspaces/${space()}`
  /** Why there is no list yet. */
  const [lost, setLost] = createSignal('')
  const load = () =>
    get<Card[]>(`${base()}/files`).then(setCards, (error) => {
      if (cards()) tellWhy(error)
      else setLost(why(error))
    })
  /** A design that nobody has opened for long gets its number of screens now. The server keeps it from then on. */
  const count = async () => {
    const old = (cards() ?? []).filter((c) => c.screens < 0).slice(0, MOST_COUNTED)
    for (const c of old) await get(`/files/${c.id}/screens`).catch(() => undefined)
    if (old.length > 0) await load()
  }
  createEffect(space, () => {
    setCards(undefined)
    setLost('')
    load().then(count)
  })
  // An agent may have drawn while somebody was elsewhere.
  onSettled(() => {
    const seen = () => {
      if (!document.hidden) load()
    }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  })
  /** What happens to a design right now, and what did not work, by its id. Both show at its name. */
  const [doing, setDoing] = createSignal<Record<string, string>>({})
  const [wrong, setWrong] = createSignal<Record<string, string>>({})
  const after = async (id: string, what: string, work: () => Promise<unknown>, said?: string) => {
    if (doing()[id]) return
    setWrong((all) => ({ ...all, [id]: '' }))
    setDoing((all) => ({ ...all, [id]: what }))
    try {
      await work()
      await load()
      if (said) tell(said)
    } catch (error) {
      setWrong((all) => ({ ...all, [id]: why(error) }))
    }
    setDoing((all) => ({ ...all, [id]: '' }))
  }

  const [making, setMaking] = createSignal(false)
  const [importing, setImporting] = createSignal(false)
  const [refused, setRefused] = createSignal('')
  /** Makes a design for a Figma file or for web pages. It asks which of them to take when it is open. */
  const bringPages = async (file: File) => {
    const source = await sourceOf(file)
    if (!source)
      throw new Error(
        /\.fig$/i.test(file.name)
          ? 'This is not a Figma file. In Figma, choose “Save local copy” in the File menu to get one.'
          : 'There is no design in this file. It can be a blooddesign file, a Figma file, or HTML, also in a ZIP.',
      )
    return post<Card>(`${base()}/files`, { name: source === 'web' ? webName(file) : figmaName(file), system: '' }).then(
      (card) => {
        letWait(card.id, file)
        return go(`/d/${card.id}`)
      },
    )
  }
  /** Takes a file of either kind: what is in it tells which. */
  const bring = async (file: File) => {
    if (importing()) return
    setRefused('')
    setImporting(true)
    try {
      if (await isDesignFile(file)) {
        await openDesigns(space(), file)
        await load()
      } else await bringPages(file)
    } catch (error) {
      setRefused(why(error))
    }
    setImporting(false)
  }

  /** The designs that somebody chooses to export together. */
  const [picks, setPicks] = createSignal<string[]>()
  const [saving, setSaving] = createSignal<string[]>([])
  /** Why an export did not work, for one design at its name and for several next to the button. */
  const [failed, setFailed] = createSignal<{ ids: string[]; text: string }>()
  const save = async (ids: string[]) => {
    if (saving().length > 0) return
    setFailed(undefined)
    setSaving(ids)
    try {
      await saveDesigns(space(), ids)
      setPicks(undefined)
    } catch (error) {
      setFailed({ ids, text: why(error) })
    }
    setSaving([])
  }
  const pick = (id: string) =>
    setPicks((all) => (all?.includes(id) ? all.filter((p) => p !== id) : [...(all ?? []), id]))
  const startPicking = (id: string) => {
    setFailed(undefined)
    setPicks([id])
  }
  const stopPicking = () => {
    setPicks(undefined)
    setFailed(undefined)
  }

  const items = (c: Card): Choice[] => [
    { text: 'Open', do: () => go(`/d/${c.id}`) },
    { text: 'Play', do: () => go(`/d/${c.id}?play`) },
    ...(may()
      ? [
          {
            text: 'Rename',
            line: true,
            do: () => {
              const name = prompt('The name of the design', c.name)
              if (name) after(c.id, 'Renaming', () => patch(`/files/${c.id}`, { name }))
            },
          },
          {
            text: 'Make a copy',
            do: () => after(c.id, 'Copying', () => post(`${base()}/files`, { name: `${c.name} copy`, from: c.id })),
          },
          { text: 'Export', do: () => save([c.id]) },
          { text: 'Select', do: () => startPicking(c.id) },
          {
            text: 'Move to the trash',
            danger: true,
            line: true,
            do: () => after(c.id, 'Moving to the trash', () => post(`/files/${c.id}/trash`), 'It is in the trash.'),
          },
        ]
      : []),
  ]
  /** What goes on with a design, in words, or nothing. */
  const busy = (c: Card) =>
    leaving().startsWith(`/d/${c.id}`)
      ? 'Opening'
      : !picks() && saving()[0] === c.id
        ? 'Exporting'
        : (doing()[c.id] ?? '')
  const trouble = (c: Card) => (!picks() && failed()?.ids[0] === c.id && failed()?.text) || wrong()[c.id] || ''
  return {
    space,
    may,
    busy,
    trouble,
    cards,
    lost,
    load,
    making,
    setMaking,
    importing,
    refused,
    bring,
    picks,
    pick,
    stopPicking,
    saving,
    failed,
    save,
    items,
  }
}
export type Designs = ReturnType<typeof useDesigns>

/** The fields that ask for a file, and the page as a place to drop one. They are there once, whatever is open. */
export function Doors(props: { of: Designs }) {
  const d = props.of
  const chosen = (e: { currentTarget: HTMLInputElement }) => {
    const [file] = e.currentTarget.files ?? []
    e.currentTarget.value = ''
    if (file) d.bring(file)
  }
  /** Whether files hang over the page. Each element that they enter tells, and each that they leave. */
  const [over, setOver] = createSignal(false)
  onSettled(() => {
    let depth = 0
    const has = (e: DragEvent) => d.may() && e.dataTransfer?.types.includes('Files')
    const heard = {
      dragenter: (e: DragEvent) => {
        if (has(e)) setOver(++depth > 0)
      },
      dragleave: (e: DragEvent) => {
        if (has(e)) setOver(--depth > 0)
      },
      dragover: (e: DragEvent) => {
        if (has(e)) e.preventDefault()
      },
      drop: (e: DragEvent) => {
        if (!has(e)) return
        e.preventDefault()
        depth = 0
        setOver(false)
        const [file] = e.dataTransfer?.files ?? []
        if (file) d.bring(file)
      },
    }
    const all = Object.entries(heard) as [string, EventListener][]
    for (const [name, hear] of all) document.addEventListener(name, hear)
    return () => {
      for (const [name, hear] of all) document.removeEventListener(name, hear)
    }
  })
  return (
    <>
      <input id="design-file" type="file" hidden aria-label="Design file" onChange={chosen} />
      <input id="figma-file" type="file" hidden accept=".fig,.zip" aria-label="Figma file" onChange={chosen} />
      <input id="web-file" type="file" hidden accept=".html,.htm,.zip" aria-label="HTML file" onChange={chosen} />
      <Show when={over()}>
        <div class="drop-here">
          <p>Drop a blooddesign, Figma or HTML file to import it</p>
        </div>
      </Show>
    </>
  )
}

/** What can be imported. */
export const imports = (): Choice[] => [
  { text: 'A blooddesign file', do: () => document.getElementById('design-file')?.click() },
  { text: 'A Figma file (.fig)', do: () => document.getElementById('figma-file')?.click() },
  { text: 'HTML, also from Claude Design (.html, .zip)', do: () => document.getElementById('web-file')?.click() },
]

export function ImportButton(props: { of: Designs }) {
  return (
    <button type="button" class="item" disabled={props.of.importing()} onClick={(e) => menuUnder(e, imports())}>
      <Doing busy={props.of.importing()} text="Import" now="Importing" icon={Import} />
    </button>
  )
}

/** Why an import did not work. */
export function Refusal(props: { of: Designs }) {
  return (
    <Show when={props.of.refused()}>
      <p class="trouble" role="alert">
        {props.of.refused()}
      </p>
    </Show>
  )
}

export function Finder(props: { want: string; set: (to: string) => void; what: string }) {
  return (
    <label class="search">
      <Icon of={Search} size={18} />
      <input
        type="search"
        placeholder={props.what}
        aria-label={props.what}
        value={props.want}
        onInput={(e) => props.set(e.currentTarget.value)}
      />
    </label>
  )
}

/** The day of a design in the list. */
const dayOf = (at: number): 'Today' | 'Yesterday' | 'Earlier' => {
  const start = new Date().setHours(0, 0, 0, 0)
  return at >= start ? 'Today' : at >= new Date(start).setDate(new Date(start).getDate() - 1) ? 'Yesterday' : 'Earlier'
}

/** When a design changed, short enough for the list. */
const when = (at: number) =>
  ({ Today: ago(at), Yesterday: 'yesterday', Earlier: undefined })[dayOf(at)] ??
  new Date(at).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  })

/** What is said about a design below its name: what goes on, what went wrong, or its screens and its last change. */
function About(props: { of: Designs; card: Card }) {
  const said = () =>
    [
      props.card.screens >= 0 ? many(props.card.screens, 'screen') : '',
      when(props.card.updated),
      props.card.share ? 'shared' : '',
    ]
      .filter(Boolean)
      .join(', ')
  return (
    <Show
      when={props.of.busy(props.card)}
      fallback={
        <Show when={props.of.trouble(props.card)} fallback={<span class="hint">{said()}</span>}>
          <span class="wrong" role="alert">
            {props.of.trouble(props.card)}
          </span>
        </Show>
      }
    >
      <span class="hint going" role="status">
        <i class="spin" /> {props.of.busy(props.card)}
      </span>
    </Show>
  )
}

/** The shape of a list while it loads, or why it did not and a way to try again. `many` is how long it will be, if that is known. */
export function Hollows(props: {
  as: 'cards' | 'shots'
  what: string
  lost: string
  again: () => unknown
  many?: number
}) {
  const places = () => Array.from({ length: (props.many ?? -1) < 0 ? 6 : Math.min(props.many ?? 0, 12) }, (_, i) => i)
  return (
    <Show when={!props.lost} fallback={<Wait what={props.what} lost={props.lost} again={props.again} />}>
      <div role="status" aria-label={props.what}>
        <ul class={props.as} aria-hidden="true">
          <For each={places()}>
            {() => (
              <li>
                <span class={props.as === 'cards' ? 'cover hollow' : 'shot hollow'} />
                <span class="hollow bar" />
                <Show when={props.as === 'cards'}>
                  <span class="hollow bar short" />
                </Show>
              </li>
            )}
          </For>
        </ul>
      </div>
    </Show>
  )
}

/** All designs, each with its first screen. A click shows the screens of one. */
export function Overview(props: { of: Designs; want: string }) {
  const shown = createMemo(() =>
    props.of.cards()?.filter((c) => c.name.toLowerCase().includes(props.want.toLowerCase())),
  )
  return (
    <>
      <header class="head">
        <h1>Designs</h1>
      </header>
      <Show when={!props.of.cards()}>
        <Hollows as="cards" what="Loading the designs" lost={props.of.lost()} again={props.of.load} />
      </Show>
      <Show when={props.want && shown()?.length === 0}>
        <p class="hint">No design has “{props.want}” in its name.</p>
      </Show>
      <ul class="cards">
        <For each={shown()} keyed={(c) => c.id}>
          {(c) => (
            <li
              onContextMenu={(e) => {
                e.preventDefault()
                openMenu(e.clientX, e.clientY, props.of.items(c()))
              }}
            >
              <a href={`/w/${props.of.space()}/files/${c().id}`} aria-label={c().name}>
                <span class="cover">
                  <Cover card={c()} />
                </span>
              </a>
              <div class="row">
                <div class="name">
                  <strong>{c().name}</strong>
                  <About of={props.of} card={c()} />
                </div>
                <button
                  type="button"
                  class="btn plain icon small push"
                  aria-label={`More for ${c().name}`}
                  disabled={props.of.busy(c()) !== ''}
                  onClick={(e) => menuUnder(e, props.of.items(c()))}
                >
                  <Icon of={Ellipsis} />
                </button>
              </div>
            </li>
          )}
        </For>
      </ul>
    </>
  )
}

/** The designs by the day of their last change, in the panel. `seen` says if the panel is open: a closed one loads no covers. */
export function DesignList(props: { of: Designs; want: string; chosen: string; seen: boolean }) {
  const d = props.of
  const shown = createMemo(() => d.cards()?.filter((c) => c.name.toLowerCase().includes(props.want.toLowerCase())))
  const days = createMemo(() =>
    ['Today', 'Yesterday', 'Earlier']
      .map((day) => ({ day, cards: (shown() ?? []).filter((c) => dayOf(c.updated) === day) }))
      .filter((g) => g.cards.length > 0),
  )
  const inside = (c: Card) => (
    <>
      <span class="mini">
        <Show when={props.seen}>
          <Cover card={c} />
        </Show>
      </span>
      <span class="name">
        <strong>{c.name}</strong>
        <About of={d} card={c} />
      </span>
    </>
  )
  return (
    <div class="designs">
      <Show when={!d.cards()}>
        <Show when={!d.lost()} fallback={<p class="hint">{d.lost()}</p>}>
          <ul aria-hidden="true">
            <For each={[1, 2, 3, 4]}>
              {() => (
                <li class="hollow-line">
                  <span class="mini hollow" />
                  <span class="name">
                    <span class="hollow bar" />
                    <span class="hollow bar short" />
                  </span>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
      <Show when={props.want && shown()?.length === 0}>
        <p class="hint">No design has “{props.want}” in its name.</p>
      </Show>
      <For each={days()} keyed={(g) => g.day}>
        {(group) => (
          <section>
            <h2>
              {group().day} <span>{group().cards.length}</span>
            </h2>
            <ul>
              <For each={group().cards} keyed={(c) => c.id}>
                {(c) => (
                  <li
                    class={props.chosen === c().id && !d.picks() ? 'on' : ''}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      if (!d.picks()) openMenu(e.clientX, e.clientY, d.items(c()))
                    }}
                  >
                    <Show
                      when={d.picks()}
                      fallback={
                        <>
                          <a
                            href={`/w/${d.space()}/files/${c().id}`}
                            aria-current={props.chosen === c().id ? 'true' : undefined}
                            onDblClick={() => go(`/d/${c().id}`)}
                          >
                            {inside(c())}
                          </a>
                          <button
                            type="button"
                            class="btn plain icon small more"
                            aria-label={`More for ${c().name}`}
                            onClick={(e) => menuUnder(e, d.items(c()))}
                          >
                            <Icon of={Ellipsis} />
                          </button>
                        </>
                      }
                    >
                      {(all) => (
                        <button
                          type="button"
                          class="pick"
                          aria-label={c().name}
                          aria-pressed={all().includes(c().id) ? 'true' : 'false'}
                          disabled={d.saving().length > 0}
                          onClick={() => d.pick(c().id)}
                        >
                          {inside(c())}
                          <span class="tick">
                            <Icon of={Check} size={14} />
                          </span>
                        </button>
                      )}
                    </Show>
                  </li>
                )}
              </For>
            </ul>
          </section>
        )}
      </For>
    </div>
  )
}

/** Exports the designs that somebody selected. */
export function Picking(props: { of: Designs }) {
  const d = props.of
  return (
    <Show when={d.picks()}>
      {(all) => (
        <div class="picking">
          <strong>{all().length} selected</strong>
          <button type="button" class="btn" disabled={d.saving().length > 0} onClick={d.stopPicking}>
            Cancel
          </button>
          <button
            type="button"
            class="btn main"
            disabled={all().length === 0 || d.saving().length > 0}
            onClick={() => d.save(all())}
          >
            <Doing busy={d.saving().length > 0} text="Export as one file" now="Exporting" />
          </button>
          <Show when={d.failed()}>
            {(wrong) => (
              <span class="wrong" role="alert">
                {wrong().text}
              </span>
            )}
          </Show>
        </div>
      )}
    </Show>
  )
}

type Inside = { file: string; seq: number; pages: { id: string; name: string }[]; screens: Screen[] }

/** From so many screens on there is a field to find one. */
const MANY = 12

/** All screens of a design. Each opens the editor at its place. */
export function Screens(props: { of: Designs; card: Card }) {
  /** What goes on here besides opening it, which Play, Open and each screen say themselves. */
  const busy = () => (props.of.busy(props.card) === 'Opening' ? '' : props.of.busy(props.card))
  const [inside, setInside] = createSignal<Inside>()
  const [trouble, setTrouble] = createSignal('')
  const [page, setPage] = createSignal('')
  const [want, setWant] = createSignal('')
  const file = createMemo(() => props.card.id)
  let load = () => Promise.resolve()
  // The list loads again when somebody comes back, and with a later change come other screens.
  createEffect(
    () => [file(), props.card.updated, props.card.screens] as const,
    ([id]) => {
      if (inside()?.file !== id) {
        setTrouble('')
        setInside(undefined)
        setPage('')
        setWant('')
      }
      let gone = false
      load = () =>
        get<Omit<Inside, 'file'>>(`/files/${id}/screens`).then(
          (got) => {
            if (!gone) setInside({ file: id, ...got })
          },
          (error) => {
            if (!gone) setTrouble(why(error))
          },
        )
      load()
      return () => {
        gone = true
      }
    },
  )
  const pages = createMemo(() =>
    (inside()?.pages ?? [])
      .map((p) => ({ ...p, count: (inside()?.screens ?? []).filter((s) => s.page === p.id).length }))
      .filter((p) => p.count > 0),
  )
  const shown = createMemo(() =>
    (inside()?.screens ?? []).filter(
      (s) => (page() === '' || s.page === page()) && s.title.toLowerCase().includes(want().toLowerCase()),
    ),
  )
  const [wide, setWide] = createSignal(0)
  const measure = (el: HTMLElement) => {
    const size = new ResizeObserver(() => {
      const first = el.querySelector('.shot')
      if (first) setWide(first.clientWidth)
    })
    size.observe(el)
  }
  return (
    <>
      <header class="head">
        <a class="btn plain icon" href={`/w/${props.of.space()}`} aria-label="All designs" title="All designs">
          <Icon of={ArrowLeft} size={18} />
        </a>
        <h1>{props.card.name}</h1>
        <button
          type="button"
          class="btn plain icon"
          aria-label="More for this design"
          disabled={busy() !== ''}
          onClick={(e) => menuUnder(e, props.of.items(props.card))}
        >
          <Show when={busy()} fallback={<Icon of={Ellipsis} size={18} />}>
            <i class="spin" />
          </Show>
        </button>
        <div class="acts-of">
          <Way to={`/d/${props.card.id}?play`} icon={PlayIcon} text="Play" />
          <Way class="btn main" to={`/d/${props.card.id}`} icon={Pencil} text="Open" />
        </div>
      </header>
      <Show when={props.of.trouble(props.card)}>
        <p class="trouble" role="alert">
          {props.of.trouble(props.card)}
        </p>
      </Show>
      <Show when={pages().length > 1 || (inside()?.screens.length ?? 0) > MANY}>
        <div class="sorts">
          <Show when={pages().length > 1}>
            <div class="pills">
              <For each={[{ id: '', name: 'All', count: inside()?.screens.length ?? 0 }, ...pages()]}>
                {(p) => (
                  <button type="button" aria-pressed={page() === p.id ? 'true' : 'false'} onClick={() => setPage(p.id)}>
                    {p.name} <span>{p.count}</span>
                  </button>
                )}
              </For>
            </div>
          </Show>
          <Show when={(inside()?.screens.length ?? 0) > MANY}>
            <Finder want={want()} set={setWant} what="Find a screen" />
          </Show>
        </div>
      </Show>
      <Show when={!inside()}>
        <Hollows
          as="shots"
          what="Loading the screens"
          many={props.card.screens}
          lost={trouble()}
          again={() => load()}
        />
      </Show>
      <Show when={inside()?.screens.length === 0}>
        <div class="empty">
          <p>This design has no screens yet. Open it and draw a frame, or let your agent draw one.</p>
        </div>
      </Show>
      <Show when={want() && shown().length === 0}>
        <p class="hint">No screen has “{want()}” in its name.</p>
      </Show>
      <ul class="shots" ref={measure}>
        <For each={shown()}>
          {(s) => (
            <li>
              <a href={`/d/${file()}?node=${s.id}`}>
                <span class="shot-box">
                  <Shot file={file()} seq={inside()?.seq ?? 0} screen={s} wide={wide()} />
                  <Show when={leaving() === `/d/${file()}?node=${s.id}`}>
                    <span class="going-there" role="status">
                      <i class="spin" /> Opening
                    </span>
                  </Show>
                </span>
                <span class="title">{s.title}</span>
              </a>
            </li>
          )}
        </For>
      </ul>
    </>
  )
}

/** Up to this width a frame is a phone. It is shown whole, and any other from its top at the full width. */
const PHONE = 600
/** How high a phone is for its width. A longer frame is cut there. */
const TALL = 2.17
const EDGE = 12

/** One screen, drawn small. It is there only while it is near the window, because a design can have hundreds. */
function Shot(props: { file: string; seq: number; screen: Screen; wide: number }) {
  const [near, setNear] = createSignal(false)
  const [here, setHere] = createSignal(false)
  const watch = (el: HTMLElement) => {
    const seen = new IntersectionObserver(
      (all) => {
        const now = all.at(-1)?.isIntersecting ?? false
        setNear(now)
        // Out of sight it goes away, and loads again later.
        if (!now) setHere(false)
      },
      { rootMargin: '500px' },
    )
    seen.observe(el)
  }
  const place = () => {
    const w = props.screen.w || 1280
    const high = (props.wide * 10) / 16
    if (w <= PHONE) {
      const h = Math.min(props.screen.h || w * TALL, w * TALL)
      const scale = Math.min((high - 2 * EDGE) / h, (props.wide - 2 * EDGE) / w)
      return { w, h, scale, x: (props.wide - w * scale) / 2, y: (high - h * scale) / 2 }
    }
    const scale = props.wide / w
    return { w, h: high / scale, scale, x: 0, y: 0 }
  }
  return (
    <span class={here() ? 'shot' : 'shot hollow'} ref={watch}>
      <Show when={near() && props.wide > 0}>
        <iframe
          src={`/api/files/${props.file}/thumb?node=${encodeURIComponent(props.screen.id)}&at=${props.seq}`}
          style={{
            width: `${place().w}px`,
            height: `${place().h}px`,
            transform: `translate(${place().x}px, ${place().y}px) scale(${place().scale})`,
            opacity: here() ? '1' : '0',
          }}
          onLoad={() => setHere(true)}
          scrolling="no"
          tabindex="-1"
          title="Preview"
          aria-hidden="true"
        />
      </Show>
    </span>
  )
}

/** Designs that were thrown away. */
export function Trash(props: { of: Designs }) {
  const [cards, setCards] = createSignal<Card[]>()
  const [lost, setLost] = createSignal('')
  const load = () =>
    get<Card[]>(`/workspaces/${props.of.space()}/files?trashed=1`).then(setCards, (error) => {
      if (cards()) tellWhy(error)
      else setLost(why(error))
    })
  createEffect(props.of.space, () => {
    load()
  })
  const after = (work: Promise<unknown>) => work.then(() => Promise.all([load(), props.of.load()]))
  const items = (c: Card, work: ReturnType<typeof useWork>): Choice[] => [
    {
      text: 'Take out of the trash',
      do: () => work.run(() => after(post(`/files/${c.id}/restore`)), 'Taking it out'),
    },
    {
      text: 'Delete for good',
      danger: true,
      do: () => {
        if (confirm(`Delete “${c.name}” for good? Nobody can bring it back.`))
          work.run(() => after(remove(`/files/${c.id}`)), 'Deleting')
      },
    },
  ]
  return (
    <>
      <header class="head">
        <h1>Trash</h1>
      </header>
      <Show when={!cards()}>
        <Hollows as="cards" what="Loading the trash" lost={lost()} again={load} />
      </Show>
      <Show when={cards()?.length === 0}>
        <div class="empty">
          <p>The trash is empty.</p>
        </div>
      </Show>
      <ul class="cards">
        <For each={cards()}>
          {(c) => {
            const work = useWork()
            return (
              <li
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (props.of.may() && !work.busy()) openMenu(e.clientX, e.clientY, items(c, work))
                }}
              >
                <div class="cover">
                  <Cover card={c} />
                </div>
                <div class="row">
                  <div class="name">
                    <strong>{c.name}</strong>
                    <Show when={work.busy()} fallback={<span class="hint">Thrown away {ago(c.trashed)}</span>}>
                      <span class="hint going" role="status">
                        <i class="spin" /> {work.busy()}
                      </span>
                    </Show>
                    <Trouble of={work} />
                  </div>
                  <Show when={props.of.may()}>
                    <button
                      type="button"
                      class="btn plain icon small push"
                      aria-label={`More for ${c.name}`}
                      disabled={work.busy() !== ''}
                      onClick={(e) => menuUnder(e, items(c, work))}
                    >
                      <Icon of={Ellipsis} />
                    </button>
                  </Show>
                </div>
              </li>
            )
          }}
        </For>
      </ul>
    </>
  )
}

/** What a workspace without a design shows. */
export function First(props: { of: Designs }) {
  return (
    <div class="first">
      <h2>Start your first design</h2>
      <p class="hint">Draw it by hand, paste HTML, or ask an AI model. It all lands on the same canvas.</p>
      <Show when={props.of.may()}>
        <button type="button" class="btn main large" onClick={() => props.of.setMaking(true)}>
          <Icon of={Plus} /> New design
        </button>
      </Show>
      <a href={`/w/${props.of.space()}/models`}>Connect an AI model</a>
    </div>
  )
}

/** The first screen of a design: its picture when that is up to date, and else the screen itself, drawn small and without scripts. */
function Cover(props: { card: Card }) {
  const [here, setHere] = createSignal(false)
  const [broken, setBroken] = createSignal(false)
  const [scale, setScale] = createSignal(0)
  const fit = (el: HTMLElement) => new ResizeObserver(() => setScale(el.clientWidth / 1280)).observe(el)
  return (
    <span class={here() ? 'first-screen' : 'first-screen hollow'} ref={fit}>
      <Show
        when={props.card.pictured === props.card.seq && !broken()}
        fallback={
          <iframe
            src={`/api/files/${props.card.id}/thumb?at=${props.card.seq}`}
            style={{ scale: String(scale()), opacity: here() ? '1' : '0' }}
            onLoad={() => setHere(true)}
            loading="lazy"
            tabindex="-1"
            title="Preview"
            aria-hidden="true"
          />
        }
      >
        <img
          src={`/api/files/${props.card.id}/cover?at=${props.card.seq}`}
          style={{ opacity: here() ? '1' : '0' }}
          onLoad={() => setHere(true)}
          onError={() => setBroken(true)}
          loading="lazy"
          alt=""
        />
      </Show>
    </span>
  )
}

export function NewDesign(props: { home: Home; close: () => void }) {
  const [looks, setLooks] = createSignal<Skill[]>([])
  get<Skill[]>(`/workspaces/${props.home.id}/skills`).then(
    (all) => setLooks(all.filter((k) => k.kind === 'look')),
    tellWhy,
  )
  const makes = useWork()
  const groups = () => [...new Set(looks().map((k) => k.group))]
  const make = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    makes.run(async () => {
      const card = await post<Card>(`/workspaces/${props.home.id}/files`, {
        name: String(form.get('name')),
        system: String(form.get('system') ?? ''),
      })
      await go(`/d/${card.id}`)
    })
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
          <Trouble of={makes} />
          <Act of={makes} class="btn main push" text="Create" now="Creating" />
        </div>
      </form>
    </Sheet>
  )
}
