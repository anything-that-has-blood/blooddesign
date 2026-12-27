import { For, Show } from 'solid-js'
import type { Page, Screen } from './engine'

/** Chooses frames of all pages, one at a time or a whole page at once. */
export function Screens(props: { pages: Page[]; all: Screen[]; chosen: string[]; set: (chosen: string[]) => void }) {
  const groups = () =>
    props.pages
      .map((page) => ({ page, screens: props.all.filter((l) => l.page === page.id) }))
      .filter((g) => g.screens.length > 0)
  const turn = (screens: Screen[], on: boolean) => {
    const ids = screens.map((l) => l.id)
    props.set([...props.chosen.filter((id) => !ids.includes(id)), ...(on ? ids : [])])
  }
  return (
    <div class="screens">
      <For each={groups()}>
        {({ page, screens }) => (
          <fieldset class="stack">
            <Show when={groups().length > 1}>
              <label class="row">
                <input
                  type="checkbox"
                  checked={screens.every((l) => props.chosen.includes(l.id))}
                  onChange={(e) => turn(screens, e.currentTarget.checked)}
                />
                <strong>{page.name}</strong>
              </label>
            </Show>
            <div class={groups().length > 1 ? 'stack inside' : 'stack'}>
              <For each={screens}>
                {(l) => (
                  <label class="row">
                    <input
                      type="checkbox"
                      checked={props.chosen.includes(l.id)}
                      onChange={(e) => turn([l], e.currentTarget.checked)}
                    />
                    <span>{l.title}</span>
                    <Show when={l.w > 0}>
                      <span class="hint">{[l, ...(l.sizes ?? [])].map((z) => Math.round(z.w)).join(', ')} px</span>
                    </Show>
                  </label>
                )}
              </For>
            </div>
          </fieldset>
        )}
      </For>
    </div>
  )
}
