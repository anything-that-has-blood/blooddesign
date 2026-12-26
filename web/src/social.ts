import { type Me, post } from './api'

export type Kind = 'google' | 'github'

const doors: Record<Kind, { name: string; address: string; scope: string }> = {
  google: { name: 'Google', address: 'https://accounts.google.com/o/oauth2/v2/auth', scope: 'openid email profile' },
  github: { name: 'GitHub', address: 'https://github.com/login/oauth/authorize', scope: 'read:user user:email' },
}

export const nameOf = (kind: Kind) => doors[kind].name
export const isKind = (text: string): text is Kind => text in doors

type Begun = { state: string; verifier: string; next: string }

const base64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const chance = () => base64(crypto.getRandomValues(new Uint8Array(32)))

/** Goes to Google or GitHub, which come back to /with/KIND in this tab. */
export async function leave(kind: Kind, id: string, next: string, email = '') {
  const begun: Begun = { state: chance(), verifier: chance(), next }
  sessionStorage.setItem(kind, JSON.stringify(begun))
  const proof = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(begun.verifier))
  location.href = `${doors[kind].address}?${new URLSearchParams({
    client_id: id,
    redirect_uri: `${location.origin}/with/${kind}`,
    response_type: 'code',
    scope: doors[kind].scope,
    state: begun.state,
    code_challenge: base64(new Uint8Array(proof)),
    code_challenge_method: 'S256',
    prompt: 'select_account',
    ...(email ? { login_hint: email } : {}),
  })}`
}

/** Ends what `leave` began, and says who is here and where they wanted to go. */
export async function comeBack(kind: Kind): Promise<{ me: Me; next: string }> {
  const kept = sessionStorage.getItem(kind)
  sessionStorage.removeItem(kind)
  const back = new URLSearchParams(location.search)
  const begun: Begun | null = JSON.parse(kept ?? 'null')
  const code = back.get('code')
  // Another state means that somebody else began this, to log you in as them.
  if (!begun || !code || back.get('state') !== begun.state) throw new Error('The login did not end. Try again.')
  const got = await post<{ secret?: string; error?: string }>('/social', { kind, code, verifier: begun.verifier })
  if (!got.secret) throw new Error(got.error ?? 'The login did not end. Try again.')
  return { me: await post<Me>('/enter', { secret: got.secret }), next: begun.next }
}
