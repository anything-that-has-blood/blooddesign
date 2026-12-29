import { Plus } from 'bloodicons/nodes'
import { createEffect, createSignal, For, Show } from 'solid-js'
import { Icon, openMenu } from '../ui'
import { Naming } from './Layers'
import type { Studio } from './studio'

/** The pages of the design as tabs above the canvas. A guest sees them only when there is a choice. */
export function Pages(props: { s: Studio }) {
  const { s } = props
  const [naming, setNaming] = createSignal('')
  let bar: HTMLElement | undefined
  const pages = () => s.about.see().pages
  const add = () => {
    const id = s.fresh()
    s.change([{ op: 'add_page', page: { id, name: `Page ${pages().length + 1}` } }])
    s.drawNow()
    s.turnTo(id)
  }
  createEffect(
    () => s.about.see().page,
    () => {
      bar?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    },
  )
  return (
    <Show when={s.may || pages().length > 1}>
      <nav class="pages" aria-label="Pages" ref={bar}>
        <For each={pages()}>
          {(page) => (
            <Show
              when={naming() === page.id}
              fallback={
                <button
                  type="button"
                  aria-pressed={s.about.see().page === page.id ? 'true' : 'false'}
                  onClick={() => s.about.now.page !== page.id && s.turnTo(page.id)}
                  onDblClick={() => s.may && setNaming(page.id)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    if (!s.may) return
                    openMenu(e.clientX, e.clientY, [
                      { text: 'Rename', do: () => setNaming(page.id) },
                      ...(pages().length > 1
                        ? [
                            {
                              text: 'Delete the page',
                              danger: true,
                              do: () => {
                                s.change([{ op: 'remove_page', id: page.id }])
                                if (s.about.now.page === page.id) s.turnTo('')
                              },
                            },
                          ]
                        : []),
                    ])
                  }}
                >
                  {page.name}
                </button>
              }
            >
              <Naming
                value={page.name}
                done={(name) => {
                  setNaming('')
                  if (name && name !== page.name) s.change([{ op: 'name_page', id: page.id, name }])
                }}
              />
            </Show>
          )}
        </For>
        <Show when={s.may}>
          <button type="button" class="add" title="New page" aria-label="New page" onClick={add}>
            <Icon of={Plus} size={14} />
          </button>
        </Show>
      </nav>
    </Show>
  )
}
