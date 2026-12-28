/**
 * For the trial of the painter: keeps the last steps, for each tab of the browser. When the page ends without saying goodbye, the next one
 * draws as before and shows how far the painter came.
 */
const KEY = 'painter-steps'
let steps: string[] = []
let begun = 0
let over = false

const keep = () => {
  try {
    sessionStorage.setItem(KEY, steps.join('\n'))
  } catch {
    // Without storage there is nothing to tell later.
  }
}
const clear = () => {
  if (!over) sessionStorage.removeItem(KEY)
}

/** What the painter did before the page ended. Empty when it ended well. */
export const crashed = (() => {
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
})()

export const step = (what: string) => {
  if (!begun) {
    begun = performance.now()
    // A phone may end a page that is not in view. That is no crash.
    document.addEventListener('visibilitychange', () => (document.hidden ? clear() : keep()))
    addEventListener('pagehide', clear)
  }
  steps = [...steps.slice(-9), `${((performance.now() - begun) / 1000).toFixed(1)} s  ${what}`]
  if (!document.hidden) keep()
}

/** The browser took the graphics card away. The page begins again with the drawing as before. */
export const lost = () => {
  step('the browser took the graphics card away')
  over = true
  location.reload()
}

export const report = (stage: HTMLElement) => {
  const box = document.createElement('div')
  box.className = 'trace'
  box.setAttribute('role', 'status')
  const text = document.createElement('pre')
  text.textContent = `The WebGL painter stopped, so this page draws without it.\n${innerWidth}×${innerHeight}, ${devicePixelRatio} dots\n\n${crashed}`
  const again = document.createElement('button')
  again.type = 'button'
  again.textContent = 'Try WebGL again'
  again.onclick = () => {
    again.disabled = true
    again.textContent = 'Loading'
    clear()
    location.reload()
  }
  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = 'Close'
  close.onclick = () => box.remove()
  box.append(text, again, close)
  // Touches here are not for the canvas.
  for (const kind of ['pointerdown', 'touchstart', 'wheel'])
    box.addEventListener(kind, (e) => e.stopPropagation(), { passive: true })
  stage.after(box)
}
