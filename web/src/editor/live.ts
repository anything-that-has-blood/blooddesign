import { at } from '../route'

/** What a live frame says to the page around it. All else that its code may send is left alone. */
type Said = 'blooddesign:ready' | 'blooddesign:leave'
export type Code = { code: string; theme: string }

/**
 * Runs the code of live frames. Each gets a frame with an origin of its own, so that it reaches neither this page nor
 * its session. `home` is the window that holds the frames.
 */
export class Runner {
  private readonly all = new Map<HTMLIFrameElement, () => Code>()

  constructor(
    private readonly home: Window,
    private readonly leave: () => void,
  ) {
    home.addEventListener('message', this.hear)
  }

  end() {
    this.home.removeEventListener('message', this.hear)
    this.all.clear()
  }

  run(frame: HTMLIFrameElement, code: () => Code) {
    this.all.set(frame, code)
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.removeAttribute('srcdoc')
    frame.src = at('/live.html')
  }

  /** Gives a frame its code again. It starts anew only if more than values has changed. */
  renew(frame: HTMLIFrameElement) {
    const code = this.all.get(frame)
    if (code) frame.contentWindow?.postMessage(code(), '*')
  }

  stop(frame: HTMLIFrameElement) {
    this.all.delete(frame)
    frame.remove()
  }

  private readonly hear = (e: MessageEvent<Said>) => {
    const frame = [...this.all.keys()].find((one) => one.contentWindow === e.source)
    if (!frame) return
    if (e.data === 'blooddesign:ready') this.renew(frame)
    if (e.data === 'blooddesign:leave') this.leave()
  }
}
