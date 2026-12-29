import { Check, Copy } from 'bloodicons/nodes'
import { createSignal, Show } from 'solid-js'
import { copyText, Doing, Icon, Sheet } from '../ui'
import { GUEST_SERVER, guestWays } from '../ways'
import { Pick } from './fields'
import type { Studio } from './studio'

export type Guest = { key: string; until: number }

const task = (tool: string) =>
  `Use the MCP server ${tool}. Call list_designs and read the design. Draw a second version of the first screen next to it, in another style, and look at the result.`

/** Lets somebody without an account connect their own agent to the design in `/try`. */
export function ConnectSheet(props: {
  s: Studio
  guest: Guest | undefined
  begin: () => Promise<void>
  close: () => void
}) {
  const [busy, setBusy] = createSignal(false)
  const [way, setWay] = createSignal('claude')
  const all = () => guestWays(props.guest?.key ?? '')
  const how = () => all().find((w) => w.id === way())
  const words = () => task(GUEST_SERVER)
  const begin = () => {
    setBusy(true)
    props.begin().finally(() => setBusy(false))
  }
  return (
    <Sheet title="Connect your agent" wide close={props.close}>
      <Show
        when={props.guest}
        fallback={
          <div class="stack">
            <p>Your coding agent draws on this canvas, and you see each change at once. No account is needed.</p>
            <p class="hint">
              For this, a copy of the design goes to this server. It is deleted after 24 hours, and this browser keeps
              the design. Do not put anything secret into it.
            </p>
            <button type="button" class="btn main" disabled={busy()} onClick={begin}>
              <Doing busy={busy()} text="Make a key for my agent" now="Making the key" />
            </button>
          </div>
        }
      >
        <ol class="build">
          <li>
            <h3>Connect it</h3>
            <div class="stack">
              <Pick title="Agent" value={way()} options={all().map((w) => ({ id: w.id, text: w.name }))} set={setWay} />
              <div class="row">
                <input
                  class="input mono"
                  readonly
                  aria-label="How to connect it"
                  value={how()?.text ?? ''}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button type="button" class="btn" onClick={() => copyText(how()?.text ?? '')}>
                  <Icon of={Copy} size={14} /> Copy
                </button>
              </div>
              <p class="hint">
                {how()?.next} The key opens only this design, until{' '}
                {new Date(props.guest?.until ?? 0).toLocaleString(undefined, {
                  weekday: 'long',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                .
              </p>
            </div>
          </li>
          <li class={props.s.reader.see() ? 'done' : ''}>
            <h3>Give it something to do</h3>
            <div class="stack">
              <textarea class="input" readonly aria-label="The task" value={words()} rows="4" />
              <div class="row">
                <button type="button" class="btn main" onClick={() => copyText(words(), 'Paste it into your agent.')}>
                  <Icon of={Copy} /> Copy the task
                </button>
                <span class="hint" role="status">
                  <Show when={props.s.reader.see()} fallback="Paste it into your agent. You see here when it comes.">
                    <Icon of={Check} size={14} /> Your agent is here. Close this and watch it draw.
                  </Show>
                </span>
              </div>
            </div>
          </li>
        </ol>
      </Show>
    </Sheet>
  )
}
