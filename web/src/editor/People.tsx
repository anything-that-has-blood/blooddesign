import { Users } from 'bloodicons/nodes'
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'
import { me } from '../me'
import { colorOf, deviceName, Face, Icon } from '../ui'
import type { Studio, Visitor } from './studio'

/** How many faces the button shows before it only counts. */
const FACES = 3
const WIDE = 280

/** Who has this design open, and the way to go along with one of them. */
export function People(props: { s: Studio }) {
  const { s } = props
  const [place, setPlace] = createSignal<{ x: number; y: number }>()
  let button: HTMLButtonElement | undefined
  const all = () => s.visitors.see()
  const own = () => (me()?.local ? deviceName() : s.opened.me.name)

  const close = (back = false) => {
    setPlace(undefined)
    if (back) button?.focus({ preventScroll: true })
  }
  const toggle = () => {
    if (place() || !button) return close()
    const at = button.getBoundingClientRect()
    setPlace({ x: Math.max(8, Math.min(at.right - WIDE, innerWidth - WIDE - 8)), y: at.bottom + 8 })
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !place()) return
    e.stopPropagation()
    close(true)
  }
  addEventListener('keydown', onKey, true)
  onCleanup(() => removeEventListener('keydown', onKey, true))

  createEffect(
    () => all().length === 0,
    (isAlone) => {
      if (isAlone) close()
    },
  )

  const pageOf = (v: Visitor) => {
    const { page, pages } = s.about.see()
    if (v.page === page) return 'On this page'
    const name = pages.find((p) => p.id === v.page)?.name
    return name ? `On ${name}` : 'On another page'
  }
  const about = (v: Visitor) => [v.agent ? 'Agent' : '', pageOf(v)].filter(Boolean).join(' · ')

  return (
    <Show when={all().length > 0}>
      <div class="here keep">
        <button
          type="button"
          ref={(el) => {
            button = el
          }}
          class="btn plain faces"
          title="Who is here"
          aria-label={`Who is here: you and ${all().length} more`}
          aria-expanded={place() ? 'true' : 'false'}
          onClick={toggle}
        >
          <span class="some">
            <For each={all().slice(0, FACES)} keyed={(v) => v.visit}>
              {(v) => <Face name={v().name} color={v().colour} />}
            </For>
            <Show when={all().length > FACES}>
              <span class="count">+{all().length - FACES}</span>
            </Show>
          </span>
          <span class="brief">
            <Icon of={Users} />
            <span class="count">{all().length + 1}</span>
          </span>
        </button>
        <Show when={place()}>
          {(at) => (
            <>
              {/* A touch outside only closes the list. */}
              <button type="button" class="people-behind" tabindex="-1" aria-label="Close" onClick={() => close()} />
              <section
                class="menu people"
                aria-label="Who is here"
                style={{ left: `${at().x}px`, top: `${at().y}px`, width: `${WIDE}px` }}
              >
                <h2>Who is here</h2>
                <ul>
                  <li class="one">
                    <Face name={own()} color={colorOf(own())} />
                    <span class="who">
                      <b>{own()}</b>
                      <small>You</small>
                    </span>
                  </li>
                  <For each={all()} keyed={(v) => v.visit}>
                    {(v) => {
                      const isLed = () => s.following.see() === v().visit
                      const isBehind = () => v().follows === s.visit
                      return (
                        <li>
                          <button
                            type="button"
                            class="one"
                            aria-label={isLed() ? `Stop following ${v().name}` : `Follow ${v().name}`}
                            aria-pressed={isLed() ? 'true' : 'false'}
                            disabled={isBehind()}
                            onClick={() => {
                              s.follow(isLed() ? '' : v().visit)
                              close()
                            }}
                          >
                            <Face name={v().name} color={v().colour} />
                            <span class="who">
                              <b>{v().name}</b>
                              <small>{about(v())}</small>
                            </span>
                            <span class="deed">{isBehind() ? 'Follows you' : isLed() ? 'Stop' : 'Follow'}</span>
                          </button>
                        </li>
                      )
                    }}
                  </For>
                </ul>
              </section>
            </>
          )}
        </Show>
      </div>
    </Show>
  )
}
