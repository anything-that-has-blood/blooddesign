import { createSignal } from 'solid-js'
import { tell } from './ui'

/** The folder that the page is in: nothing on a server of its own, and /blooddesign in the demo. */
const root = import.meta.env.BASE_URL.slice(0, -1)

/** The address of a view or a file of the page. */
export const at = (to: string) => `${root}${to}`

/** Ends a wait that has no end of its own. The work may still finish later. */
export const within = <T>(ms: number, work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error('This took too long.')), ms)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}
/** For the code of a view and of the engine. */
export const CODE_MS = 45_000

const here = () => location.pathname.slice(root.length)

const [path, setPath] = createSignal(here())

export { path }

/** Views whose code loads when somebody first goes there, by the first word of their address. */
const later = new Map<string, () => Promise<unknown>>()
export const loadsLater = (word: string, load: () => Promise<unknown>) => later.set(word, load)
const wordOf = (to: string) => to.split(/[/?#]/)[1] ?? ''
/** Has the code of a view there before somebody goes. */
export const prepare = async (word: string) => {
  const load = later.get(word)
  if (load) await within(CODE_MS, load())
  later.delete(word)
}

const [leaving, setLeaving] = createSignal('')

/** Where somebody is going while the code of that view still loads. What they pressed shows it. */
export { leaving }

let last = 0
/** Loads what a view needs, and only then shows it: until then the page stays, and its button says what goes on. */
const show = async (to: string, arrive: () => void) => {
  last += 1
  const turn = last
  if (later.has(wordOf(to))) {
    setLeaving(to)
    try {
      await prepare(wordOf(to))
    } catch {
      if (turn === last) {
        setLeaving('')
        tell('This did not open. Check the connection, or load the page again.')
      }
      return
    }
    if (turn !== last) return
  }
  arrive()
  setPath(here())
  setLeaving('')
}

export const go = (to: string, replace = false) =>
  show(to, () => {
    if (to !== here() + location.search) history[replace ? 'replaceState' : 'pushState'](null, '', at(to))
    scrollTo(0, 0)
  })

addEventListener('popstate', () => show(here(), () => undefined))

/** Links stay in the page unless they lead out of it. */
addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const link = e.target instanceof Element ? e.target.closest('a') : null
  if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin) return
  if (!link.pathname.startsWith(at('/'))) return
  if (link.hash && link.pathname === location.pathname) return
  e.preventDefault()
  go(link.pathname.slice(root.length) + link.search)
})
