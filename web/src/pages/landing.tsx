import type { IconNode } from 'lucide'
import { Bot, Cable, Code, Copy, LibraryBig, MousePointer2, Square, Type, Users } from 'lucide'
import { For, Show } from 'solid-js'
import { DEMO, HANDLE, NAME, SOURCE } from '../brand'
import { offered } from '../insights'
import { me } from '../me'
import { at } from '../route'
import { copyText, Icon, LookButton } from '../ui'
import { Papers } from './papers'
import './landing.css'

const points: { icon: IconNode; title: string; text: string }[] = [
  {
    icon: Bot,
    title: 'Any model',
    text: 'Anthropic, OpenAI, Gemini, Mistral, OpenRouter, or a model on your own computer. Bring a key and change your mind any day.',
  },
  {
    icon: MousePointer2,
    title: 'A real canvas',
    text: 'Frames, layouts, components, pages, comments. What an agent draws is made of the same layers that you move by hand.',
  },
  {
    icon: Cable,
    title: 'Open to your agents',
    text: 'Claude Code, Codex or Cursor connect over MCP. They read the design, draw in it, look at the result, and see what you have picked.',
  },
  {
    icon: Code,
    title: 'It is CSS all the way',
    text: 'No export that guesses. Every layer is an element with real styles, so the React or HTML that you take out is what you saw.',
  },
  {
    icon: LibraryBig,
    title: 'A library to pick from',
    text: 'Change the look of a whole design with one click. Moves, pieces and rules tell any agent what good work is, and you can add your own.',
  },
  {
    icon: Users,
    title: 'Made for teams',
    text: 'Work in one design at the same time. Workspaces, roles, invitations, shared design systems, and links for everyone else.',
  },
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

const command = DEMO
  ? `curl -fsSL ${SOURCE}/releases/latest/download/install.sh | sh\nblooddesign local`
  : `claude mcp add --transport http ${HANDLE} ${location.origin}/mcp`

export function Landing() {
  return (
    <div class="landing">
      <header>
        <a class="brand" href={at('/')}>
          <img src={at('/icon.svg')} alt="" width="28" height="28" /> {NAME}
        </a>
        <nav>
          <Show when={me()?.sells}>
            <a href="#plans">Plans</a>
          </Show>
          <LookButton />
          <a class="btn" href={DEMO ? SOURCE : '/login'}>
            {DEMO ? 'GitHub' : 'Log in'}
          </a>
          <a class="btn main wide-only" href={at('/try')}>
            Try the editor
          </a>
        </nav>
      </header>
      <section class="hero">
        <div class="pitch">
          <h1>One canvas. Every layer editable.</h1>
          <p>
            Ask any AI model to draw a design. Then move a layer, change a colour or edit the layout with your team.
          </p>
          <div class="row wrap">
            <a class="btn main large" href={at('/try')}>
              Try it without an account
            </a>
            <Show when={me()?.open}>
              <a class="btn large" href="/signup">
                Sign up
              </a>
            </Show>
          </div>
          <Show when={!DEMO && me()?.open === false}>
            <p class="hint">New accounts are by invitation only for now.</p>
          </Show>
          <a href="#agents">{DEMO ? 'Run it on your own computer' : 'Connect your coding agent'}</a>
        </div>
        <Demo />
      </section>
      <section class="points">
        <For each={points}>
          {(p) => (
            <article>
              <Icon of={p.icon} size={20} />
              <h2>{p.title}</h2>
              <p>{p.text}</p>
            </article>
          )}
        </For>
      </section>
      <section class="wire" id="agents">
        <div>
          <h2>{DEMO ? 'Run it on your own computer' : 'Your coding agent can already use it'}</h2>
          <p>
            {DEMO
              ? 'One line installs it, the other starts it. There is no account, and your designs stay on your computer.'
              : 'One line connects it. It asks you to log in, and works in the workspace that you choose.'}
          </p>
          <Show when={me()?.guests}>
            <a href="/try?connect">No account? Connect it to the demo</a>
          </Show>
          <Show when={DEMO}>
            <a href={`${SOURCE}#on-a-server-for-a-team`}>Or on a server, for a team</a>
          </Show>
        </div>
        <div class="command">
          <code class="mono">{command}</code>
          <button type="button" class="btn small" onClick={() => copyText(command)}>
            <Icon of={Copy} size={14} /> Copy
          </button>
        </div>
      </section>
      <section class="last">
        <h2>See for yourself</h2>
        <p>The whole editor opens in your browser with a design to change. No account, and nothing to install.</p>
        <a class="btn main large" href={at('/try')}>
          Try it without an account
        </a>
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
      <Show when={me()?.papers?.length || me()?.contact || offered()}>
        <footer>
          <Papers />
        </footer>
      </Show>
    </div>
  )
}

const steps = [
  { id: 'ask', text: 'Ask the agent' },
  { id: 'size', text: 'Resize by hand' },
  { id: 'colour', text: 'Change a colour' },
]

/** One small task on the canvas, in three steps that the visitor chooses. Style sheets do all of it. */
function Demo() {
  return (
    <fieldset class="demo" aria-label="A design in three steps">
      <For each={steps}>
        {(step) => (
          <input
            type="radio"
            name="step"
            id={`step-${step.id}`}
            class={`step-${step.id}`}
            checked={step.id === 'size'}
          />
        )}
      </For>
      <div class="demo-side" aria-hidden="true">
        <p class="by">You</p>
        <p>Make a ticket for the 19:40 ferry.</p>
        <p class="by">Agent</p>
        <p>Done. It is one frame with four layers, and it uses your values.</p>
        <ul>
          <li>
            <Icon of={Square} size={13} /> Ticket
          </li>
          <For each={['Title', 'Departure', 'Route']}>
            {(name) => (
              <li class="deep">
                <Icon of={Type} size={13} /> {name}
              </li>
            )}
          </For>
          <li class="deep picked">
            <Icon of={Square} size={13} /> Button
          </li>
        </ul>
      </div>
      <div class="demo-stage" aria-hidden="true">
        <div class="ferry">
          <span class="tag agent">Agent</span>
          <small>Evening ferry</small>
          <strong>19:40</strong>
          <div>
            <span>Harbour north</span>
            <span>Lighthouse pier</span>
          </div>
          <b>
            Hold a seat
            <i class="corners" />
            <em class="wide">272 × 44</em>
            <em class="paint">Coral</em>
            <span class="tag you">You</span>
          </b>
        </div>
      </div>
      <div class="demo-steps">
        <For each={steps}>{(step) => <label for={`step-${step.id}`}>{step.text}</label>}</For>
      </div>
    </fieldset>
  )
}
