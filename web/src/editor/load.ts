import { CODE_MS, within } from '../route'

const PAUSES = [0, 500, 2000]

/** Asks past the copy that the browser keeps, which can be damaged, and replaces it. */
const fresh = async (address: string) => {
  const response = await fetch(address, { cache: 'reload' })
  if (!response.ok) throw new Error(`the server answered ${response.status}`)
  return WebAssembly.compile(await response.arrayBuffer())
}

const shown = () =>
  new Promise<void>((done) => {
    if (!document.hidden) return done()
    const look = () => {
      if (document.hidden) return
      document.removeEventListener('visibilitychange', look)
      done()
    }
    document.addEventListener('visibilitychange', look)
  })

/**
 * Loads and compiles WebAssembly. Phones stop a page in the background and drop its connections, so a failure is tried
 * again, once the page is in view. `failed` begins the message: "The editor did not load".
 */
export const loadCode = async (address: string, failed: string): Promise<WebAssembly.Module> => {
  let reason = ''
  for (const pause of PAUSES) {
    if (pause > 0) await new Promise((done) => setTimeout(done, pause))
    await shown()
    let hid = false
    const hide = () => {
      hid ||= document.hidden
    }
    document.addEventListener('visibilitychange', hide)
    const begin = performance.now()
    try {
      return await within(CODE_MS, pause === 0 ? WebAssembly.compileStreaming(fetch(address)) : fresh(address))
    } catch (error) {
      reason = (error instanceof Error ? error.message : String(error)).replace(/\.$/, '')
      // Who looked at the page for that long gets the button instead of more waiting.
      if (!hid && performance.now() - begin >= CODE_MS) break
    } finally {
      document.removeEventListener('visibilitychange', hide)
    }
  }
  throw new Error(`${failed} (${reason}). Check the connection and try again.`)
}
