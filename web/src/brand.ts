/** What the app is called here. The server puts the setting NAME into the page. */
export const NAME = document.querySelector<HTMLMetaElement>('meta[name="application-name"]')?.content ?? 'blooddesign'

/** The name for commands and settings of agents, which take no spaces. */
export const HANDLE = NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** The deep accent of the app, as the first colour of new things. */
export const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--deep').trim()

/** Whether this is the demo, which has no server behind it: only the start page and the editor are there. */
export const DEMO = import.meta.env.MODE === 'demo'

export const SOURCE = 'https://github.com/anything-that-has-blood/blooddesign'
