import { CornerUpLeft, Monitor, Plus, Smartphone, Tablet } from 'lucide'
import { For, Show } from 'solid-js'
import { type Choice, Icon, tell } from '../ui'
import { showPicked } from './commands'
import type { Layer, Seen, Size } from './engine'
import { Part } from './fields'
import type { Studio } from './studio'

export const sizes: { id: Size; text: string; wide: number; icon: typeof Tablet; few: string }[] = [
  { id: 'tablet', text: 'Tablet', wide: 834, icon: Tablet, few: 'tablets' },
  { id: 'phone', text: 'Phone', wide: 390, icon: Smartphone, few: 'phones' },
]
export const sizeOf = (size: Size) => sizes.find((z) => z.id === size)

/** The versions of a frame for other sizes. */
export const versionsOf = (layers: Layer[], id: string) => layers.filter((l) => l.size !== '' && l.of === id)

/** The sizes that a frame can still get: smaller ones than itself. */
export const missing = (layers: Layer[], layer: Layer | undefined, wide: number) => {
  if (layer?.depth !== 0 || layer.kind !== 'frame') return []
  const there = versionsOf(layers, layer.id)
  return sizes.filter((z) => wide > z.wide * 1.2 && !there.some((l) => l.size === z.id))
}

export const addSize = (s: Studio, id: string, size: Size) => {
  const [made] = s.engine('size', { id, size })
  if (!made) return
  s.changed()
  s.drawNow()
  s.pick([id, made])
  showPicked(s)
  s.pick([made])
}

export const sizeChoices = (s: Studio, id: string): Choice[] =>
  (s.may
    ? missing(
        s.layers.now,
        s.layers.now.find((l) => l.id === id),
        s.canvas.box(id)?.w ?? 0,
      )
    : []
  ).map((z) => ({ text: `Add ${z.id}`, icon: z.icon, do: () => addSize(s, id, z.id) }))

/** What a frame is called next to its versions, and what each version is called. */
export const badgeOf = (layers: Layer[], layer: Layer, wide: number): string => {
  const own = layer.size && sizeOf(layer.size)
  if (own) return `${own.text} ${Math.round(wide)}`
  return versionsOf(layers, layer.id).length > 0 ? `Desktop ${Math.round(wide)}` : ''
}

const go = (s: Studio, id: string) => {
  s.pick([id])
  showPicked(s, 1)
}

/** The sizes of the picked frame: those that it has, and those that it can get. */
export function SizesPart(props: { s: Studio; layer: Layer | undefined }) {
  const { s } = props
  const id = () => (props.layer?.size ? props.layer.of : (props.layer?.id ?? ''))
  const there = () => versionsOf(s.layers.see(), id())
  const more = () => {
    s.beat.see()
    const all = s.layers.see()
    const its = all.find((l) => l.id === id())
    return s.may ? missing(all, its, s.canvas.box(id())?.w ?? 0) : []
  }
  return (
    <Show when={props.layer && (there().length > 0 || more().length > 0)}>
      <Part title="Sizes">
        <Show when={there().length > 0}>
          <div class="sizes">
            <button type="button" class={{ on: props.layer?.id === id() }} onClick={() => go(s, id())}>
              <span>
                <Icon of={Monitor} size={14} /> Desktop
              </span>
              <span class="hint">All sizes follow it</span>
            </button>
            <For each={sizes.filter((z) => there().some((l) => l.size === z.id))} keyed={(z) => z.id}>
              {(z) => {
                const its = () => there().find((l) => l.size === z().id)?.id ?? ''
                return (
                  <button type="button" class={{ on: props.layer?.id === its() }} onClick={() => go(s, its())}>
                    <span>
                      <Icon of={z().icon} size={14} /> {z().text}
                    </span>
                  </button>
                )
              }}
            </For>
          </div>
        </Show>
        <Show when={more().length > 0}>
          <div class="row">
            <For each={more()} keyed={(z) => z.id}>
              {(z) => (
                <button type="button" class="btn small" onClick={() => addSize(s, id(), z().id)}>
                  <Icon of={Plus} size={14} /> Add {z().id}
                </button>
              )}
            </For>
          </div>
        </Show>
        <Show when={there().length === 0}>
          <p class="hint">The same layers, arranged for a smaller screen. What you change here changes there, too.</p>
        </Show>
      </Part>
    </Show>
  )
}

/** Says that a change stays at this size, and lets it go to all sizes, or away. */
export function SizeNote(props: { s: Studio; seen: Seen }) {
  const { s } = props
  const size = () => sizeOf(props.seen.size)
  const root = () => (props.seen.inside ? (s.picked.see()[0] ?? '').split('/')[0] : props.seen.node.id) ?? ''
  const settle = (keep: boolean) => {
    if (!s.engine('settle', { id: root(), child: props.seen.inside, keep })) return
    s.changed()
    tell(keep ? 'All sizes have it now.' : 'It is as on Desktop again.')
  }
  const fit = () => {
    if (s.engine('fit', { id: root() })) s.changed()
    else tell('Everything has its place already.')
  }
  const main = () => {
    const of = s.layers.now.find((l) => l.id === root())?.of ?? ''
    go(s, props.seen.inside || of)
  }
  const none = () => props.seen.differs.length === 0
  return (
    <div class="size-note">
      <strong>
        <Icon of={size()?.icon ?? Smartphone} size={14} /> {size()?.text} only
      </strong>
      <p>
        What you change here stays on {size()?.few}. Everything else follows Desktop.
        <Show when={!none()}>
          {' '}
          {props.seen.differs.length === 1
            ? 'One thing is different here.'
            : `${props.seen.differs.length} things are different here.`}
        </Show>
      </p>
      <Show when={s.may}>
        <div class="row">
          <button type="button" class="btn small" disabled={none()} onClick={() => settle(true)}>
            Use on all sizes
          </button>
          <button type="button" class="btn small" disabled={none()} onClick={() => settle(false)}>
            Back to Desktop
          </button>
        </div>
        <div class="row">
          <button type="button" class="btn plain small" onClick={main}>
            <Icon of={CornerUpLeft} size={14} /> Show it on Desktop
          </button>
          <Show when={!props.seen.inside}>
            <button
              type="button"
              class="btn plain small"
              title="Arranges what is new on Desktop. What you changed here stays."
              onClick={fit}
            >
              Fit new layers
            </button>
          </Show>
        </div>
      </Show>
    </div>
  )
}
