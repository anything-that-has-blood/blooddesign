import { Show } from 'solid-js'
import type { Studio } from './studio'

/** What the pen can do now, and the buttons for fingers, which have no keys. */
export function PenBar(props: { s: Studio }) {
  const { s } = props
  const pen = () => {
    const now = s.sketch.see()
    return now?.of === 'pen' ? now : undefined
  }
  const points = () => {
    const now = s.sketch.see()
    return now?.of === 'points' ? now : undefined
  }
  return (
    <>
      <Show when={s.may && s.tool.see() === 'pen'}>
        <div class="pen-bar" role="toolbar" aria-label="Pen">
          <Show when={pen()} fallback={<p>Click for a corner, drag for a curve.</p>}>
            <button type="button" class="btn small" onClick={() => s.shapes?.back()}>
              Take back
            </button>
            <button
              type="button"
              class="btn small"
              disabled={(pen()?.knots ?? 0) < 2}
              onClick={() => s.shapes?.finish(true)}
            >
              Close
            </button>
            <button type="button" class="btn small main" onClick={() => s.shapes?.finish()}>
              Done
            </button>
          </Show>
        </div>
      </Show>
      <Show when={points()}>
        {(now) => (
          <div class="pen-bar" role="toolbar" aria-label="Points">
            <Show when={now().chosen} fallback={<p>Drag a point, or press the path to add one.</p>}>
              <button type="button" class="btn small" onClick={() => s.shapes?.switch()}>
                {now().soft ? 'Make a corner' : 'Make it smooth'}
              </button>
              <button type="button" class="btn small" onClick={() => s.shapes?.cut()}>
                Delete the point
              </button>
            </Show>
            <button type="button" class="btn small main" onClick={() => s.shapes?.close()}>
              Done
            </button>
          </div>
        )}
      </Show>
    </>
  )
}
