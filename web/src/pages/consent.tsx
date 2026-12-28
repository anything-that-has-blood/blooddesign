import { createSignal, For, onSettled, Show } from 'solid-js'
import { get, post } from '../api'
import { NAME } from '../brand'
import { me } from '../me'
import { Act, Trouble, useWork } from '../ui'
import './sign.css'

/** An app asks to work here. Nothing happens until somebody says so. */
export function Consent() {
  const asked = new URLSearchParams(location.search)
  const field = (name: string) => asked.get(name) ?? ''
  const [app, setApp] = createSignal('')
  const [trouble, setTrouble] = createSignal('')
  const [workspace, setWorkspace] = createSignal(me()?.workspaces[0]?.id ?? '')
  const host = URL.canParse(field('redirect_uri')) ? new URL(field('redirect_uri')).host : ''

  onSettled(() => {
    get<{ name: string }>(`/apps/${encodeURIComponent(field('client_id'))}`).then(
      (it) => setApp(it.name),
      () => setTrouble('This app is not known here. Connect it again.'),
    )
  })
  const allows = useWork()
  const allow = () =>
    post<{ link: string }>('/apps', {
      client_id: field('client_id'),
      redirect_uri: field('redirect_uri'),
      code_challenge: field('code_challenge'),
      state: field('state'),
      workspace: workspace(),
    }).then(({ link }) => {
      location.href = link
      // The other page is on its way, so the button stays as it is.
      return new Promise(() => undefined)
    })

  return (
    <main class="sign">
      <span class="brand">
        <img src="/icon.svg" alt="" width="28" height="28" /> {NAME}
      </span>
      <div class="stack">
        <h1>{app() ? `Let ${app()} work here?` : 'An app wants to work here'}</h1>
        <Show when={trouble()}>
          <p class="trouble" role="alert">
            {trouble()}
          </p>
        </Show>
        <Show when={app()}>
          <p>
            It can read, draw and change designs in the workspace below, and do what you can do there. It goes back to{' '}
            <strong>{host}</strong> afterwards. Say yes only if you have just connected it yourself.
          </p>
          <label class="label">
            Workspace
            <select class="input" onChange={(e) => setWorkspace(e.currentTarget.value)}>
              <For each={me()?.workspaces}>{(w) => <option value={w.id}>{w.name}</option>}</For>
            </select>
          </label>
          <Act of={allows} class="btn main large" text="Let it work here" now="Connecting" do={allow} />
          <Trouble of={allows} />
          <a class="btn large" href="/">
            No
          </a>
          <p class="hint">You are {me()?.user?.email}. You can take this back at any time under MCP and keys.</p>
        </Show>
      </div>
    </main>
  )
}
