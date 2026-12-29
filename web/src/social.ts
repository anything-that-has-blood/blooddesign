import { type Me, post } from './api'

export type Kind = 'google' | 'github'

const names: Record<Kind, string> = { google: 'Google', github: 'GitHub' }

export const nameOf = (kind: Kind) => names[kind]
export const isKind = (text: string): text is Kind => text in names

type Begun = { key: string; next: string }

/** Goes to Google or GitHub, which come back to /with/KIND in this tab. */
export async function leave(kind: Kind, next: string, email = '') {
  const { url, key } = await post<{ url: string; key: string }>('/leave', { kind })
  const begun: Begun = { key, next }
  sessionStorage.setItem(kind, JSON.stringify(begun))
  location.href = `${url}&${new URLSearchParams({ prompt: 'select_account', ...(email ? { login_hint: email } : {}) })}`
}

/** Ends what `leave` began, and says who is here and where they wanted to go. */
export async function comeBack(kind: Kind): Promise<{ me: Me; next: string }> {
  const kept = sessionStorage.getItem(kind)
  sessionStorage.removeItem(kind)
  const back = new URLSearchParams(location.search)
  const begun: Begun | null = JSON.parse(kept ?? 'null')
  const code = back.get('code')
  if (!begun?.key || !code) throw new Error('The login did not end. Try again.')
  const got = await post<{ secret?: string; error?: string }>('/social', {
    kind,
    key: begun.key,
    state: back.get('state') ?? '',
    code,
  })
  if (!got.secret) throw new Error(got.error ?? 'The login did not end. Try again.')
  return { me: await post<Me>('/enter', { secret: got.secret }), next: begun.next }
}

const REPOSITORIES = 'repositories'

/** Goes to GitHub to show which repositories a design can live in. It comes back to /with/repositories in this tab. */
export async function leaveForRepos(file: string) {
  const { link } = await post<{ link: string }>(`/files/${file}/github/leave`)
  sessionStorage.setItem(REPOSITORIES, file)
  location.href = link
}

/** Ends what `leaveForRepos` began, and says where to go on. */
export async function comeBackWithRepos(): Promise<string> {
  const back = new URLSearchParams(location.search)
  const code = back.get('code')
  if (!code) throw new Error('GitHub did not say which repositories are yours. Try again.')
  const got = await post<{ file?: string; error?: string }>('/github/repos', { state: back.get('state') ?? '', code })
  if (!got.file) throw new Error(got.error ?? 'GitHub gave no answer. Try again.')
  return designFor(got.file)
}

const designFor = (file: string) => `/d/${file}?github`

/** The design in this tab that somebody left for GitHub. */
export const leftDesign = () => {
  const file = sessionStorage.getItem(REPOSITORIES)
  return file ? designFor(file) : '/'
}
