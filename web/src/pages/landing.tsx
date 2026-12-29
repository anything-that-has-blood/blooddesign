import { Copy } from 'bloodicons/nodes'
import { For, Show } from 'solid-js'
import { DEMO, HANDLE, NAME, SOURCE } from '../brand'
import { me } from '../me'
import { at, leaving } from '../route'
import { copyText, Icon, LookButton, Way } from '../ui'
import { Papers } from './papers'
import './landing.css'

const points = [
  ['Any model', 'Anthropic, OpenAI, Gemini, Mistral, OpenRouter, or a model on your own computer.'],
  ['Open to your agents', 'Claude Code, Codex and Cursor connect over MCP. They read, draw and check their work.'],
  ['Real layers', 'What an agent draws has the same layers that you move by hand.'],
  ['Real CSS', 'Take out HTML or React that looks like the canvas.'],
  ['Phone, tablet and desktop', 'Versions of one frame that keep only their differences.'],
  ['Figma files', 'Bring in a .fig file, with its components and text.'],
]
const plans = [
  {
    name: 'Free',
    about: 'To find out',
    facts: ['3 designs', '2 seats', '25 runs a month with our model', 'Your own models without limit'],
  },
  {
    name: 'Pro',
    about: 'For daily work',
    facts: ['Designs without limit', '3 seats', '500 runs a month', 'Versions for 90 days'],
  },
  {
    name: 'Team',
    about: 'For a whole company',
    facts: ['Designs without limit', '50 seats', '2,000 runs a month', 'Versions for ten years'],
  },
]

const install = `curl -fsSL ${SOURCE}/releases/latest/download/install.sh | sh\nblooddesign local`
const connect = `claude mcp add --transport http ${HANDLE} ${location.origin}/mcp`

export function Landing() {
  return (
    <div class="landing">
      <header>
        <a class="brand" href={at('/')}>
          <img src={at('/icon.svg')} alt="" width="28" height="28" /> {NAME}
        </a>
        <nav>
          <Show when={me()?.sells}>
            <a class="quiet wide-only" href="#plans">
              Plans
            </a>
          </Show>
          <a class="quiet wide-only" href={`${SOURCE}/blob/main/changelogs/README.md`}>
            Changelog
          </a>
          <LookButton />
          <a class={DEMO ? 'btn' : 'btn wide-only'} href={SOURCE}>
            GitHub
          </a>
          <Show when={!DEMO}>
            <a class="btn" href="/login">
              Log in
            </a>
          </Show>
          <Way class="btn main wide-only" to="/try" text="Try the editor" />
        </nav>
      </header>
      <section class="hero">
        <h1>Ask an agent to draw it. Change every layer by hand.</h1>
        <div class="pitch">
          <p>A design tool where you and any AI model work on the same canvas.</p>
          <div class="calls">
            <Way class="btn main" to="/try" text="Try it without an account" />
            <Show
              when={me()?.open}
              fallback={
                <a class="btn" href={DEMO ? '#run' : '#agents'}>
                  {DEMO ? 'Run it on your computer' : 'Connect your agent'}
                </a>
              }
            >
              <a class="btn" href="/signup">
                Sign up
              </a>
            </Show>
          </div>
          <Show when={!DEMO && me()?.open === false}>
            <p class="hint">New accounts are by invitation only for now.</p>
          </Show>
        </div>
      </section>
      <a class="editor-picture" href={at('/try')} aria-label="Open the editor with this design">
        <Show when={leaving() === '/try'}>
          <span class="going-there" role="status">
            <i class="spin" /> Opening the editor
          </span>
        </Show>
        <For each={['light', 'dark']}>
          {(look) => (
            <picture class={look}>
              <source media="(width < 760px)" srcset={at(`/start/phone-${look}.webp`)} width="780" height="1046" />
              <img
                src={at(`/start/editor-${look}.webp`)}
                alt="The editor with the screens of a travel app"
                width="2160"
                height="1365"
                loading={look === 'dark' ? 'lazy' : 'eager'}
              />
            </picture>
          )}
        </For>
      </a>
      <section class="points">
        <For each={points}>
          {([title, text]) => (
            <article>
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          )}
        </For>
      </section>
      <Show when={!DEMO}>
        <section class="wire" id="agents">
          <div>
            <h2>Connect your coding agent</h2>
            <p>One line connects it. It asks you to log in, and works in the workspace that you choose.</p>
            <Show when={me()?.guests}>
              <a href="/try?connect">No account? Connect it to the demo</a>
            </Show>
          </div>
          <Command text={connect} />
        </section>
      </Show>
      <section class="wire" id="run">
        <div>
          <h2>Run it on your own computer</h2>
          <p>One program. No account, and your designs stay with you.</p>
          <a href={`${SOURCE}#on-a-server-for-a-team`}>Or on a server, for a team</a>
        </div>
        <Command text={install} />
      </section>
      <Show when={me()?.sells}>
        <section class="prices" id="plans">
          <h2>Plans</h2>
          <ul>
            <For each={plans}>
              {(p) => (
                <li>
                  <h3>{p.name}</h3>
                  <p>{p.about}</p>
                  <ul>
                    <For each={p.facts}>{(f) => <li>{f}</li>}</For>
                  </ul>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
      <footer>
        <span>MIT licence</span>
        <a href={SOURCE}>GitHub</a>
        <a href={`${SOURCE}/blob/main/changelogs/README.md`}>Changelog</a>
        <Papers />
      </footer>
    </div>
  )
}

function Command(props: { text: string }) {
  return (
    <div class="command">
      <code class="mono">{props.text}</code>
      <button type="button" class="btn plain icon" title="Copy" aria-label="Copy" onClick={() => copyText(props.text)}>
        <Icon of={Copy} size={18} />
      </button>
    </div>
  )
}
