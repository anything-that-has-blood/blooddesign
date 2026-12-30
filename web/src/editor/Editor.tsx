import type { IconNode } from 'bloodicons/nodes'
import {
  Bot,
  Cable,
  ChevronDown,
  Circle,
  Cloud,
  CloudOff,
  Columns3,
  Download,
  Ellipsis,
  FolderSync,
  Frame,
  GitBranch,
  Hammer,
  Hand,
  History,
  Image,
  Layers as LayersIcon,
  LibraryBig,
  ListChecks,
  Maximize,
  MessageCircle,
  MessagesSquare,
  Minus,
  MonitorSmartphone,
  Moon,
  MousePointer2,
  MoveUpRight,
  PanelLeft,
  PenTool,
  Play as PlayIcon,
  Plus,
  Redo2,
  RefreshCw,
  Rocket,
  RotateCcw,
  Share2,
  Slash,
  SlidersHorizontal,
  Square,
  Sun,
  SwatchBook,
  TriangleAlert,
  Type,
  Undo2,
} from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch } from 'solid-js'
import { patch, post, type System, why } from '../api'
import { DEMO, NAME } from '../brand'
import { track } from '../insights'
import { me } from '../me'
import { Wait } from '../opening'
import { at, CODE_MS, go, within } from '../route'
import { TypefaceSheet } from '../Typefaces'
import {
  Act,
  type Choice,
  colorOf,
  download,
  during,
  Icon,
  looks,
  menuUnder,
  openMenu,
  Trouble,
  tell,
  tellWhy,
  useWork,
} from '../ui'
import { takeWaiting } from '../waiting'
import { BuildSheet } from './Build'
import type { Changes as ChangesView } from './Changes'
import { Chat } from './Chat'
import { Checks, ChecksButton } from './Checks'
import type { Choose as ChooseView } from './Choose'
import { isUnderTop } from './canvas'
import * as todo from './commands'
import { Help, ShareSheet, Versions } from './dialogs'
import { ExportSheet, type Far, pictureName, pictureOf, saidOf } from './Export'
import { px } from './engine'
import { FigmaSheet, FontsSheet } from './Figma'
import { carried } from './files'
import { GithubSheet } from './Github'
import { isField, takeGestures } from './gestures'
import { saveGodot } from './godot'
import { Inspector } from './Inspector'
import { takeKeys } from './keys'
import { Layers } from './Layers'
import { Library } from './Library'
import { keys, nodeMenu } from './menus'
import { Compare, letterOf, OptionsSheet, openOptions, optionsOf } from './Options'
import { Pages } from './Pages'
import { PenBar } from './Pen'
import { People } from './People'
import { Play } from './Play'
import { besideOf, type Fresh, goTo, heads, isTight, RemarkBar, RemarkCard, Remarks, spotOf } from './Remarks'
import { RepeatsSheet } from './Repeats'
import { badgeOf, missing, sizeChoices } from './Sizes'
import { Studio, type Tool } from './studio'
import { isDrawing, saveSvg } from './svg'
import { Values } from './Values'
import { WebSheet } from './Web'
import { WordBar } from './WordBar'
import './editor.css'

export function Editor(props: { file: string }) {
  const [studio, setStudio] = createSignal<Studio>()
  const [trouble, setTrouble] = createSignal('')
  let load = () => Promise.resolve()
  createEffect(
    () => props.file,
    (file) => {
      let open: Studio | undefined
      let gone = false
      setTrouble('')
      load = () =>
        Studio.open(file).then(
          (s) => {
            open = s
            if (gone) s.end()
            else setStudio(s)
            const waiting = takeWaiting(file)
            if (waiting && !gone && s.may) todo.importFile(s, waiting)
          },
          (error) => {
            if (!gone) setTrouble(why(error))
          },
        )
      load()
      return () => {
        gone = true
        open?.end()
        setStudio(undefined)
      }
    },
  )
  return (
    <Show
      when={studio()}
      keyed
      fallback={
        <Wait what="Opening the design" lost={trouble()} again={() => load()}>
          <a href="/">Go to the designs</a>
        </Wait>
      }
    >
      {(s) => <Bench s={s} />}
    </Show>
  )
}

/** How wide a name is above a screen, in pixels. */
const wideOf = (text: string) => {
  let wide = widths.get(text)
  if (wide === undefined && pen) {
    pen.font = `12px ${getComputedStyle(document.body).fontFamily}`
    wide = Math.ceil(pen.measureText(text).width)
    widths.set(text, wide)
  }
  return wide ?? 0
}
const widths = new Map<string, number>()
const pen = document.createElement('canvas').getContext('2d')

/** The canvas, and what lies on it at places of the design: names, pins, and where the others are. */
export function Board(props: {
  s: Studio
  fresh?: Fresh | undefined
  /** The thread that is open. */
  thread?: string
  /** What stands beside the pin of the thread or the new comment. */
  card?: () => Piece
  onNote: (fresh: Fresh) => void
  openRemark: (id: string) => void
  play?: (id: string) => void
  save?: (e: { currentTarget: Element }) => void
}) {
  const { s } = props
  let host: HTMLDivElement | undefined
  let notes: HTMLDivElement | undefined
  onSettled(() => {
    host?.append(s.canvas.stage)
    if (notes) s.canvas.notes.append(notes)
    s.canvas.stage.focus({ preventScroll: true })
    const end = takeGestures(s, (at, node) => props.onNote({ at, node, page: s.about.now.page }))
    s.settle()
    const wanted = new URLSearchParams(location.search).get('node')
    const its = wanted && s.engine('screens', null).find((l) => l.id === wanted)?.page
    if (its && its !== s.about.now.page) s.turnTo(its)
    if (wanted && s.canvas.el(wanted)) {
      s.pick([wanted])
      todo.showPicked(s, 1)
    }
    const measure = (e: Event) => {
      // Another copy of a picture with a size of its own moves nothing.
      const img = e.target
      if (img instanceof HTMLImageElement && img.src.includes('?side=') && px(img.style.width) && px(img.style.height))
        return
      if (img instanceof Element) s.canvas.touched([img])
      else s.canvas.forgetBoxes()
      s.beat.set(s.beat.now + 1)
      s.draw()
    }
    document.fonts.addEventListener('loadingdone', measure)
    s.canvas.world.addEventListener('load', measure, true)
    const size = new ResizeObserver(() => s.draw())
    size.observe(s.canvas.stage)
    return () => {
      end()
      size.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
    }
  })
  createEffect(s.tool.see, (tool) => {
    s.canvas.stage.dataset.tool = tool
    if (tool !== 'pen') s.shapes?.finish()
  })
  const boards = createMemo(() => {
    s.beat.see()
    const tops = s.layers.see().filter((l) => l.depth === 0)
    const shown = tops.filter((l) => !l.hidden)
    const boxes = s.canvas.boxesOf(shown.map((l) => l.id))
    const picked = s.picked.see()
    const named = shown.flatMap((l) => {
      const box = s.canvas.box(l.id)
      // Files from Figma have many things that lie on a screen. Their names would hide what is below.
      const isOnTop = box !== undefined && boxes.some((other) => isUnderTop(other, box))
      return box && (!isOnTop || picked.includes(l.id))
        ? [
            {
              id: l.id,
              title: l.title,
              part: l.component,
              size: l.size,
              badge: badgeOf(tops, l, box.w),
              more: s.may && !l.component && missing(tops, l, box.w).length > 0,
              live: l.kind === 'live',
              // Rectangles, words and pictures are nothing to play or to give a phone size.
              screen:
                !isOnTop && !l.component && (l.kind === 'frame' ? l.kids > 0 : ['instance', 'live'].includes(l.kind)),
              letter: letterOf(s.layers.see(), l),
              ...box,
            },
          ]
        : []
    })
    const names = new Map(named.map((b) => [b.id, b]))
    const from = s.engine(
      'names',
      shown.flatMap((l) => {
        const box = s.canvas.box(l.id)
        if (!box) return []
        const b = names.get(l.id)
        const more = (b?.letter ? 21 : 0) + (b?.badge ? wideOf(b.badge) + 18 : 0)
        const wide = b ? 10 + more + (b.size ? 0 : wideOf(b.title)) : 0
        const { x, y, w, h } = box
        return [{ x, y, w, h, wide, least: b?.size ? wide : Math.min(wide, 72), name: b !== undefined }]
      }),
    )
    let i = 0
    const at = new Map(shown.flatMap((l) => (s.canvas.box(l.id) ? [[l.id, from[i++] ?? 0] as const] : [])))
    return named.map((b) => ({ ...b, from: at.get(b.id) ?? 0 }))
  })
  createEffect(boards, () => s.canvas.takeNames())
  // The buttons above a screen are there only while the pointer is on it. They stay a moment, so that one gets to them.
  const [near, setNear] = createSignal('')
  let leaving = 0
  const leave = () => {
    clearTimeout(leaving)
    leaving = window.setTimeout(() => setNear(''), 300)
  }
  createEffect(s.hover.see, (id) => {
    if (notes?.querySelector('.deeds:hover')) return
    if (!id) {
      leave()
      return
    }
    clearTimeout(leaving)
    setNear(s.canvas.chain(id)[0] ?? '')
  })
  // A finger does not hover, so there it is the screen that is picked.
  const touches = matchMedia('(hover: none)').matches
  const withDeeds = createMemo(() => {
    if (s.tool.see() === 'note') return []
    const [one, more] = s.picked.see()
    const id = touches ? (one && !more ? s.canvas.chain(one)[0] : '') : near()
    return boards().filter((b) => b.screen && b.id === id)
  })
  const pins = createMemo(() => {
    s.beat.see()
    s.layers.see()
    return heads(s.remarks.see())
      .filter((r) => (!r.resolved || r.id === props.thread) && (!r.node || s.canvas.el(r.node)))
      .flatMap((r) => {
        const at = spotOf(s, r)
        return at ? [{ ...r, x: at.x, y: at.y }] : []
      })
  })
  /** The place of the open card. */
  const spot = createMemo(() => {
    if (props.fresh) return besideOf(s, props.fresh.at, props.fresh.node)
    const pin = pins().find((r) => r.id === props.thread)
    return pin && besideOf(s, pin, pin.node)
  })
  const others = createMemo(() => s.visitors.see().filter((v) => v.page === s.about.see().page && v.view.w > 0))
  return (
    <>
      <div class="stage-host" ref={host} />
      <div class="note-host" ref={notes}>
        <For each={boards()} keyed={(b) => b.id}>
          {(b) => (
            <div
              class={[
                'note label',
                {
                  on: s.picked.see().includes(b().id),
                  part: b().part,
                  sized: b().size !== '',
                  near: near() === b().id,
                },
              ]}
              data-of={b().id}
              data-from={b().from}
              style={{ '--x': b().x, '--y': b().y, '--w': b().w }}
            >
              <Show when={b().letter}>
                <b>{b().letter}</b>
              </Show>
              <Show when={b().size === ''}>
                <span>{b().title}</span>
              </Show>
              <Show when={b().badge}>
                <i>{b().badge}</i>
              </Show>
            </div>
          )}
        </For>
        <Show when={props.play} keyed>
          {(play) => (
            <For each={withDeeds()} keyed={(b) => b.id}>
              {(b) => (
                <div
                  class={['note live-note deeds', { on: s.picked.see().includes(b().id) }]}
                  style={{ '--x': b().x, '--y': b().y, '--w': b().w }}
                  onPointerEnter={() => clearTimeout(leaving)}
                  onPointerLeave={leave}
                >
                  <button
                    type="button"
                    title="Save as a file"
                    aria-label={`Save ${b().title} as a file`}
                    onClick={(e) => {
                      s.pick([b().id])
                      props.save?.(e)
                    }}
                  >
                    <Icon of={Download} size={14} />
                  </button>
                  <Show when={b().more}>
                    <button
                      type="button"
                      title="Add a phone or tablet size"
                      aria-label={`Sizes of ${b().title}`}
                      onClick={(e) => menuUnder(e, sizeChoices(s, b().id))}
                    >
                      <Icon of={MonitorSmartphone} size={14} />
                    </button>
                  </Show>
                  <Show when={s.may && b().size === ''}>
                    <button
                      type="button"
                      title="Options to choose from"
                      aria-label={`Options of ${b().title}`}
                      onClick={() => openOptions(s, b().id)}
                    >
                      <Icon of={Columns3} size={14} />
                    </button>
                  </Show>
                  <Show when={b().live}>
                    <button
                      type="button"
                      title="Start again"
                      aria-label={`Start ${b().title} again`}
                      onClick={() => s.canvas.startAgain(b().id)}
                    >
                      <Icon of={RotateCcw} size={14} />
                    </button>
                  </Show>
                  <button
                    type="button"
                    title="Play from here"
                    aria-label={`Play ${b().title}`}
                    onClick={() => play(b().id)}
                  >
                    <Icon of={PlayIcon} size={14} />
                  </button>
                  <button
                    type="button"
                    title="Fill the window"
                    aria-label={`Fill the window with ${b().title}`}
                    onClick={() => {
                      s.pick([b().id])
                      todo.showPicked(s)
                    }}
                  >
                    <Icon of={Maximize} size={14} />
                  </button>
                </div>
              )}
            </For>
          )}
        </Show>
        <For each={pins()} keyed={(r) => r.id}>
          {(r) => (
            <button
              type="button"
              class={['note live-note pin', { on: props.thread === r().id }]}
              aria-expanded={props.thread === r().id ? 'true' : 'false'}
              aria-label={`Comment by ${r().author}: ${r().body.slice(0, 60)}`}
              style={{ '--x': r().x, '--y': r().y, background: colorOf(r().author) }}
              onClick={() => props.openRemark(r().id)}
            >
              {r().author.slice(0, 1).toUpperCase()}
            </button>
          )}
        </For>
        <Show when={props.fresh}>
          {(fresh) => (
            <span class="note pin new" style={{ '--x': fresh().at.x, '--y': fresh().at.y }}>
              <Icon of={Plus} size={14} />
            </span>
          )}
        </Show>
        <Show when={props.card !== undefined && spot() !== undefined}>
          <div class="note live-note beside" style={{ '--x': spot()?.x ?? 0, '--y': spot()?.y ?? 0 }}>
            {props.card?.()}
          </div>
        </Show>
        <Show when={s.words.see()} keyed>
          {(words) => <WordBar s={s} words={words} />}
        </Show>
        <For each={others()} keyed={(v) => v.visit}>
          {(v) => (
            <div
              class={v().agent ? 'note cursor agent' : 'note cursor'}
              style={{
                [v().agent ? '--to-x' : '--x']: v().x,
                [v().agent ? '--to-y' : '--y']: v().y,
                '--its': v().colour,
              }}
            >
              <Icon of={MousePointer2} size={18} />
              <span>
                {v().agent && <Icon of={Bot} size={12} />}
                {v().name}
              </span>
            </div>
          )}
        </For>
      </div>
    </>
  )
}

type Left = 'chat' | 'layers' | 'library'
type Right = 'design' | 'values' | 'comments' | 'checks'

/** The whole editor. Without an account, `join` leads to one, and what needs a server is not there. */
export function Bench(props: { s: Studio; join?: string; restart?: () => void; connect?: () => void }) {
  const { s } = props
  const [front, setFront] = createSignal<'left' | 'right'>('left')
  const [left, setLeft] = createSignal<Left>(s.opened.models.length > 0 ? 'chat' : 'layers')
  const [right, setRight] = createSignal<Right>('design')
  const [panels, setPanels] = createSignal(innerWidth >= 760)
  const [playing, setPlaying] = createSignal<{ first: string }>()
  const [sheet, setSheet] = createSignal<
    'share' | 'versions' | 'help' | 'build' | 'export' | 'file' | 'picture' | 'github' | ''
  >(new URLSearchParams(location.search).has('github') ? 'github' : '')
  /** What compares versions, once somebody wants that. Its code loads then. */
  const [changes, setChanges] = createSignal<{ from: string; View: typeof ChangesView }>()
  const unloaded = () => {
    throw new Error('This view did not load. Check the connection and try again.')
  }
  /** The same for what a folder and the design both changed. */
  const [deciding, setDeciding] = createSignal<{ View: typeof ChooseView }>()
  const toDecide = useWork()
  const decide = async () => {
    const { Choose: View } = await within(CODE_MS, import('./Choose')).catch(unloaded)
    s.tool.set('move')
    setDeciding({ View })
  }
  const open = () => s.undecided.see().reduce((sum, a) => sum + a.conflicts.filter((c) => c.side === '').length, 0)
  const compare = async (from: string) => {
    const { Changes: View } = await within(CODE_MS, import('./Changes')).catch(unloaded)
    s.tool.set('move')
    setSheet('')
    setChanges({ from, View })
  }
  /** What the sheet for one picture is about. */
  const [alone, setAlone] = createSignal('')
  const [fresh, setFresh] = createSignal<Fresh>()
  const [thread, setThread] = createSignal('')
  const [name, setName] = createSignal(s.opened.card.name)
  createEffect(
    () => s.card.see().name,
    (called) => {
      setName(called)
    },
  )
  let files: HTMLInputElement | undefined
  let bar: HTMLDivElement | undefined
  /** The names of the tools that the bar has no room for. They wrap out of sight, and are in the menu instead. */
  const [tucked, setTucked] = createSignal<string[]>([])
  onSettled(() => {
    if (!bar) return undefined
    const { children } = bar
    const watcher = new ResizeObserver(() => {
      const all = [...children].filter((el) => el instanceof HTMLButtonElement)
      const line = all[0]?.offsetTop ?? 0
      setTucked(all.filter((el) => el.offsetTop > line).map((el) => el.ariaLabel ?? ''))
    })
    watcher.observe(bar)
    return () => watcher.disconnect()
  })
  const unseen = (name: string) => ({ visibility: tucked().includes(name) ? 'hidden' : 'visible' }) as const

  const leader = () => s.visitors.see().find((v) => v.visit === s.following.see())
  const screens = () => s.layers.now.filter((l) => l.depth === 0 && !l.hidden).reverse()
  const playFrom = (first: string) => {
    s.canvas.stale()
    track('play')
    setPlaying({ first })
  }
  /** The screen that is picked, or the first one. */
  const firstScreen = () => {
    const [id] = s.picked.now
    const top = id && s.canvas.chain(id)[0]
    return screens().find((l) => l.id === top) ?? screens()[0]
  }
  const play = () => playFrom(firstScreen()?.id ?? '')
  // The list of designs has a button to play one at once. The address forgets it, so that loading it again shows the design.
  onSettled(() => {
    const asked = new URL(location.href)
    if (!asked.searchParams.has('play')) return
    asked.searchParams.delete('play')
    history.replaceState(history.state, '', asked)
    requestAnimationFrame(play)
  })
  const playMenu = (e: { currentTarget: Element }) => {
    const first = firstScreen()?.id
    menuUnder(
      e,
      screens().map((l) => ({
        text: l.title,
        ...(l.id === first && { keys: keys('Ctrl Enter') }),
        do: () => playFrom(l.id),
      })),
    )
  }
  onSettled(() => {
    document.title = `${s.opened.card.name} · ${NAME}`
    const end = takeKeys(s, {
      play,
      pictures: () => files?.click(),
      help: () => setSheet('help'),
      panels: () => setPanels(!panels()),
    })
    return () => {
      end()
      document.title = NAME
    }
  })

  const rename = (to: string) => {
    if (to === '' || to === name()) return
    during(
      'Renaming',
      patch(`/files/${s.file}`, { name: to }).then(() => {
        setName(to)
        document.title = `${to} · ${NAME}`
      }),
    )
  }

  const publish = () =>
    during(
      'Publishing',
      (async () => {
        await s.settled()
        const system = await post<System>(`/files/${s.file}/publish`)
        tell(
          `Edition ${system.edition} of ${system.name} is out, with ${system.size} components. Designs can take it now.`,
        )
      })(),
    )

  /** What is picked, or the first screen of the page. */
  const wanted = (): string => {
    const [picked] = s.picked.now.filter((id) => !id.includes('/'))
    const node = picked ?? s.layers.now.filter((l) => l.depth === 0).at(-1)?.id
    if (!node) tell('There is nothing on this page yet.')
    return node ?? ''
  }
  const send = async (format: Far, scale: number) => {
    const node = wanted()
    if (!node) return
    const make = async () => {
      await s.settled()
      const made = await pictureOf(s, node, format, scale)
      const title = s.engine('seen', { id: node })?.title ?? name()
      download(pictureName(title, format, scale), new Blob([made.bytes]))
      tell(saidOf(scale, made.scale))
    }
    await during('Making the file', make())
  }
  const page = async () => {
    const ids = s.layers.now
      .filter((l) => l.depth === 0)
      .map((l) => l.id)
      .reverse()
    const picked = todo.roots(s)
    download(
      `${name()}.html`,
      await carried(s.engine('html', { ids: picked.length > 0 ? picked : ids, title: name(), theme: '', use: 'code' })),
      'text/html',
    )
  }
  const exports = (e: { currentTarget: Element }) =>
    menuUnder(e, [
      { text: 'All pages, or some of them', do: () => setSheet('export') },
      ...(s.stays
        ? [
            { text: 'Design file, to edit elsewhere', do: () => setSheet('file') },
            { text: 'PNG', line: true, do: () => send('png', 1) },
            { text: 'PNG, twice the size', do: () => send('png', 2) },
            {
              text: 'JPG, WebP or another size',
              do: () => {
                const node = wanted()
                if (!node) return
                setAlone(node)
                setSheet('picture')
              },
            },
            { text: 'PDF', do: () => send('pdf', 1) },
          ]
        : []),
      ...(isDrawing(s, s.picked.now[0] ?? '')
        ? [{ text: 'SVG', line: !s.stays, do: () => saveSvg(s, s.picked.now[0] ?? '') }]
        : []),
      { text: 'Web page (HTML)', line: true, do: page },
      {
        text: 'Scene for Godot',
        do: () => {
          const node = wanted()
          if (node) saveGodot(s, node).catch(tellWhy)
        },
      },
      { text: 'Copy as React', do: () => todo.copyCode(s, 'react') },
      { text: 'Copy as HTML', do: () => todo.copyCode(s, 'html') },
    ])
  const lights = (): Choice[] => [
    { text: s.dark.now ? 'Show the design in light' : 'Show the design in dark', do: () => s.setDark(!s.dark.now) },
    ...looks().map((l, i) => ({ ...l, text: `${NAME}: ${l.text.toLowerCase()}`, line: i === 0 })),
  ]
  let designs: HTMLInputElement | undefined
  const more = (e: { currentTarget: Element }) => {
    const { currentTarget } = e
    const more: Choice[] = [
      ...tools.map((t) => ({ text: t.text, icon: t.icon, do: () => s.tool.set(t.id) })),
      { text: 'Image', icon: Image, do: () => files?.click() },
    ].filter((t) => tucked().includes(t.text))
    menuUnder(e, [
      ...more,
      { text: 'Show everything', line: more.length > 0, do: () => todo.showAll(s) },
      ...lights(),
      { text: checksText(), icon: ListChecks, do: openChecks },
      ...(s.stays ? [{ text: 'Versions', do: () => setSheet('versions') }] : []),
      ...(s.stays && me()?.repos ? [{ text: 'Repository', do: () => setSheet('github') }] : []),
      ...(s.may ? [{ text: 'Import from Figma or HTML', line: true, do: () => designs?.click() }] : []),
      { text: 'Export', line: !s.may, do: () => exports({ currentTarget }) },
      ...(s.stays && !me()?.local ? [{ text: 'Share', do: () => setSheet('share') }] : []),
      ...(s.stays ? [{ text: 'Build it', do: () => setSheet('build') }] : []),
      ...(props.connect ? [{ text: 'Connect your agent', do: props.connect }] : []),
      ...(props.restart ? [{ text: 'Start the demo again', do: props.restart }] : []),
    ])
  }
  /** On a narrow screen one panel is open at a time, and its own tab closes it. */
  const drawer = [
    {
      text: 'Agent',
      icon: MessagesSquare,
      on: () => front() === 'left' && left() === 'chat',
      open: () => showLeft('chat'),
    },
    {
      text: 'Layers',
      icon: LayersIcon,
      on: () => front() === 'left' && left() === 'layers',
      open: () => showLeft('layers'),
    },
    {
      text: 'Library',
      icon: LibraryBig,
      on: () => front() === 'left' && left() === 'library',
      open: () => showLeft('library'),
    },
    {
      text: 'Design',
      icon: SlidersHorizontal,
      on: () => front() === 'right' && right() === 'design',
      open: () => showRight('design'),
    },
    {
      text: 'Values',
      icon: SwatchBook,
      on: () => front() === 'right' && right() === 'values',
      open: () => showRight('values'),
    },
    {
      text: 'Comments',
      icon: MessageCircle,
      on: () => front() === 'right' && right() === 'comments',
      open: () => showRight('comments'),
    },
  ]
  const showLeft = (to: Left) => {
    if (isCommenting()) s.tool.set('move')
    setLeft(to)
    setFront('left')
  }
  const showRight = (to: Right) => {
    if (to === 'comments') s.tool.set('note')
    else if (isCommenting()) s.tool.set('move')
    setRight(to)
    setFront('right')
  }
  const isChecking = () => right() === 'checks'
  const openChecks = () => {
    if (isChecking() && panels() && innerWidth >= 760) return showRight('design')
    setPanels(true)
    showRight('checks')
  }
  const checksText = () => {
    const n = s.checks.left().length
    return n > 0 ? `Checks (${n.toLocaleString('en')})` : 'Checks'
  }
  createEffect(
    () => [s.beat.see(), s.about.see().page, isChecking() && panels()] as const,
    ([, , isOpen]) => s.checks.soon(isOpen),
  )
  const startWithAgent = () => {
    setPanels(true)
    showLeft('chat')
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.ask textarea')?.focus())
  }

  const tools: { id: Tool; text: string; icon: IconNode; key: string }[] = [
    { id: 'move', text: 'Move', icon: MousePointer2, key: 'V' },
    { id: 'hand', text: 'Move the view', icon: Hand, key: 'H' },
    { id: 'frame', text: 'Frame', icon: Frame, key: 'F' },
    { id: 'box', text: 'Box', icon: Square, key: 'R' },
    { id: 'oval', text: 'Oval', icon: Circle, key: 'O' },
    { id: 'text', text: 'Text', icon: Type, key: 'T' },
    { id: 'line', text: 'Line', icon: Slash, key: 'L' },
    { id: 'arrow', text: 'Arrow', icon: MoveUpRight, key: 'Shift L' },
    { id: 'pen', text: 'Pen', icon: PenTool, key: 'P' },
    { id: 'note', text: 'Comment', icon: MessageCircle, key: 'C' },
  ]
  const zooms = (e: { currentTarget: Element }) =>
    menuUnder(e, [
      { text: 'Show everything', keys: 'Shift 1', do: () => todo.showAll(s) },
      { text: 'Show what is picked', keys: 'Shift 2', do: () => todo.showPicked(s) },
      ...[0.5, 1, 2].map(
        (z): Choice => ({
          text: `${z * 100}%`,
          ...(z === 1 ? { keys: keys('Ctrl 0') } : {}),
          do: () => todo.zoomTo(s, z),
        }),
      ),
    ])
  const steps = () => (
    <>
      <button
        type="button"
        title={`Undo (${keys('Ctrl Z')})`}
        aria-label="Undo"
        disabled={!s.about.see().can_undo || isCommenting()}
        onClick={() => s.step(true)}
      >
        <Icon of={Undo2} />
      </button>
      <button
        type="button"
        title={`Redo (${keys('Ctrl Shift Z')})`}
        aria-label="Redo"
        disabled={!s.about.see().can_redo || isCommenting()}
        onClick={() => s.step(false)}
      >
        <Icon of={Redo2} />
      </button>
    </>
  )
  const isCommenting = () => s.stays && s.tool.see() === 'note'
  const [tight, setTight] = createSignal(false)
  const closeCard = () => {
    setFresh(undefined)
    setThread('')
  }
  /** Shows what a thread is about, on whatever page, and what was said. */
  const showThread = (id: string) => {
    s.tool.set('note')
    setFresh(undefined)
    setThread(id)
    if (innerWidth < 760) setPanels(false)
    // The canvas has its new size once the panel is gone.
    requestAnimationFrame(() => {
      s.canvas.settle()
      const r = s.remarks.now.find((one) => one.id === id)
      if (r) goTo(s, r)
      setTight(isTight(s))
    })
  }
  // Commenting changes nothing in the design, so nothing is picked, and what could change it steps back.
  createEffect(isCommenting, (on, before) => {
    if (on) {
      s.pick([])
      s.hover.set('')
      setRight('comments')
      setFront('right')
      if (innerWidth < 760) setPanels(false)
      setTight(isTight(s))
      return
    }
    if (!before) return
    closeCard()
    s.point('')
    if (right() === 'comments') {
      setRight('design')
      if (innerWidth < 760) setPanels(false)
    }
  })
  // The layer that the card is about has an outline.
  createEffect(
    () => fresh()?.node ?? s.remarks.see().find((r) => r.id === thread())?.node ?? '',
    (node) => s.tell(node),
  )
  // Somebody else can delete the thread that is open.
  createEffect(
    () => thread() !== '' && !s.remarks.see().some((r) => r.id === thread()),
    (gone) => {
      if (gone) setThread('')
    },
  )
  onSettled(() => {
    const size = new ResizeObserver(() => setTight(isTight(s)))
    size.observe(s.canvas.stage)
    return () => size.disconnect()
  })
  const card = () => <RemarkCard s={s} fresh={fresh()} open={thread()} show={showThread} close={closeCard} />
  /** Whether the card has a pin to stand beside. Not on a small canvas, and not when its layer is gone. */
  const isBeside = createMemo(() => {
    s.beat.see()
    s.layers.see()
    const r = s.remarks.see().find((one) => one.id === thread())
    return !tight() && (fresh() !== undefined || (r !== undefined && spotOf(s, r) !== undefined))
  })
  const states = {
    saved: { text: 'Saved', icon: Cloud },
    saving: { text: 'Saving', icon: RefreshCw },
    offline: { text: 'No connection. Your changes wait here', icon: CloudOff },
  }

  return (
    <div class={panels() ? 'bench' : 'bench bare'} data-front={front()}>
      <header class="top">
        <div class="row">
          <a
            class="btn plain icon"
            href={s.stays ? `/w/${s.opened.card.workspace}` : at('/')}
            aria-label={s.stays ? 'All designs' : 'Start page'}
          >
            <img src={at('/icon.svg')} alt="" width="28" height="28" />
          </a>
          <input
            class="file-name"
            aria-label="Name of the design"
            value={name()}
            disabled={!s.may || !s.stays}
            style={{ width: `${Math.min(28, Math.max(6, name().length + 1))}ch` }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onChange={(e) => rename(e.currentTarget.value.trim())}
          />
          <span class="state" title={states[s.saving.see()].text} role="status">
            <Icon of={states[s.saving.see()].icon} size={14} />
            <Show when={s.saving.see() === 'offline'}>{states.offline.text}</Show>
          </span>
          <Show when={s.folder.see()}>
            {(f) => (
              <span class="state folder" title={`In step with the folder ${f().name}`}>
                <Icon of={FolderSync} size={14} />
                <span>{f().branch === '' ? f().name : `${f().name}, ${f().branch}`}</span>
              </span>
            )}
          </Show>
          <Show when={s.github.see()?.link}>
            {(l) => (
              <button
                type="button"
                class="btn plain small state folder"
                title={l().trouble || `In ${l().name}, on the branch ${l().head || l().branch}`}
                aria-busy={l().busy ? 'true' : undefined}
                onClick={() => setSheet('github')}
              >
                <Show when={!l().busy} fallback={<i class="spin" />}>
                  <Icon of={l().trouble ? TriangleAlert : GitBranch} size={14} />
                </Show>
                <span>{l().head || l().branch}</span>
              </button>
            )}
          </Show>
        </div>
        <div class="tools" role="toolbar" aria-label="Tools" ref={bar}>
          <For each={tools}>
            {(t) => (
              <Show when={t.id === 'note' ? s.stays : s.may || t.id === 'move' || t.id === 'hand'}>
                <button
                  type="button"
                  title={`${t.text} (${keys(t.key)})`}
                  aria-label={t.text}
                  aria-pressed={s.tool.see() === t.id ? 'true' : 'false'}
                  style={unseen(t.text)}
                  onClick={() => s.tool.set(t.id)}
                >
                  <Icon of={t.icon} />
                </button>
              </Show>
            )}
          </For>
          <Show when={s.may}>
            <Show when={s.stays}>
              <button
                type="button"
                title="Image (Shift I)"
                aria-label="Image"
                disabled={isCommenting()}
                style={unseen('Image')}
                onClick={() => files?.click()}
              >
                <Icon of={Image} />
              </button>
            </Show>
            <i class="gap" />
            <span class="steps">{steps()}</span>
          </Show>
          <input
            ref={files}
            type="file"
            hidden
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            onChange={(e) => {
              todo.addPictures(s, [...(e.currentTarget.files ?? [])])
              e.currentTarget.value = ''
            }}
          />
          <input
            ref={designs}
            type="file"
            hidden
            accept=".fig,.zip,.html,.htm"
            aria-label="Figma file or web page"
            onChange={(e) => {
              const [file] = e.currentTarget.files ?? []
              if (file) todo.importFile(s, file)
              e.currentTarget.value = ''
            }}
          />
        </div>
        <div class="row end">
          <People s={s} />
          <button type="button" class="btn plain small zoom" onClick={zooms}>
            {Math.round(s.zoom.see() * 100)}% <Icon of={ChevronDown} size={13} />
          </button>
          <button
            type="button"
            class="btn plain icon"
            title="Light or dark"
            aria-label="Light or dark"
            onClick={(e) => menuUnder(e, lights())}
          >
            <Icon of={s.dark.see() ? Moon : Sun} />
          </button>
          <Show when={props.restart}>
            <button
              type="button"
              class="btn plain icon"
              title="Start the demo again"
              aria-label="Start the demo again"
              onClick={() => props.restart?.()}
            >
              <Icon of={RotateCcw} />
            </button>
          </Show>
          <ChecksButton s={s} on={isChecking() && panels()} open={openChecks} />
          <Show when={s.stays}>
            <button
              type="button"
              class="btn plain icon"
              title="Versions"
              aria-label="Versions"
              onClick={() => setSheet('versions')}
            >
              <Icon of={History} />
            </button>
          </Show>
          <Show when={s.stays && me()?.repos && !s.github.see()?.link}>
            <button
              type="button"
              class="btn plain icon"
              title="Repository"
              aria-label="Repository"
              onClick={() => setSheet('github')}
            >
              <Icon of={GitBranch} />
            </button>
          </Show>
          <button
            type="button"
            class="btn plain icon keep"
            title={`Play (${keys('Ctrl Enter')})`}
            aria-label="Play"
            onClick={play}
          >
            <Icon of={PlayIcon} />
          </button>
          <button
            type="button"
            class="btn plain icon slim"
            title="Play from a frame"
            aria-label="Play from a frame"
            onClick={playMenu}
          >
            <Icon of={ChevronDown} size={14} />
          </button>
          <button type="button" class="btn" onClick={exports}>
            Export
          </button>
          <button
            type="button"
            class="btn plain icon keep narrow"
            aria-label="More"
            aria-pressed={tools.some((t) => t.id === s.tool.see() && tucked().includes(t.text)) ? 'true' : 'false'}
            onClick={more}
          >
            <Icon of={Ellipsis} />
          </button>
          <Show
            when={s.stays}
            fallback={
              <>
                <Show when={props.connect}>
                  <button type="button" class="btn" onClick={() => props.connect?.()}>
                    <Icon of={Cable} size={15} /> Connect your agent
                  </button>
                </Show>
                <a class="btn main" href={props.join}>
                  {DEMO ? 'Run your own' : me()?.open ? 'Sign up to keep it' : 'Log in'}
                </a>
              </>
            }
          >
            <Show when={s.card.see().source !== '' && s.may}>
              <button
                type="button"
                class="btn"
                title="This design is the source of a design system. Give its values and components to the other designs"
                onClick={publish}
              >
                <Icon of={Rocket} size={15} /> Publish
              </button>
            </Show>
            {/* Whoever reaches a local one can open every design already. */}
            <Show when={!me()?.local}>
              <button type="button" class="btn" onClick={() => setSheet('share')}>
                <Icon of={Share2} size={15} /> Share
              </button>
            </Show>
            <button
              type="button"
              class="btn main"
              title="Give the design to your coding agent"
              onClick={() => setSheet('build')}
            >
              <Icon of={Hammer} size={15} /> Build
            </button>
          </Show>
        </div>
      </header>

      <aside class="left" inert={isCommenting()}>
        <nav class="tabs" aria-label="Left side">
          <button type="button" aria-pressed={left() === 'chat' ? 'true' : 'false'} onClick={() => setLeft('chat')}>
            <Icon of={MessagesSquare} size={15} /> Agent
          </button>
          <button type="button" aria-pressed={left() === 'layers' ? 'true' : 'false'} onClick={() => setLeft('layers')}>
            <Icon of={LayersIcon} size={15} /> Layers
          </button>
          <button
            type="button"
            aria-pressed={left() === 'library' ? 'true' : 'false'}
            onClick={() => setLeft('library')}
          >
            <Icon of={LibraryBig} size={15} /> Library
          </button>
          <button
            type="button"
            class="push"
            aria-label="Close the panels"
            title={`Close the panels (${keys('Ctrl \\')})`}
            onClick={() => setPanels(false)}
          >
            <Icon of={PanelLeft} size={15} />
          </button>
        </nav>
        <Switch>
          <Match when={left() === 'chat'}>
            <Chat s={s} toLibrary={() => showLeft('library')} {...(props.connect ? { connect: props.connect } : {})} />
          </Match>
          <Match when={left() === 'layers'}>
            <Layers s={s} />
          </Match>
          <Match when={left() === 'library'}>
            <Library s={s} toAgent={startWithAgent} />
          </Match>
        </Switch>
      </aside>

      <Pages s={s} />
      <main
        class="middle"
        onContextMenu={(e) => {
          if (isField(e.target)) return
          e.preventDefault()
          if (s.picked.now.length > 0) openMenu(e.clientX, e.clientY, nodeMenu(s))
        }}
      >
        <Board
          s={s}
          fresh={fresh()}
          thread={thread()}
          {...(isBeside() ? { card } : {})}
          onNote={(at) => {
            setThread('')
            setFresh(at)
          }}
          openRemark={showThread}
          play={playFrom}
          save={exports}
        />
        <Show when={leader()}>
          {(v) => (
            <div class="following" style={{ '--its': v().colour }}>
              <p>
                You follow {v().name}
                <button type="button" onClick={() => s.follow('')}>
                  Stop
                </button>
              </p>
            </div>
          )}
        </Show>
        <Show when={open() > 0}>
          <div class="deciding" role="status">
            <span>
              A folder and this design changed the same. {open()} to decide.
              <Trouble of={toDecide} />
            </span>
            <Act of={toDecide} class="btn small main" text="Decide" now="Opening" do={decide} />
          </div>
        </Show>
        <PenBar s={s} />
        <Show when={isCommenting()}>
          <RemarkBar s={s} list={() => setPanels(!panels())} done={() => s.tool.set('move')} />
          <Show when={!isBeside() && (fresh() !== undefined || thread() !== '')}>
            <div class="docked">{card()}</div>
          </Show>
        </Show>
        <Show when={!panels()}>
          <button
            type="button"
            class="btn icon open-panels"
            aria-label="Open the panels"
            onClick={() => setPanels(true)}
          >
            <Icon of={PanelLeft} />
          </button>
        </Show>
        <div class="float">
          <div role="toolbar" aria-label="Zoom">
            <button type="button" aria-label="Zoom out" onClick={() => todo.zoomBy(s, -1)}>
              <Icon of={Minus} />
            </button>
            <button type="button" class="percent" aria-label="Zoom" onClick={zooms}>
              {Math.round(s.zoom.see() * 100)}%
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => todo.zoomBy(s, 1)}>
              <Icon of={Plus} />
            </button>
            <button type="button" aria-label="Show everything" onClick={() => todo.showAll(s)}>
              <Icon of={Maximize} />
            </button>
          </div>
          <Show when={s.may}>
            <div role="toolbar" aria-label="Steps">
              {steps()}
            </div>
          </Show>
        </div>
        <Show when={s.layers.see().length === 0 && s.may && s.tool.see() === 'move'}>
          <div class="blank">
            <h2>What would you like to make?</h2>
            <div class="row">
              <Show
                when={s.opened.models.length > 0}
                fallback={
                  <a class="btn main" href={s.stays ? `/w/${s.opened.card.workspace}/models` : props.join}>
                    <Icon of={MessagesSquare} size={15} /> Connect a model
                  </a>
                }
              >
                <button type="button" class="btn main" onClick={startWithAgent}>
                  <Icon of={MessagesSquare} size={15} /> Ask an agent
                </button>
              </Show>
              <button type="button" class="btn" onClick={() => s.tool.set('frame')}>
                <Icon of={Frame} size={15} /> Draw a frame <kbd>F</kbd>
              </button>
            </div>
            <p class="hint">Or paste HTML or an image.</p>
          </div>
        </Show>
      </main>

      <aside class="right">
        <Show
          when={!isChecking()}
          fallback={
            <Checks
              s={s}
              close={() => {
                showRight('design')
                if (innerWidth < 760) setPanels(false)
              }}
              toAgent={startWithAgent}
            />
          }
        >
          <nav class="tabs" aria-label="Right side">
            <button
              type="button"
              aria-pressed={right() === 'design' ? 'true' : 'false'}
              onClick={() => showRight('design')}
            >
              <Icon of={SlidersHorizontal} size={15} /> Design
            </button>
            <button
              type="button"
              aria-pressed={right() === 'values' ? 'true' : 'false'}
              onClick={() => showRight('values')}
            >
              <Icon of={SwatchBook} size={15} /> Values
            </button>
            <Show when={s.stays}>
              <button
                type="button"
                aria-pressed={right() === 'comments' ? 'true' : 'false'}
                onClick={() => showRight('comments')}
              >
                <Icon of={MessageCircle} size={15} /> Comments
              </button>
            </Show>
          </nav>
          <fieldset class="scroll" disabled={!s.may && right() !== 'comments'}>
            <Switch>
              <Match when={right() === 'design'}>
                <Inspector s={s} />
              </Match>
              <Match when={right() === 'values'}>
                <Values s={s} close={() => innerWidth < 760 && setPanels(false)} />
              </Match>
              <Match when={right() === 'comments'}>
                <Remarks s={s} open={thread()} show={showThread} />
              </Match>
            </Switch>
          </fieldset>
        </Show>
      </aside>

      <nav class="drawer" aria-label="Panels">
        <For each={drawer.filter((d) => s.stays || d.text !== 'Comments')}>
          {(d) => (
            <button
              type="button"
              aria-pressed={(d.text === 'Comments' ? isCommenting() : panels() && d.on()) ? 'true' : 'false'}
              onClick={() => {
                // Commenting needs the canvas, so this one opens no panel. The bar on the canvas has the list.
                if (d.text === 'Comments') s.tool.set(isCommenting() ? 'move' : 'note')
                else if (panels() && d.on()) setPanels(false)
                else {
                  d.open()
                  setPanels(true)
                }
              }}
            >
              <Icon of={d.icon} size={16} /> {d.text}
            </button>
          )}
        </For>
      </nav>

      <Show when={playing()} keyed>
        {(p) => (
          <Play
            s={s}
            first={p.first}
            close={() => {
              setPlaying(undefined)
              s.canvas.stage.focus()
            }}
          />
        )}
      </Show>
      <Show when={s.choosing.see()} keyed>
        {(c) => (
          <Show
            when={c.compare}
            fallback={
              <OptionsSheet
                s={s}
                id={c.id}
                toChat={() => {
                  setPanels(true)
                  showLeft('chat')
                }}
                close={() => s.choosing.set(undefined)}
              />
            }
          >
            <Compare
              s={s}
              id={c.id}
              more={() => s.choosing.set({ id: optionsOf(s.layers.now, c.id)[0]?.id ?? c.id, compare: false })}
              close={() => s.choosing.set(undefined)}
            />
          </Show>
        )}
      </Show>
      <Show when={s.bring.see()}>
        {(bring) => (
          <TypefaceSheet
            first={bring().files}
            most={s.stays ? 10_000_000 : 200_000}
            keep={(one) => s.keepFont(one)}
            done={([first]) => {
              const { use } = bring()
              if (use && first) use(first)
              else tell(`${first} is in the list of fonts now.`)
              s.draw()
            }}
            close={() => s.bring.set(undefined)}
          />
        )}
      </Show>
      <FontsSheet s={s} />
      <Show when={s.figma.see()} keyed>
        {(file) => <FigmaSheet s={s} file={file} close={() => s.figma.set(undefined)} />}
      </Show>
      <Show when={s.web.see()} keyed>
        {(file) => <WebSheet s={s} file={file} close={() => s.web.set(undefined)} />}
      </Show>
      <Show when={s.naming.see()}>
        <RepeatsSheet s={s} close={() => s.naming.set(false)} />
      </Show>
      <Show when={sheet() === 'build'}>
        <BuildSheet s={s} close={() => setSheet('')} />
      </Show>
      <Show when={sheet() === 'export'}>
        <ExportSheet s={s} close={() => setSheet('')} />
      </Show>
      <Show when={sheet() === 'file'}>
        <ExportSheet s={s} whole close={() => setSheet('')} />
      </Show>
      <Show when={sheet() === 'picture'}>
        <ExportSheet s={s} only={alone()} close={() => setSheet('')} />
      </Show>
      <Show when={sheet() === 'share'}>
        <ShareSheet s={s} close={() => setSheet('')} />
      </Show>
      <Show when={sheet() === 'versions'}>
        <Versions
          s={s}
          compare={compare}
          close={() => setSheet('')}
          open={async (id) => {
            await go(`/d/${id}`)
            setSheet('')
          }}
        />
      </Show>
      <Show when={changes()} keyed>
        {({ from, View }) => (
          <View
            s={s}
            from={from}
            close={() => {
              setChanges(undefined)
              s.canvas.stage.focus()
            }}
          />
        )}
      </Show>
      <Show when={deciding()} keyed>
        {({ View }) => (
          <View
            s={s}
            close={() => {
              setDeciding(undefined)
              s.canvas.stage.focus()
            }}
          />
        )}
      </Show>
      <Show when={sheet() === 'github'}>
        <GithubSheet
          s={s}
          choose={async () => {
            await decide()
            setSheet('')
          }}
          close={() => {
            setSheet('')
            if (location.search) go(location.pathname, true)
          }}
        />
      </Show>
      <Show when={sheet() === 'help'}>
        <Help close={() => setSheet('')} />
      </Show>
    </div>
  )
}
