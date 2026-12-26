import { createSignal } from 'solid-js'

/** The folder that the page is in: nothing on a server of its own, and /blooddesign in the demo. */
const root = import.meta.env.BASE_URL.slice(0, -1)

/** The address of a view or a file of the page. */
export const at = (to: string) => `${root}${to}`

const here = () => location.pathname.slice(root.length)

const [path, setPath] = createSignal(here())

export { path }

export const go = (to: string, replace = false) => {
  if (to !== here() + location.search) history[replace ? 'replaceState' : 'pushState'](null, '', at(to))
  setPath(here())
  scrollTo(0, 0)
}

addEventListener('popstate', () => setPath(here()))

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
