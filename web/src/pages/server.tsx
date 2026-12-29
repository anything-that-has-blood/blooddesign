import { createSignal, For, onSettled, Show } from 'solid-js'
import { ago, get, post, why } from '../api'
import { me } from '../me'
import { Wait } from '../opening'
import { Act, Face, Trouble, tell, useWork } from '../ui'
import { Head, Secret } from './settings'

type Account = {
  email: string
  name: string
  created: number
  operator: boolean
  blocked: boolean
  workspaces: number
  designs: number
  bytes: number
}
type Status = {
  version: string
  accounts: number
  active: number
  workspaces: number
  designs: number
  file_bytes: number
  database_bytes: number
  runs: number
  tokens_in: number
  tokens_out: number
  waiting: number
  running: number
  mail: boolean
  people: Account[]
  notes: { kind: string; words: string; at: number }[]
}
type Outcome = { words: string; link: string }

const size = (bytes: number) => (bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${Math.round(bytes / 1e6)} MB`)

const some = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

/** For operators: how the whole service is doing, and who has an account. It shows no designs of others. */
export function Server() {
  const [status, setStatus] = createSignal<Status>()
  const [lost, setLost] = createSignal('')
  const [outcome, setOutcome] = createSignal<Outcome>()
  const load = () => get<Status>('/server').then(setStatus, (error) => setLost(why(error)))
  onSettled(() => {
    load()
  })
  const order = async (what: string, who: string, on = true) => {
    const got = await post<Outcome>('/server', { what, who, on })
    if (got.link) setOutcome(got)
    else tell(got.words)
    await load()
  }
  const inviting = useWork()
  const unsharing = useWork()
  const send =
    (work: ReturnType<typeof useWork>, what: string) => (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
      e.preventDefault()
      const box = e.currentTarget
      const who = String(new FormData(box).get('who') ?? '')
      work.run(async () => {
        await order(what, who)
        box.reset()
      })
    }
  return (
    <Show when={status()} fallback={<Wait what="Loading" lost={lost()} again={load} />}>
      {(s) => (
        <>
          <Head
            part
            title="This server"
            about={`Version ${s().version || 'of a build'}. ${some(s().accounts, 'account')}, ${s().active} of them here in the last 7 days. ${some(s().workspaces, 'workspace')} with ${some(s().designs, 'design')}, ${size(s().file_bytes)} of files and ${size(s().database_bytes)} of database. This month: ${some(s().runs, 'run')} with the model for all. Now: ${some(s().running, 'job')} at work, ${s().waiting} waiting.`}
          />
          <form class="row line-form" onSubmit={send(inviting, 'invite')}>
            <input class="input" type="email" name="who" required placeholder="name@company.com" aria-label="Email" />
            <Act of={inviting} class="btn main" text="Make a link for an account" now="Making a link" />
            <Trouble of={inviting} />
          </form>
          <ul class="lines">
            <For each={s().people} keyed={(p) => p.email}>
              {(p) => {
                const work = useWork()
                const about = () =>
                  [
                    p().email,
                    `${some(p().designs, 'design')}, ${size(p().bytes)}`,
                    p().operator ? 'operator' : '',
                    p().blocked ? 'blocked' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                return (
                  <li>
                    <Face name={p().name} />
                    <div class="name">
                      <strong>{p().name}</strong>
                      <span class="hint">{about()}</span>
                    </div>
                    <Show when={p().email !== me()?.user?.email}>
                      <Act
                        of={work}
                        what="operator"
                        class="btn small push"
                        text={p().operator ? 'End operator' : 'Make operator'}
                        now="Saving"
                        sure={
                          p().operator ? '' : `${p().name} can then see all accounts, invite and block people. Go on?`
                        }
                        do={() => order('operator', p().email, !p().operator)}
                      />
                      <Show when={!p().operator}>
                        <Act
                          of={work}
                          what="block"
                          class="btn small"
                          text={p().blocked ? 'Let in again' : 'Block'}
                          now="Saving"
                          sure={p().blocked ? '' : `Log ${p().name} out everywhere, and end all their keys?`}
                          do={() => order('block', p().email, !p().blocked)}
                        />
                      </Show>
                    </Show>
                    <Trouble of={work} />
                  </li>
                )
              }}
            </For>
          </ul>
          <Head
            part
            title="Shared links"
            about="Take down a link that shows something it should not. The design itself stays with its workspace."
          />
          <form class="row line-form" onSubmit={send(unsharing, 'unshare')}>
            <input class="input" name="who" required placeholder={`${location.origin}/s/…`} aria-label="Shared link" />
            <Act of={unsharing} class="btn" text="Take down" now="Taking down" />
            <Trouble of={unsharing} />
          </form>
          <Show when={s().notes.length > 0}>
            <Head part title="What happened" about="Mail that did not arrive, and what operators did, for 90 days." />
            <ul class="lines">
              <For each={s().notes}>
                {(n) => (
                  <li>
                    <div class="name">
                      <span>{n.words}</span>
                      <span class="hint">{ago(n.at)}</span>
                    </div>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show when={outcome()}>
            {(o) => <Secret text={o().link} about={o().words} close={() => setOutcome(undefined)} />}
          </Show>
        </>
      )}
    </Show>
  )
}
