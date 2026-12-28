import { render } from '@solidjs/web'
import { createEffect, createMemo, createSignal, Loading, lazy, Match, onSettled, Show, Switch } from 'solid-js'
import { Opening } from './opening'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import { why } from './api'
import { DEMO } from './brand'
import './look.css'
import { me, refresh } from './me'
import { AskInsights } from './pages/ask-insights'
import { Consent } from './pages/consent'
import { Desk } from './pages/desk'
import { Landing } from './pages/landing'
import { ComeBack, Enter, Sign } from './pages/sign'
import { at as address, go, loadsLater, path } from './route'
import { Menus, Toasts } from './ui'

const editor = () => import('./editor/Editor')
const trial = () => import('./pages/try')
const Editor = lazy(() => editor().then((m) => ({ default: m.Editor })))
const Try = lazy(() => trial().then((m) => ({ default: m.Try })))
const Shared = lazy(() => import('./pages/shared').then((m) => ({ default: m.Shared })))
loadsLater('d', editor)
loadsLater('try', trial)

function App() {
  const [trouble, setTrouble] = createSignal('')
  const at = createMemo(() => path().split('/').filter(Boolean))
  // The demo has no more than these two.
  const first = () => (DEMO && at().length > 0 && at()[0] !== 'try' ? 'nothing' : (at()[0] ?? ''))
  const second = () => at()[1] ?? ''
  onSettled(() => {
    refresh().catch((error) => setTrouble(why(error)))
  })
  // Whoever has to log in first comes back to where they wanted to go.
  createEffect(
    () => {
      const now = me()
      if (!now) return ''
      const inside = ['w', 'd', 'authorize'].includes(first())
      if (inside && !now.user) return `/login?next=${encodeURIComponent(location.pathname + location.search)}`
      if (now.local && ['login', 'signup', 'forgot'].includes(first())) return '/'
      const home = now.workspaces[0]
      if (first() === '' && now.user && home) return `/w/${home.id}`
      return ''
    },
    (to) => {
      if (to) go(to, true)
    },
  )
  return (
    <>
      <Show when={me()} fallback={<div class="wait">{trouble() || <Opening what="Loading" />}</div>}>
        <Loading
          fallback={
            <div class="wait">
              <Opening what="Loading" />
            </div>
          }
        >
          <Switch
            fallback={
              <div class="wait">
                <p>
                  There is nothing here. <a href={address('/')}>Go to the start</a>
                </p>
              </div>
            }
          >
            <Match when={first() === '' && !me()?.user}>
              <Landing />
            </Match>
            <Match when={first() === ''}>
              <div class="wait" />
            </Match>
            <Match when={first() === 'login'}>
              <Sign way="login" />
            </Match>
            <Match when={first() === 'signup'}>
              <Sign way="signup" />
            </Match>
            <Match when={first() === 'forgot'}>
              <Sign way="forgot" />
            </Match>
            <Match when={first() === 'reset'}>
              <Sign way="reset" secret={second()} />
            </Match>
            <Match when={first() === 'enter'}>
              <Enter secret={second()} />
            </Match>
            <Match when={first() === 'with'}>
              <ComeBack kind={second()} />
            </Match>
            <Match when={first() === 'join'}>
              <Sign way="join" secret={second()} />
            </Match>
            <Match when={first() === 'try'}>
              <Try />
            </Match>
            <Match when={first() === 's'}>
              <Shared link={second()} />
            </Match>
            <Match when={first() === 'authorize' && me()?.user}>
              <Consent />
            </Match>
            <Match when={first() === 'w' && me()?.user}>
              <Desk workspace={second()} tab={at()[2] ?? 'files'} file={at()[3] ?? ''} />
            </Match>
            <Match when={first() === 'd' && me()?.user}>
              <Editor file={second()} />
            </Match>
          </Switch>
        </Loading>
      </Show>
      <AskInsights />
      <Menus />
      <Toasts />
    </>
  )
}

const root = document.getElementById('root')
if (root) render(() => <App />, root)
