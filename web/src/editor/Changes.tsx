import { Portal } from '@solidjs/web'
import { ChevronsLeftRight, Columns2, Undo2, X } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { ago, get, type Version, why } from '../api'
import { Wait } from '../opening'
import { Act, Icon, Trouble, useWork } from '../ui'
import { type Comparison, Differ, type Difference, type Edit, type Group, HOWS, wordsOf } from './differ'
import { Choices, Pick } from './fields'
import { InTheDark, type Mark, type Picture, Sides, Value, walkList } from './Sides'
import type { Studio } from './studio'
import './changes.css'

const NOW = 'now'
/** So many rows of a list show at first, and so many more each time that somebody asks. */
const ROWS = 200
/** How long the design rests before it is compared again. */
const REST_MS = 400
const GROUPS: { id: Group; text: string; one: string; what: 'screen' | 'value' | 'page' | 'typeface' }[] = [
  { id: 'screens', text: 'Screens', one: 'screen', what: 'screen' },
  { id: 'components', text: 'Components', one: 'component', what: 'screen' },
  { id: 'values', text: 'Values', one: 'value', what: 'value' },
  { id: 'pages', text: 'Pages', one: 'page', what: 'page' },
  { id: 'typefaces', text: 'Typefaces', one: 'typeface', what: 'typeface' },
]
const NUMBERS = ['min', 'max', 'step']

type Picked = { group: Group; id: string; layer: string }

const marksOf = (layer: Difference): Mark[] => [
  { id: layer.id, how: layer.how, pick: layer.id },
  // What an instance changes in its component has a line of its own.
  ...(layer.edits ?? []).flatMap(({ key }) =>
    key.startsWith('over.')
      ? [{ id: `${layer.id}/${key.slice(5).split('/').slice(0, -1).join('/')}`, how: layer.how, pick: layer.id }]
      : [],
  ),
]

/** A list that shows its first rows, and more when somebody wants them. */
function Rows(props: {
  all: Difference[]
  picked: string
  pick: (id: string) => void
  inner?: (one: Difference) => Difference[]
  layer?: string
  pickLayer?: (id: string) => void
}) {
  const [most, setMost] = createSignal(ROWS)
  return (
    <ul>
      <For each={props.all.slice(0, most())} keyed={(one) => one.id}>
        {(one) => (
          <li>
            <button
              type="button"
              class="change"
              data-change={one().id}
              aria-current={props.picked === one().id ? 'true' : undefined}
              onClick={() => props.pick(one().id)}
            >
              <span class="name">{one().title}</span>
              <span class={['how', one().how]}>{HOWS[one().how]}</span>
            </button>
            <Show when={props.inner?.(one()).length}>
              <Rows all={props.inner?.(one()) ?? []} picked={props.layer ?? ''} pick={(id) => props.pickLayer?.(id)} />
            </Show>
          </li>
        )}
      </For>
      <Show when={props.all.length > most()}>
        <li>
          <button type="button" class="btn small plain" onClick={() => setMost(most() + ROWS)}>
            Show more ({props.all.length - most()} left)
          </button>
        </li>
      </Show>
    </ul>
  )
}

/** What is different between two versions, or between a version and the design as it is now. The old side is only looked
 * at: a part of it comes back as a change of the design. */
export function Changes(props: { s: Studio; from: string; close: () => void }) {
  const { s } = props
  const base = `/files/${s.file}/versions`
  let box: HTMLDialogElement | undefined
  let list: HTMLElement | undefined
  let differ: Differ | undefined
  const narrow = matchMedia('(width < 760px)').matches
  const [versions, setVersions] = createSignal<Version[]>([])
  const [ends, setEnds] = createSignal({ from: props.from, to: NOW })
  const [found, setFound] = createSignal<Comparison>()
  const [lost, setLost] = createSignal('')
  const [picked, setPicked] = createSignal<Picked>()
  const [over, setOver] = createSignal(narrow)
  const [dark, setDark] = createSignal(s.dark.now)
  const [said, setSaid] = createSignal('')
  const [undoable, setUndoable] = createSignal(false)
  const work = useWork()
  const loaded = new Set<string>()

  const itemsOf = (all: Comparison | undefined, group: Group) => all?.[group] ?? []
  const firstOf = (all: Comparison): Picked | undefined => {
    const group = GROUPS.find((g) => itemsOf(all, g.id).length > 0)
    const id = group && itemsOf(all, group.id)[0]?.id
    return group && id ? { group: group.id, id, layer: '' } : undefined
  }
  /** What to show after the comparison changed: the same thing, or what is at its place in the list now. */
  const stillPicked = (all: Comparison, last: Picked | undefined): Picked | undefined => {
    if (!last) return firstOf(all)
    const now = itemsOf(all, last.group)
    const same = now.find((one) => one.id === last.id)
    if (same) return { ...last, layer: same.layers?.some((l) => l.id === last.layer) ? last.layer : '' }
    const place = itemsOf(found(), last.group).findIndex((one) => one.id === last.id)
    const next = now[Math.min(Math.max(place, 0), now.length - 1)]
    return next ? { group: last.group, id: next.id, layer: '' } : firstOf(all)
  }

  const compare = () => {
    if (!differ) return
    const { from, to } = ends()
    if (to === NOW) differ.keep(NOW, s.engine('save', null))
    const all = differ.compare(from, to)
    setPicked(stillPicked(all, picked()))
    setFound(all)
  }
  let turn = 0
  const load = async () => {
    const mine = ++turn
    setLost('')
    setFound(undefined)
    try {
      const desk = differ ?? (await Differ.open())
      const { from, to } = ends()
      const [known] = await Promise.all([
        get<Version[]>(base),
        ...[from, to]
          .filter((id) => id !== NOW && !loaded.has(id))
          .map(async (id) => {
            desk.keep(id, JSON.stringify(await get<unknown>(`${base}/${id}`)))
            loaded.add(id)
          }),
      ])
      if (mine !== turn) return
      differ = desk
      setVersions(known)
      compare()
    } catch (error) {
      if (mine === turn) setLost(why(error))
    }
  }
  const choose = (which: 'from' | 'to', id: string) => {
    const next = { ...ends(), [which]: id }
    if (next.from === next.to) return
    setEnds(next)
    setSaid('')
    load()
  }
  onSettled(() => {
    box?.showModal()
    load()
  })

  // Others go on with the design while somebody looks.
  let waits = 0
  createEffect(
    () => s.beat.see(),
    () => {
      clearTimeout(waits)
      waits = window.setTimeout(() => ends().to === NOW && found() && compare(), REST_MS)
      return () => clearTimeout(waits)
    },
  )

  const nameOf = (id: string) => (id === NOW ? 'Now' : (versions().find((v) => v.id === id)?.name ?? 'The version'))
  const options = (other: string) =>
    versions()
      .filter((v) => v.id !== other)
      .map((v) => ({ id: v.id, text: `${v.name}, ${ago(v.at)}` }))
  const count = () => GROUPS.reduce((sum, g) => sum + itemsOf(found(), g.id).length, 0)
  const kind = () => GROUPS.find((g) => g.id === picked()?.group)
  const item = createMemo(() => itemsOf(found(), picked()?.group ?? 'screens').find((one) => one.id === picked()?.id))
  const layer = () => item()?.layers?.find((l) => l.id === picked()?.layer)
  /** The layer, or the thing in the list, that the values are of. */
  const about = () => layer() ?? item()
  const isDrawn = () => kind()?.what === 'screen'
  const pickLayer = (id: string) => {
    const now = picked()
    if (now) setPicked({ ...now, layer: id === now.id ? '' : id })
  }

  const pictures = createMemo((): Picture[] => {
    const one = item()
    if (!one || !isDrawn() || !differ) return []
    const desk = differ
    const { from, to } = ends()
    const marks = [
      ...(one.how === 'different' && one.edits?.length ? marksOf(one) : []),
      ...(one.layers ?? []).flatMap(marksOf),
    ]
    return [
      { id: 'was', form: from, none: one.how === 'new' ? 'It was not there yet.' : 'It was hidden.' },
      { id: 'now', form: to, none: one.how === 'gone' ? 'It is gone.' : 'It is hidden.' },
    ].map(({ id, form, none }) => ({ id, name: nameOf(form), html: desk.look(form, one.id, dark()), none, marks }))
  })

  const titleOf = (id: string) => {
    const { from, to } = ends()
    return differ?.spot(to, id).title || differ?.spot(from, id).title || id
  }
  const edits = (): Edit[] =>
    (about()?.edits ?? []).filter(
      (e) => about()?.how === 'different' || !(NUMBERS.includes(e.key) && !Number(e.was || e.now)),
    )

  const what = () => (layer() ? 'layer' : (kind()?.one ?? ''))
  const bringBack = () => {
    const it = about()
    const as = layer() ? 'layer' : kind()?.what
    if (!it || !as || !differ) return
    differ.keep(NOW, s.engine('save', null))
    const name = what()
    const ops = differ.back(ends().from, NOW, as, it.id)
    s.change(ops)
    setUndoable(ops.length > 0)
    setSaid(ops.length > 0 ? `The ${name} is back.` : `The ${name} is like this in the design already.`)
    if (ends().to === NOW) compare()
    requestAnimationFrame(() => list?.querySelector<HTMLElement>('[aria-current="true"]')?.focus())
  }
  const undo = () => {
    s.step(true)
    setUndoable(false)
    setSaid('The design is as it was before.')
    if (ends().to === NOW) compare()
    requestAnimationFrame(() => list?.querySelector<HTMLElement>('[aria-current="true"]')?.focus())
  }

  const press = (e: KeyboardEvent) => {
    e.stopPropagation()
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && undoable()) {
      e.preventDefault()
      undo()
    }
  }

  return (
    <Portal>
      <dialog ref={box} class="changes" aria-label="What changed" onClose={() => props.close()} onKeyDown={press}>
        <header class="changes-bar">
          <h2>What changed</h2>
          <div class="ends">
            <Show when={versions().length > 0}>
              <Pick title="From" value={ends().from} options={options(ends().to)} set={(id) => choose('from', id)} />
              <span class="hint">to</span>
              <Pick
                title="To"
                value={ends().to}
                options={[{ id: NOW, text: 'Now' }, ...options(ends().from)]}
                set={(id) => choose('to', id)}
              />
            </Show>
          </div>
          <Choices
            title="How to compare"
            value={over() ? 'over' : 'beside'}
            options={[
              { id: 'beside', text: 'Side by side', icon: Columns2 },
              { id: 'over', text: 'One above the other', icon: ChevronsLeftRight },
            ]}
            set={(to) => to && setOver(to === 'over')}
          />
          <InTheDark on={dark()} set={setDark} />
          <button type="button" class="btn plain icon" aria-label="Close" title="Close" onClick={() => box?.close()}>
            <Icon of={X} />
          </button>
        </header>
        <Show
          when={found()}
          fallback={
            <div class="changes-wait">
              <Wait what="Comparing" lost={lost()} again={load} />
            </div>
          }
        >
          <p class={['changes-said', { quiet: said() === '' }]} role="status">
            {said()}
            <Show when={undoable()}>
              <button type="button" class="btn small" onClick={undo}>
                <Icon of={Undo2} size={14} /> Undo
              </button>
            </Show>
          </p>
          <Show
            when={count() > 0}
            fallback={
              <div class="changes-none">
                <p>
                  <strong>Nothing is different</strong>
                </p>
                <p class="hint">
                  {nameOf(ends().from)} and {ends().to === NOW ? 'the design as it is now' : nameOf(ends().to)} are the
                  same.
                </p>
              </div>
            }
          >
            <div class="changes-body">
              <nav class="changes-list" aria-label="What is different" ref={list} onKeyDown={walkList}>
                <For each={GROUPS.filter((g) => itemsOf(found(), g.id).length > 0)} keyed={(g) => g.id}>
                  {(g) => (
                    <section>
                      <h3>
                        {g().text} <span class="hint">{itemsOf(found(), g().id).length}</span>
                      </h3>
                      <Rows
                        all={itemsOf(found(), g().id)}
                        picked={picked()?.group === g().id && !picked()?.layer ? (picked()?.id ?? '') : ''}
                        pick={(id) => setPicked({ group: g().id, id, layer: '' })}
                        inner={(one) =>
                          picked()?.group === g().id && picked()?.id === one.id ? (one.layers ?? []) : []
                        }
                        layer={picked()?.layer}
                        pickLayer={pickLayer}
                      />
                    </section>
                  )}
                </For>
              </nav>
              <Show when={isDrawn()}>
                <section class="changes-stage" aria-label="Before and after">
                  <Sides pictures={pictures()} over={over()} picked={about()?.id ?? ''} pick={pickLayer} />
                </section>
              </Show>
              <section class={['changes-about', { whole: !isDrawn() }]} aria-label="What is different in it">
                <Show when={about()}>
                  {(it) => (
                    <>
                      <h3>
                        {it().title} <span class={['how', it().how]}>{HOWS[it().how]}</span>
                      </h3>
                      <Show when={edits().length > 0}>
                        <dl class="edits">
                          <For each={edits()} keyed={(e) => e.key}>
                            {(e) => (
                              <div data-key={e().key}>
                                <dt>{wordsOf(e().key, titleOf)}</dt>
                                <Show when={it().how !== 'new'}>
                                  <dd>
                                    <span class="side-name">Before</span>
                                    <Value of={e().key} is={e().was} />
                                  </dd>
                                </Show>
                                <Show when={it().how !== 'gone'}>
                                  <dd>
                                    <span class="side-name">After</span>
                                    <Value of={e().key} is={e().now} />
                                  </dd>
                                </Show>
                              </div>
                            )}
                          </For>
                        </dl>
                      </Show>
                      <Show when={edits().length === 0 && it().how === 'different' && it().layers?.length}>
                        <p class="hint">Pick a layer to see what is different in it.</p>
                      </Show>
                      <Trouble of={work} />
                      <Show when={s.may && it().how !== 'new'}>
                        <Act of={work} text={`Bring back this ${what()}`} now="Bringing it back" do={bringBack} />
                      </Show>
                    </>
                  )}
                </Show>
              </section>
            </div>
          </Show>
        </Show>
      </dialog>
    </Portal>
  )
}
