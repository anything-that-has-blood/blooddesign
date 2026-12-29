/**
 * Notices when the browser ended a page while the painter drew it: phones do that when memory runs out. The page says
 * when the painter begins and when it ends well. When the end is missing, this tab draws with HTML for a day.
 */
const KEY = 'painter-at-work'
const DAY = 86_400_000
let painters = 0

const mark = (on: boolean) => {
  try {
    if (on) sessionStorage.setItem(KEY, String(Date.now()))
    else sessionStorage.removeItem(KEY)
  } catch {
    // Without storage, the next page does not know.
  }
}

export const crashed = (() => {
  try {
    return Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < DAY
  } catch {
    return false
  }
})()

// A phone may end a page that is not in view. That is no crash.
const look = () => mark(!document.hidden)
const leave = () => mark(false)

export const begin = () => {
  if (painters++ > 0) return
  document.addEventListener('visibilitychange', look)
  addEventListener('pagehide', leave)
  look()
}

export const finish = () => {
  if (--painters > 0) return
  document.removeEventListener('visibilitychange', look)
  removeEventListener('pagehide', leave)
  leave()
}
