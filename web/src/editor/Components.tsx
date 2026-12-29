import { RefreshCw } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js'
import { get, post, type System } from '../api'
import { Act, menuUnder, Trouble, tell, tellWhy, useWork } from '../ui'
import { ComponentPicture } from './ComponentPicture'
import * as todo from './commands'
import type { Component, Parts } from './engine'
import type { Studio } from './studio'
import { grouped } from './variants'

const heads = (parts: Parts): Component[] =>
  parts.nodes
    .filter((n) => n.parent === '')
    .map((n) => ({
      id: n.id,
      name: n.name || 'Component',
      family: n.family ?? '',
      variant: n.variant ?? '',
      origin: `${parts.system}/${parts.edition}`,
    }))

/** The components of this design and of the design systems of the workspace. A click puts a copy on the canvas. */
export function Components(props: { s: Studio }) {
  const { s } = props
  const [systems, setSystems] = createSignal<System[]>([])
  const [shown, setShown] = createSignal('')
  const [parts, setParts] = createSignal<Parts>()
  const base = `/workspaces/${s.opened.card.workspace}/systems`
  createEffect(s.edition.see, () => {
    if (s.stays) get<System[]>(base).then(setSystems, tellWhy)
  })
  const others = () => systems().filter((it) => it.id !== s.card.see().source)
  const open = () => {
    const all = others()
    const own = s.card.see().system
    return all.find((it) => it.id === shown()) ?? all.find((it) => it.id === own) ?? all.find((it) => it.size > 0)
  }
  createEffect(open, (system) => {
    setParts(undefined)
    if (system)
      get<Parts>(`${base}/${system.id}/parts`).then((all) => {
        s.engine('shelf', all)
        setParts(all)
      }, tellWhy)
  })
  const theme = () => (s.dark.now ? 'dark' : '')
  const own = createMemo(() => grouped(s.about.see().components.filter((c) => c.origin === '')))
  const theirs = createMemo(() => {
    const all = parts()
    return all ? grouped(heads(all)) : []
  })
  /** Design systems of which this design has components that are older than the newest edition. */
  const stale = createMemo(() =>
    systems().filter((it) =>
      s.about.see().components.some((c) => {
        const [id, edition] = c.origin.split('/')
        return id === it.id && Number(edition) < it.edition
      }),
    ),
  )
  const take = (id: string) => {
    const from = parts()
    if (!from) return
    const [here] = s.engine('adopt', { parts: from, ids: [id] })
    s.changed()
    s.drawNow()
    if (here) todo.place(s, here)
    if (s.card.now.system !== '') return
    s.card.set({ ...s.card.now, system: from.system })
    post(`/files/${s.file}/system`, { id: from.system, values: false }).catch(tellWhy)
  }
  const renews = useWork()
  const renew = async (system: System) => {
    const fresh = await get<Parts>(`${base}/${system.id}/parts`)
    s.engine('renew', fresh)
    s.changed()
    s.drawNow()
    tell(`The components of ${system.name} are up to date. You can undo that.`)
  }
  const list = (all: ReturnType<typeof grouped>, html: (id: string) => string, use: (id: string) => void) => (
    <ul class="component-list">
      <For each={all} keyed={(g) => g.first.id}>
        {(g) => (
          <li>
            <button type="button" title="Put a copy on the canvas" disabled={!s.may} onClick={() => use(g().first.id)}>
              <ComponentPicture s={s} html={() => html(g().first.id)} />
              <span>{g().name}</span>
              <Show when={g().count > 1}>
                <small>{g().count} variants</small>
              </Show>
            </button>
          </li>
        )}
      </For>
    </ul>
  )
  return (
    <>
      <For each={stale()} keyed={(it) => it.id}>
        {(system) => (
          <div class="stale">
            <p>{system().name} has a new edition.</p>
            <Act
              of={renews}
              what={system().id}
              class="btn small"
              icon={RefreshCw}
              text="Update"
              now="Updating"
              disabled={!s.may}
              do={() => renew(system())}
            />
            <Trouble of={renews} />
          </div>
        )}
      </For>
      <section>
        <h3>This design</h3>
        <Show when={s.card.see().source !== ''}>
          <p class="hint">
            It is the source of a design system. Change its values and components, then click Publish. The other designs
            can take the new edition.
          </p>
        </Show>
        <Show
          when={own().length > 0}
          fallback={<p class="hint">Pick a frame and choose “Make a component”. Then its copies follow each change.</p>}
        >
          {list(
            own(),
            (id) => s.engine('html', { ids: [id], title: '', theme: theme(), use: 'play' }),
            (id) => todo.place(s, id),
          )}
        </Show>
      </section>
      <Show when={s.stays && (s.card.see().source === '' || others().length > 0)}>
        <section>
          <h3 class="with-pick">
            {open()?.name ?? 'Design systems'}
            <Show when={others().length > 1}>
              <button
                type="button"
                class="btn plain small"
                onClick={(e) =>
                  menuUnder(
                    e,
                    others().map((it) => ({ text: it.name, do: () => setShown(it.id) })),
                  )
                }
              >
                Another
              </button>
            </Show>
          </h3>
          <Show
            when={theirs().length > 0}
            fallback={
              <Show
                when={open()}
                fallback={
                  <p class="hint">
                    A design system gives the same components to all designs.{' '}
                    <a href={`/w/${s.opened.card.workspace}/systems`}>Make one</a>
                  </p>
                }
              >
                <p class="hint">It has no components yet. Make some in its source, and publish it.</p>
              </Show>
            }
          >
            {list(theirs(), (id) => s.engine('shelf_html', { id, theme: theme() }), take)}
          </Show>
        </section>
      </Show>
    </>
  )
}
