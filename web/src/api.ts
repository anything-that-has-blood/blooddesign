import { DEMO } from './brand'
import type { Token } from './editor/engine'
import { trackRequest } from './insights'
import { at } from './route'

export type Role = 'viewer' | 'editor' | 'admin' | 'owner'
export type User = { id: string; email: string; name: string }
export type Workspace = { id: string; name: string; plan: string; role: Role }
export type Me = {
  user: User | null
  csrf: string
  workspaces: Workspace[]
  mail: boolean
  google: string
  github: string
  sells: boolean
  open: boolean
  papers: ('privacy' | 'imprint')[]
  contact: string
  umami?: string
  guests: boolean
  /** It runs for one person on their own computer, without a login. */
  local?: boolean
  /** Designs can live in repositories at GitHub, for people who work in the browser. */
  repos?: boolean
  /** They run the whole service. */
  operator?: boolean
}
export type Plan = {
  id: string
  name: string
  files: number
  people: number
  runs: number
  versions_days: number
  asset_bytes: number
}
export type Usage = {
  files: number
  people: number
  runs: number
  tokens_in: number
  tokens_out: number
  asset_bytes: number
}
export type Person = { id: string; email: string; name: string; role: Role }
export type Invite = { id: string; email: string; role: Role; expires: number }
export type Home = {
  id: string
  role: Role
  plan: Plan
  usage: Usage
  people: Person[]
  invites: Invite[]
  plans: Plan[]
  paid: boolean
}
export type Card = {
  id: string
  workspace: string
  name: string
  system: string
  rules: string
  share: string
  created: number
  updated: number
  trashed: number
  source: string
  /** How agents have to keep to the design system. */
  guard: 'off' | 'tell' | 'keep'
  /** How many it has, or -1 when nobody has counted them yet. */
  screens: number
  /** The number of the last change. */
  seq: number
  /** Which change the picture for the list shows, or -1. */
  pictured: number
}
export type Model = {
  id: string
  kind: 'anthropic' | 'openai'
  name: string
  address: string
  model: string
  vision: boolean
  ours: boolean
}
export type Key = { id: string; kind: 'api' | 'oauth'; name: string; created: number; used: number }
export type System = {
  id: string
  name: string
  tokens: string
  guide: string
  updated: number
  file: string
  edition: number
  size: number
}
export type Skill = {
  id: string
  kind: 'move' | 'piece' | 'look' | 'rule'
  group: string
  name: string
  about: string
  text: string
  next: string[]
  values: Token[]
  own: boolean
}
export type Version = { id: string; name: string; author: string; at: number }
/** Something that a folder and the design both changed. `side` is whose counts, once somebody decided. */
export type Conflict = {
  id: string
  what: 'layer' | 'page' | 'value' | 'typeface' | 'design'
  node: string
  title: string
  key: string
  base: string
  folder: string
  design: string
  side: '' | 'folder' | 'design'
}
/** What `blooddesign sync` waits for. */
export type Asked = { id: string; name: string; branch: string; at: number; conflicts: Conflict[] }
export type Remark = {
  id: string
  thread: string
  node: string
  x: number
  y: number
  author: string
  author_id: string
  body: string
  resolved: boolean
  at: number
  /** The page of one that is on no layer. */
  page: string
  /** A person or an agent. Empty: nobody kept who it was. */
  resolved_by: string
  resolved_at: number
}
export type Message = { id: string; role: 'user' | 'agent'; author: string; parts: string; at: number }
export type Part = { t: 'text' | 'skill' | 'tool' | 'miss' | 'trouble'; v: string }
/** What an agent did without a long pause. `run` says that it was the agent in the page. */
export type AgentTurn = { id: number; name: string; run: boolean; began: number; ended: number; steps: number }
export type Job = { id: string; state: string; answer: string }
export type Picture = { id: string; name: string; kind: string; size: number; at: number }
/** A font file of a workspace. `weight` has two numbers when the file has all weights between them. */
export type Font = { id: string; family: string; weight: string; italic: number; size: number; at: number }
/** The vote of one person, or how many `others` there are without a name. */
export type Vote = { node: string; user: string; name: string; others: number }
export type Opened = {
  card: Card
  role: Role
  doc: string
  seq: number
  run: Job | null
  models: Model[]
  me: User
}

/** A repository in which somebody may write, and to which they let the App in. */
export type Repo = { installation: number; id: number; name: string; branch: string }
/** Where a design lives at GitHub. `head` is the branch of a copy of the design `main`. */
export type RepoLink = {
  name: string
  folder: string
  branch: string
  head: string
  main: string
  pull: number
  state: '' | 'open' | 'closed' | 'merged'
  trouble: string
  busy: boolean
  url: string
}
export type RepoBranch = { file: string; title: string; head: string; pull: number; state: RepoLink['state'] }
export type Github = { ready: boolean; link: RepoLink | null; branches: RepoBranch[]; repos: Repo[]; install: string }

type Problem = { fields?: { field: string; message: string }[] }

export class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export const words: Record<number, string> = {
  0: 'There is no connection to the server.',
  408: 'The server did not answer in time. Check the connection and try again.',
  401: 'Log in first.',
  403: 'You may not do that here.',
  404: 'This does not exist, or not for you.',
  409: 'Something else is going on there. Try again in a moment.',
  413: 'This is too large.',
  415: 'This kind of file does not work here.',
  429: 'That was too often. Wait a moment.',
  501: 'This is not set up on this server.',
}

let csrf = ''
export const trust = (token: string) => {
  csrf = token
}

const said = (status: number, text: string): string => {
  if (status !== 422) return words[status] ?? 'Something went wrong on the server. Try again.'
  const problem: Problem = JSON.parse(text)
  const first = problem.fields?.[0]
  if (!first) return 'Something in there is not right.'
  const field = first.field === 'plan' ? '' : `${first.field[0]?.toUpperCase()}${first.field.slice(1)} `
  return `${field}${field ? first.message : `${first.message[0]?.toUpperCase()}${first.message.slice(1)}`}.`
}

/** How long the server may be silent, before and during its answer. What it still sends slowly goes on. */
const SILENT_MS = 20_000
/** Some answers wait for another service, for which the server allows 90 seconds. */
const SLOW_MS = 100_000
/** The slowest connection for which an upload still has time, in bytes for each millisecond. */
const SLOWEST = 16

/** Fetches with an end: a phone that changes its network can leave a request without any answer. */
async function reach(url: string, how: RequestInit, first: number): Promise<{ res: Response; data: Blob }> {
  const stop = new AbortController()
  let timer = setTimeout(() => stop.abort(), first)
  const wait = () => {
    clearTimeout(timer)
    timer = setTimeout(() => stop.abort(), SILENT_MS)
  }
  try {
    const res = await fetch(url, { ...how, signal: stop.signal })
    wait()
    const parts: Uint8Array<ArrayBuffer>[] = []
    const reader = res.body?.getReader()
    while (reader) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      wait()
    }
    return { res, data: new Blob(parts, { type: res.headers.get('content-type') ?? '' }) }
  } catch {
    const status = stop.signal.aborted ? 408 : 0
    throw new Refused(status, words[status] ?? '')
  } finally {
    clearTimeout(timer)
  }
}

/** Asks the server. What comes back is what the server's own types say. A blob is JSON that the engine wrote. */
export async function ask<T>(method: string, path: string, body?: unknown, patience?: number): Promise<T> {
  // The demo has the answers that it needs as files.
  if (DEMO && method !== 'GET') throw new Refused(501, words[501] ?? '')
  const sent = body === undefined || body instanceof Blob ? body : JSON.stringify(body)
  const size = sent instanceof Blob ? sent.size : (sent?.length ?? 0)
  const { res, data } = await reach(
    at(`/api${path}${DEMO ? '.json' : ''}`),
    {
      method,
      headers: { 'content-type': (body instanceof Blob && body.type) || 'application/json', 'x-csrf-token': csrf },
      ...(sent === undefined ? {} : { body: sent }),
    },
    (patience ?? (method === 'GET' ? SILENT_MS : SLOW_MS)) + size / SLOWEST,
  )
  const text = await data.text()
  if (!res.ok) throw new Refused(res.status, said(res.status, text))
  trackRequest(method, path)
  return JSON.parse(text || 'null')
}

/** Gets a file, with the name that the server gives it, and how much of it was gone already. */
export async function getFile(path: string): Promise<{ name: string; data: Blob; missing: number }> {
  const { res, data } = await reach(at(`/api${path}`), {}, SLOW_MS)
  if (!res.ok) throw new Refused(res.status, said(res.status, await data.text()))
  const name = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'Design'
  return { name, data, missing: Number(res.headers.get('x-missing') ?? 0) }
}

/** Sends something that must arrive although the page goes away. */
export const postLast = (path: string, body: unknown) => {
  const text = JSON.stringify(body)
  // Browsers let a page that is gone send no more than this.
  const keepalive = text.length < 60_000
  fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: text,
    keepalive,
  }).catch(() => undefined)
}

export const get = <T>(path: string) => ask<T>('GET', path)
export const post = <T = unknown>(path: string, body: unknown = {}, patience?: number) =>
  ask<T>('POST', path, body, patience)
export const patch = <T = unknown>(path: string, body: unknown) => ask<T>('PATCH', path, body)
export const remove = <T = unknown>(path: string) => ask<T>('DELETE', path, {})

export const why = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')

export const base64 = async (file: Blob): Promise<string> => {
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => fail(new Error('This file cannot be read.'))
    reader.readAsDataURL(file)
  })
  return url.slice(url.indexOf(',') + 1)
}

export const keepPicture = async (workspace: string, file: File): Promise<string> => {
  const kept = await post<Picture>(`/workspaces/${workspace}/pictures`, { name: file.name, data: await base64(file) })
  return `/assets/${kept.id}`
}

export const ago = (at: number): string => {
  const minutes = Math.round((Date.now() - at) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
