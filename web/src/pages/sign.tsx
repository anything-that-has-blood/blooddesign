import { createSignal, onSettled, Show } from 'solid-js'
import { type Me, post, why } from '../api'
import { NAME } from '../brand'
import { me, welcome } from '../me'
import { go } from '../route'
import './sign.css'

type Way = 'login' | 'signup' | 'forgot' | 'reset' | 'join'

const titles: Record<Way, string> = {
  login: 'Log in',
  signup: 'Make an account',
  forgot: 'Choose a new password',
  reset: 'Choose a new password',
  join: 'Join a workspace',
}

/** Where to go after the login: only ever a place in this page. */
const next = () => {
  const to = new URLSearchParams(location.search).get('next') ?? ''
  return to.startsWith('/') && !to.startsWith('//') ? to : '/'
}

export function Sign(props: { way: Way; secret?: string }) {
  const [trouble, setTrouble] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [sent, setSent] = createSignal(false)
  const [offer, setOffer] = createSignal<{ name: string; email: string; role: string }>()
  const [known, setKnown] = createSignal(false)
  const way = () => (props.way === 'join' ? (known() ? 'login' : 'signup') : props.way)

  onSettled(() => {
    if (props.way === 'join')
      fetch(`/api/offers/${props.secret}`).then(async (res) => {
        if (res.ok) setOffer(await res.json())
        else setTrouble('This invitation has ended. Ask for a new one.')
      })
  })

  const accept = async () => {
    const { id } = await post<{ id: string }>(`/offers/${props.secret}`)
    location.href = `/w/${id}`
  }

  const send = async (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '')
    setBusy(true)
    setTrouble('')
    try {
      if (way() === 'forgot') {
        await post('/forgot', { email: field('email') })
        setSent(true)
        return
      }
      const body =
        way() === 'reset'
          ? { secret: props.secret, password: field('password') }
          : { email: field('email'), name: field('name'), password: field('password'), invitation: props.secret ?? '' }
      const got = await post<Me>(way() === 'reset' ? '/reset' : `/${way()}`, body)
      if (!got.user) {
        setSent(true)
        return
      }
      welcome(got)
      if (props.way === 'join') await accept()
      else go(next(), true)
    } catch (error) {
      const text = why(error)
      setTrouble(way() === 'login' && text === 'Log in first.' ? 'The address or the password is not right.' : text)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main class="sign">
      <a class="brand" href="/">
        <img src="/icon.svg" alt="" width="28" height="28" /> {NAME}
      </a>
      <form class="stack" onSubmit={send}>
        <h1>{offer() ? `Join ${offer()?.name}` : titles[props.way]}</h1>
        <Show when={props.way === 'signup' && me()?.open === false}>
          <p class="hint">
            New accounts are not open to everyone here. Your address must be on the list, or you need an invitation.
          </p>
        </Show>
        <Show when={trouble()}>
          <p class="trouble" role="alert">
            {trouble()}
          </p>
        </Show>
        <Show when={sent()}>
          <p>
            {way() === 'signup'
              ? 'A link is on its way to this address. Choose your password there within one hour.'
              : 'If there is an account with this address, a link is on its way. It works for one hour.'}
          </p>
        </Show>
        <Show
          when={props.way === 'join' && me()?.user}
          fallback={
            <Show when={!sent()}>
              <Show when={way() !== 'reset'}>
                <label class="label">
                  Email
                  <input
                    class="input"
                    name="email"
                    type="email"
                    autocomplete="email"
                    required
                    value={offer()?.email ?? ''}
                  />
                </label>
              </Show>
              <Show when={way() === 'signup'}>
                <label class="label">
                  Name
                  <input class="input" name="name" autocomplete="name" required maxlength="80" />
                </label>
              </Show>
              <Show when={way() !== 'forgot'}>
                <label class="label">
                  Password
                  <input
                    class="input"
                    name="password"
                    type="password"
                    required
                    minlength={way() === 'login' ? undefined : 10}
                    autocomplete={way() === 'login' ? 'current-password' : 'new-password'}
                  />
                  <Show when={way() !== 'login'}>
                    <span class="hint">At least 10 characters</span>
                  </Show>
                </label>
              </Show>
              <button class="btn main large" type="submit" disabled={busy()}>
                {way() === 'forgot' ? 'Send me a link' : way() === 'reset' ? 'Keep this password' : titles[way()]}
              </button>
            </Show>
          }
        >
          <button class="btn main large" type="button" onClick={() => accept().catch((e) => setTrouble(why(e)))}>
            Join as {me()?.user?.name}
          </button>
        </Show>
        <p class="hint">
          <Show when={props.way === 'login'}>
            <a href="/forgot">Forgot the password?</a> · <a href={`/signup${location.search}`}>Make an account</a>
          </Show>
          <Show when={props.way === 'signup' || props.way === 'forgot'}>
            <a href={`/login${location.search}`}>Log in</a>
          </Show>
          <Show when={props.way === 'join' && !me()?.user}>
            <button class="btn plain small" type="button" onClick={() => setKnown(!known())}>
              {known() ? 'I need an account' : 'I have an account'}
            </button>
          </Show>
        </p>
      </form>
    </main>
  )
}
