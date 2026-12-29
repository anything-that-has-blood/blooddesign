import { createSignal, onSettled, type Element as Piece, Show } from 'solid-js'
import { get, type Me, post, why } from '../api'
import { NAME } from '../brand'
import { me, welcome } from '../me'
import { go } from '../route'
import { comeBack, comeBackWithRepos, isKind, type Kind, leave, leftDesign, nameOf } from '../social'
import { Act, Doing, Way as Link, Trouble as Refused, useWork } from '../ui'
import { Papers } from './papers'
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
const safe = (to: string) => (/^\/(?![/\\])/.test(to) ? to : '/')
const next = () => safe(new URLSearchParams(location.search).get('next') ?? '')

const Card = (props: { title: string; children: Piece }) => (
  <main class="sign">
    <a class="brand" href="/">
      <img src="/icon.svg" alt="" width="28" height="28" /> {NAME}
    </a>
    <div class="stack card">
      <h1>{props.title}</h1>
      {props.children}
    </div>
  </main>
)

const Trouble = (props: { text: string }) => (
  <Show when={props.text}>
    <p class="trouble" role="alert">
      {props.text}
    </p>
  </Show>
)

/** Where a mailed link leads. It waits for a click, because programs that check mails open links too. */
export function Enter(props: { secret: string }) {
  const [trouble, setTrouble] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const enter = () => {
    setBusy(true)
    post<Me>('/enter', { secret: props.secret })
      .then(
        (got) => {
          welcome(got)
          go(next(), true)
        },
        () => setTrouble('This link has ended, or it was used already. Ask for a new one.'),
      )
      .finally(() => setBusy(false))
  }
  return (
    <Card title="Welcome">
      <Trouble text={trouble()} />
      <Show
        when={!trouble()}
        fallback={
          <a class="btn main large" href="/login">
            Get a new link
          </a>
        }
      >
        <button class="btn main large" type="button" disabled={busy()} onClick={enter}>
          Log in
        </button>
      </Show>
    </Card>
  )
}

/** Where a link leads that makes one account: the first one of a service, or one that its operator invited. */
export function Start(props: { secret: string }) {
  const [pass, setPass] = createSignal<{ kind: string; email: string }>()
  const [ended, setEnded] = createSignal(false)
  const work = useWork()
  onSettled(() => {
    get<{ kind: string; email: string }>(`/welcome/${props.secret}`).then(setPass, () => setEnded(true))
  })
  const quick = () => Boolean(me()?.mail || me()?.google || me()?.github)
  const send = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '')
    work.run(async () => {
      welcome(
        await post<Me>(`/welcome/${props.secret}`, {
          email: field('email'),
          name: field('name'),
          password: field('password'),
        }),
      )
      await go('/', true)
    })
  }
  return (
    <Card title={pass()?.kind === 'first' ? 'Make the first account' : 'Make an account'}>
      <Show when={ended()}>
        <Trouble text="This link has ended, or it was used already. Ask whoever runs this server for a new one." />
      </Show>
      <Show when={pass()}>
        {(p) => (
          <form class="stack" onSubmit={send}>
            <Show when={p().kind === 'first'}>
              <p>It runs this server: it can invite and block people, but it sees no designs of others.</p>
            </Show>
            <label class="label">
              Email
              <input
                class="input"
                name="email"
                type="email"
                autocomplete="email"
                required
                readonly={p().email !== ''}
                value={p().email}
              />
              <Show when={quick() && p().email === ''}>
                <span class="hint">You log in with this address from now on, so look at it twice.</span>
              </Show>
            </label>
            <label class="label">
              Name
              <input class="input" name="name" autocomplete="name" required maxlength="80" />
            </label>
            <Show when={!quick()}>
              <label class="label">
                Password
                <input
                  class="input"
                  name="password"
                  type="password"
                  required
                  minlength={10}
                  autocomplete="new-password"
                />
                <span class="hint">At least 10 characters</span>
              </label>
            </Show>
            <Refused of={work} />
            <Act of={work} class="btn main large" text="Make an account" now="Making it" />
          </form>
        )}
      </Show>
    </Card>
  )
}

/** Where Google and GitHub send people back to. */
export function ComeBack(props: { kind: string }) {
  const [trouble, setTrouble] = createSignal('')
  onSettled(() => {
    if (!isKind(props.kind)) setTrouble('There is nothing here.')
    else
      comeBack(props.kind).then(
        (back) => {
          welcome(back.me)
          go(safe(back.next), true)
        },
        (error) => setTrouble(why(error)),
      )
  })
  return (
    <Card title={trouble() ? 'Not logged in' : 'One moment'}>
      <Trouble text={trouble()} />
      <Show when={trouble()}>
        <a class="btn main large" href="/login">
          Try again
        </a>
      </Show>
    </Card>
  )
}

/** Where GitHub sends somebody back to who wants to connect a design with a repository. */
export function ComeBackWithRepos() {
  const [trouble, setTrouble] = createSignal('')
  onSettled(() => {
    comeBackWithRepos().then(
      (to) => go(to, true),
      (error) => setTrouble(why(error)),
    )
  })
  return (
    <Card title={trouble() ? 'Not connected' : 'Looking at your repositories'}>
      <Trouble text={trouble()} />
      <Show when={trouble()}>
        <a class="btn main large" href={leftDesign()}>
          Back to the design
        </a>
      </Show>
    </Card>
  )
}

const Mark = (props: { of: Kind }) => (
  <Show
    when={props.of === 'google'}
    fallback={
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
        />
      </svg>
    }
  >
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path
        fill="#ea4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285f4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#fbbc05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34a853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  </Show>
)

export function Sign(props: { way: Way; secret?: string }) {
  const [trouble, setTrouble] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [sent, setSent] = createSignal(false)
  const [offer, setOffer] = createSignal<{ name: string; email: string; role: string }>()
  const [known, setKnown] = createSignal(false)
  const [listed, setListed] = createSignal(false)
  const welcomes = () => props.way === 'signup' || props.way === 'join'
  const closed = () => props.way === 'signup' && me()?.open === false && !listed()
  /** Whether people show who they are without a password here. */
  const quick = () => Boolean(me()?.mail || me()?.google || me()?.github)
  const after = () => (props.way === 'join' ? `/join/${props.secret}` : next())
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
      if (quick()) {
        await post('/link', { email: field('email'), name: field('name'), next: after() })
        setSent(true)
        return
      }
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
      welcome(got)
      if (props.way === 'join') await accept()
      else await go(next(), true)
    } catch (error) {
      const text = why(error)
      setTrouble(way() === 'login' && text === 'Log in first.' ? 'The address or the password is not right.' : text)
    } finally {
      setBusy(false)
    }
  }

  /** The login elsewhere that somebody is on the way to. */
  const [doors, setDoors] = createSignal('')
  const Door = (door: { kind: Kind; id: string | undefined }) => (
    <Show when={door.id}>
      <button
        class="btn large"
        type="button"
        disabled={busy() || doors() !== ''}
        aria-busy={doors() === door.kind ? 'true' : undefined}
        onClick={() => {
          setDoors(door.kind)
          leave(door.kind, after(), offer()?.email).catch((e) => {
            setDoors('')
            setTrouble(why(e))
          })
        }}
      >
        <Show when={doors() === door.kind} fallback={<Mark of={door.kind} />}>
          <i class="spin" />
        </Show>{' '}
        Continue with {nameOf(door.kind)}
      </button>
    </Show>
  )

  return (
    <main class="sign">
      <a class="brand" href="/">
        <img src="/icon.svg" alt="" width="28" height="28" /> {NAME}
      </a>
      <form class="stack" onSubmit={send}>
        <h1>
          {offer()
            ? `Join ${offer()?.name}`
            : closed()
              ? 'Invite only'
              : titles[quick() && !welcomes() ? 'login' : props.way]}
        </h1>
        <Show when={closed()}>
          <p>
            New accounts are by invitation only for now. Ask somebody with an account to invite you, and open the link
            that you get.
            <Show when={me()?.contact}>
              {(address) => (
                <>
                  {' '}
                  You can also write to <a href={`mailto:${address()}`}>{address()}</a>.
                </>
              )}
            </Show>
          </p>
        </Show>
        <Show when={trouble()}>
          <p class="trouble" role="alert">
            {trouble()}
          </p>
        </Show>
        <Show when={sent()}>
          <p>
            {quick()
              ? 'If this address may come in, a link is on its way. It works once, within 15 minutes.'
              : 'If there is an account with this address, a link is on its way. It works for one hour.'}
          </p>
        </Show>
        <Show
          when={props.way === 'join' && me()?.user}
          fallback={
            <Show when={!sent() && !closed()}>
              <Show when={quick()}>
                <Door kind="google" id={me()?.google} />
                <Door kind="github" id={me()?.github} />
                <Show when={me()?.mail && (me()?.google || me()?.github)}>
                  <p class="or">or</p>
                </Show>
              </Show>
              <Show when={quick() ? me()?.mail : way() !== 'reset'}>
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
              <Show when={quick() ? me()?.mail && welcomes() : way() === 'signup'}>
                <label class="label">
                  Name
                  <input class="input" name="name" autocomplete="name" required maxlength="80" />
                </label>
              </Show>
              <Show when={!quick() && way() !== 'forgot'}>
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
              <Show when={!quick() || me()?.mail}>
                <button class="btn main large" type="submit" disabled={busy()}>
                  <Doing
                    busy={busy()}
                    text={
                      quick()
                        ? 'Mail me a link to log in'
                        : way() === 'forgot'
                          ? 'Send me a link'
                          : way() === 'reset'
                            ? 'Keep this password'
                            : titles[way()]
                    }
                    now={quick() || way() === 'forgot' ? 'Sending' : way() === 'login' ? 'Logging in' : 'Saving'}
                  />
                </button>
              </Show>
            </Show>
          }
        >
          <Show
            when={!offer() || offer()?.email === me()?.user?.email}
            fallback={
              <p>
                This invitation is for {offer()?.email}, and you are logged in as {me()?.user?.email}. Log out first,
                and open the link again.
              </p>
            }
          >
            <button
              class="btn main large"
              type="button"
              disabled={busy()}
              onClick={() => {
                setBusy(true)
                accept().catch((e) => {
                  setBusy(false)
                  setTrouble(why(e))
                })
              }}
            >
              <Doing busy={busy()} text={`Join as ${me()?.user?.name}`} now="Joining" />
            </button>
          </Show>
        </Show>
        <Show when={props.way === 'login' || props.way === 'signup'}>
          <Link class={closed() ? 'btn main large' : 'btn large'} to="/try" text="Try it without an account" />
        </Show>
        <p class="hint">
          <Show when={props.way === 'login'}>
            <Show when={!quick()}>
              <a href="/forgot">Forgot the password?</a> ·{' '}
            </Show>
            <a href={`/signup${location.search}`}>Make an account</a>
          </Show>
          <Show when={props.way === 'signup' || props.way === 'forgot'}>
            <a href={`/login${location.search}`}>Log in</a>
          </Show>
          <Show when={closed()}>
            {' · '}
            <button class="btn plain small" type="button" onClick={() => setListed(true)}>
              My address is on the list
            </button>
          </Show>
          <Show when={props.way === 'join' && !me()?.user && !quick()}>
            <button class="btn plain small" type="button" onClick={() => setKnown(!known())}>
              {known() ? 'I need an account' : 'I have an account'}
            </button>
          </Show>
        </p>
      </form>
      <p class="hint papers">
        <Papers />
      </p>
    </main>
  )
}
