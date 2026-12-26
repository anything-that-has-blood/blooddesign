import { createSignal } from 'solid-js'

type Details = Record<string, string | number | boolean>
type Payload = { url?: string; referrer?: string; title?: string; id?: string }
type Person = { id: string; email: string }

declare global {
  interface Window {
    umamiConfig?: {
      websiteId: string
      hostUrl: string
      excludeSearch: boolean
      excludeHash: boolean
      beforeSend: (type: string, payload: Payload) => Payload | undefined
    }
    umami?: { track: (name: string, details?: Details) => void; identify: (details: Details) => void }
  }
}

/** Where the proxy in front of the server leads to Umami. */
const HOME = '/u'
const KEPT = 'insights'

const kept = localStorage.getItem(KEPT)
let agreed = kept === 'yes'
let person: Person | undefined
let introduced = ''
let website = ''

const [offered, setOffered] = createSignal(false)
const [asking, setAsking] = createSignal(false)

/** Whether this server has insights, and whether the question about them is open. */
export { asking, offered }

export const askAgain = () => setAsking(true)

/** The view that an address leads to, without the ids and secrets in it. */
const viewOf = (address: string): string => {
  const [view = '', , part = ''] = new URL(address, location.origin).pathname.split('/').slice(1)
  return `/${[view, part].filter(Boolean).join('/')}`
}

const cameFrom = (address: string): string => {
  if (!address) return ''
  const { origin } = new URL(address, location.origin)
  return origin === location.origin ? viewOf(address) : origin
}

const beforeSend = (_type: string, payload: Payload): Payload | undefined =>
  agreed
    ? {
        ...payload,
        url: viewOf(payload.url ?? ''),
        referrer: cameFrom(payload.referrer ?? ''),
        title: '',
        id: person?.id,
      }
    : undefined

const introduce = () => {
  if (!agreed || !person || introduced === person.id || !window.umami) return
  introduced = person.id
  window.umami.identify({ email: person.email })
}

const start = () => {
  if (!agreed || !website || window.umamiConfig) return
  window.umamiConfig = {
    websiteId: website,
    hostUrl: `${location.origin}${HOME}`,
    excludeSearch: true,
    excludeHash: true,
    beforeSend,
  }
  const script = document.createElement('script')
  script.src = `${HOME}/script.js`
  script.addEventListener('load', introduce)
  document.head.append(script)
}

export const answerInsights = (yes: boolean) => {
  localStorage.setItem(KEPT, yes ? 'yes' : 'no')
  agreed = yes
  setAsking(false)
  start()
  introduce()
}

/** The server says who is here, and for which website of Umami. */
export const meet = (site: string, user: Person | null) => {
  website = site
  person = user ?? undefined
  setOffered(site !== '')
  if (site !== '' && localStorage.getItem(KEPT) === null) setAsking(true)
  start()
  introduce()
}

/** Tracks something that a person did. Never pass names or contents of theirs. */
export const track = (name: string, details?: Details) => {
  if (agreed) window.umami?.track(name, details)
}

const constant = ['changes', 'here']

/** Tracks a request that changes something. In the paths of the API, every second part is an id or a secret. */
export const trackRequest = (method: string, path: string) => {
  const parts = path.split('/').slice(1)
  if (method === 'GET' || constant.includes(parts.at(-1) ?? '')) return
  const words = parts.filter((part, i) => i % 2 === 0 || part === 'stop')
  track(`${method.toLowerCase()} ${words.join(' ')}`)
}
