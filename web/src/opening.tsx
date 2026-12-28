import type { Element as View } from 'solid-js'
import { onCleanup, Show } from 'solid-js'
import { Act, useWork } from './ui'
import './opening.css'

const LOOP = 1440
/** Something that opens at once shows nothing. */
const PATIENCE = 200
const DROP = 'M3 0h2v2H3zM2 2h4v2H2zM1 4h6v1H1zM0 5h8v2H0zM0 7h1v1H0zM2 7h6v1H2zM0 8h2v1H0zM3 8h5v1H3zM1 9h6v1H1z'
let begun = 0
let ended = Number.NEGATIVE_INFINITY

const Drop = () => (
  <svg viewBox="0 0 8 10" aria-hidden="true">
    <path d={DROP} />
  </svg>
)

/** The logo while something opens. When one wait follows another, it goes on where the last one was. */
export function Opening(props: { what: string }) {
  const now = performance.now()
  // The next one may be made before the last one is gone.
  if (!document.querySelector('.opening') && now - ended > 100) begun = now
  onCleanup(() => {
    ended = performance.now()
  })
  return (
    <div
      class="opening"
      role="status"
      aria-label={props.what}
      style={{ '--since': `${-Math.round(now % LOOP)}ms`, '--wait': `${Math.round(begun + PATIENCE - now)}ms` }}
    >
      <div class="faint">
        <Drop />
      </div>
      <div class="cup">
        <div class="blood">
          <Drop />
        </div>
      </div>
      <i class="nw" />
      <i class="ne" />
      <i class="sw" />
      <i class="se" />
    </div>
  )
}

/** A page that still loads: the logo in its middle, or why it did not work and a way to try again. */
export function Wait(props: { what: string; lost: string; again: () => unknown; children?: View }) {
  const work = useWork()
  return (
    <div class="wait">
      <Show when={props.lost} fallback={<Opening what={props.what} />}>
        <div class="lost">
          <p role="alert">{props.lost}</p>
          <Act of={work} text="Try again" now="Loading" do={props.again} />
          {props.children}
        </div>
      </Show>
    </div>
  )
}
