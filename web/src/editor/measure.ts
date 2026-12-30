import { at } from '../route'

/** The same file that the worker runs for agents, so that people and agents get the same answer. */
declare global {
  var blooddesignMeasure: ((root: HTMLElement) => unknown[]) | undefined
}

let loading: Promise<void> | undefined

const load = () => {
  loading ??= new Promise<void>((done, fail) => {
    const script = document.createElement('script')
    script.src = at('/measure.js')
    script.addEventListener('load', () => done())
    script.addEventListener('error', () => fail(new Error('The code for the checks did not load.')))
    document.head.append(script)
  }).catch((error) => {
    // The next one tries again.
    loading = undefined
    throw error
  })
  return loading
}

export const measure = async (root: HTMLElement): Promise<unknown[]> => {
  if (!globalThis.blooddesignMeasure) await load()
  return globalThis.blooddesignMeasure?.(root) ?? []
}
