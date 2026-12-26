import { createSignal } from 'solid-js'

/** A value that commands read at once, and that the page follows. */
export type Cell<T> = { readonly now: T; see: () => T; set: (to: T) => void }

export const cell = <T>(first: T): Cell<T> => {
  let now = first
  const [see, show] = createSignal<{ is: T }>({ is: first })
  return {
    get now() {
      return now
    },
    see: () => see().is,
    set(to) {
      if (Object.is(to, now)) return
      now = to
      show({ is: to })
    },
  }
}
