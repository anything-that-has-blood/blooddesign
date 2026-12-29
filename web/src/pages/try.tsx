import { createSignal, onSettled, Show } from 'solid-js'
import { type Opened, post, Refused, remove, why, words } from '../api'
import { DEMO, SOURCE } from '../brand'
import { ConnectSheet, type Guest } from '../editor/Connect'
import { Bench } from '../editor/Editor'
import { Studio } from '../editor/studio'
import { me } from '../me'
import { Wait } from '../opening'
import { at } from '../route'
import { tellWhy } from '../ui'
import { sample, values } from './sample'

const GUEST = 'try-guest'
const BLANK = JSON.stringify({ pages: [{ id: 'page1', name: 'Page 1' }] })

const keptGuest = (): Guest | undefined => {
  const guest: Guest | null = JSON.parse(localStorage.getItem(GUEST) ?? 'null')
  return guest && guest.until > Date.now() ? guest : undefined
}

/** The travel app that the demo begins with. It is a design as the editor saves it, and its pictures lie beside it. */
const travel = async () => {
  const res = await fetch(at('/sample/travel.json')).catch(() => undefined)
  if (!res?.ok) throw new Refused(res?.status ?? 0, words[res?.status ?? 0] ?? '')
  return (await res.text()).replaceAll('"/sample/', `"${at('/sample/')}`)
}

/** The real editor without an account. The design stays in this browser, until somebody connects their agent. */
export function Try() {
  const [studio, setStudio] = createSignal<Studio>()
  const [trouble, setTrouble] = createSignal('')
  const [guest, setGuest] = createSignal<Guest>()
  const [connecting, setConnecting] = createSignal(new URLSearchParams(location.search).has('connect') && me()?.guests)
  // The small sample: `/try?sample=ferry`. Each keeps its own changes.
  const small = new URLSearchParams(location.search).get('sample') === 'ferry'
  const KEPT = small ? 'try' : 'try-travel'
  let open: Studio | undefined
  let gone = false
  const show = (next: Studio) => {
    open = next
    if (gone) {
      next.end()
      return
    }
    next.keep = (doc) => localStorage.setItem(KEPT, doc)
    setStudio(next)
  }
  const forget = () => {
    localStorage.removeItem(GUEST)
    setGuest(undefined)
  }
  /** Opens the design on the server, or tells that its day is over. */
  const openGuest = async (its: Guest) => {
    try {
      const next = await Studio.open('', `/guests/${its.key}`)
      setGuest(its)
      show(next)
      return true
    } catch (error) {
      if (!(error instanceof Refused) || error.status !== 401) throw error
      forget()
      return false
    }
  }
  const connect = async () => {
    try {
      if (!open) return
      const its = await post<Guest>('/guests', { doc: open.engine('save', null) })
      localStorage.setItem(GUEST, JSON.stringify(its))
      open.end()
      await openGuest(its)
    } catch (error) {
      tellWhy(error)
    }
  }
  const load = async () => {
    const its = keptGuest()
    if (its && me()?.guests && (await openGuest(its))) return
    const kept = localStorage.getItem(KEPT)
    const opened: Opened = {
      card: {
        id: '',
        workspace: '',
        name: small ? 'Night ferry' : 'Sandpiper, a travel app',
        system: '',
        rules: '',
        share: '',
        created: 0,
        updated: 0,
        trashed: 0,
        source: '',
        guard: 'off',
        screens: 0,
        seq: 0,
        pictured: -1,
      },
      role: 'editor',
      doc: kept ?? (small ? BLANK : await travel()),
      seq: 0,
      run: null,
      models: [],
      me: { id: '', email: '', name: '' },
    }
    open = await Studio.show('', opened)
    if (kept === null && small) {
      open.engine('change', { ops: values.map((token) => ({ op: 'set_token', token })), group: '' })
      open.engine('import', { html: sample, parent: open.about.now.page || 'page1', before: '', instead: '' })
      // Opened anew, so that the sample is where undo ends, and not a step that it takes away.
      const doc = open.engine('save', null)
      open.end()
      open = await Studio.show('', { ...opened, doc })
    }
    show(open)
  }
  const start = () => load().catch((error) => setTrouble(why(error)))
  const restart = () => {
    if (!confirm('Start the demo again? What you changed in it is lost.')) return
    // Without this, the last changes would be kept after all when it ends.
    if (open) open.keep = undefined
    open?.end()
    localStorage.removeItem(KEPT)
    const its = guest()
    if (its) remove(`/guests/${its.key}`).catch(() => undefined)
    forget()
    setTrouble('')
    setStudio(undefined)
    start()
  }
  onSettled(() => {
    start()
    return () => {
      gone = true
      open?.end()
    }
  })
  return (
    <Show when={studio()} keyed fallback={<Wait what="Opening the editor" lost={trouble()} again={start} />}>
      {(s) => (
        <>
          <Bench
            s={s}
            join={DEMO ? SOURCE : me()?.open ? '/signup' : '/login'}
            restart={restart}
            {...(me()?.guests ? { connect: () => setConnecting(true) } : {})}
          />
          <Show when={connecting()}>
            <ConnectSheet s={s} guest={guest()} begin={connect} close={() => setConnecting(false)} />
          </Show>
        </>
      )}
    </Show>
  )
}
