import { render } from '@solidjs/web'
import { createEffect, createMemo, createSignal, Loading, lazy, Match, onSettled, Show, Switch } from 'solid-js'
import { Opening, Wait } from './opening'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import { why } from './api'
import './base.css'
import './look.css'
import { me, refresh } from './me'
import { AskInsights } from './pages/ask-insights'
import { Consent } from './pages/consent'
import { Desk } from './pages/desk'
import { ComeBack, ComeBackWithRepos, Enter, Sign, Start } from './pages/sign'
import { CODE_MS, go, loadsLater, path, within } from './route'
import { Menus, Toasts } from './ui'

const editor = () => import('./editor/Editor')
const trial = () => import('./pages/try')
/** Stands in for a view whose code did not come. Browsers keep the failure, so only a new page tries again. */
const unloaded = () => ({
  default: () => (
    <Wait
      what="Loading"
      lost="This page did not load. Check the connection and try again."
      again={() => location.reload()}
    />
  ),
})
const Editor = lazy(() => within(CODE_MS, editor()).then((m) => ({ default: m.Editor }), unloaded))
const Try = lazy(() => within(CODE_MS, trial()).then((m) => ({ default: m.Try }), unloaded))
const Shared = lazy(() => within(CODE_MS, import('./pages/shared')).then((m) => ({ default: m.Shared }), unloaded))
const FromCode = lazy(() =>
  within(CODE_MS, import('./pages/fromcode')).then((m) => ({ default: m.FromCode }), unloaded),
)
loadsLater('d', editor)
loadsLater('try', trial)

/** Where this page was loaded. The server answers `/` with the landing page for whoever has no session, so the app sees that address
 * without a user only where the server has no landing page. */
const landed = location.pathname
const FRONT = 'the landing page'

function App() {
  const [trouble, setTrouble] = createSignal('')
  const at = createMemo(() => path().split('/').filter(Boolean))
  const first = () => at()[0] ?? ''
  const second = () => at()[1] ?? ''
  const load = () => refresh().catch((error) => setTrouble(why(error)))
  onSettled(() => {
    load()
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
      if (first() === '' && !now.user) return landed === '/' ? '/login' : FRONT
      return ''
    },
    (to) => {
      if (to === FRONT) location.replace('/')
      else if (to) go(to, true)
    },
  )
  return (
    <>
      <Show when={me()} fallback={<Wait what="Loading" lost={trouble()} again={load} />}>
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
                  There is nothing here. <a href="/">Go to the start</a>
                </p>
              </div>
            }
          >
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
            <Match when={first() === 'with' && second() === 'repositories' && me()?.user}>
              <ComeBackWithRepos />
            </Match>
            <Match when={first() === 'welcome'}>
              <Start secret={second()} />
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
            <Match when={first() === 'w' && at()[2] === 'from-code' && me()?.user}>
              <FromCode workspace={second()} id={at()[3] ?? ''} />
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
