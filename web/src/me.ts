import { createSignal } from 'solid-js'
import { get, type Me, trust } from './api'
import { meet } from './insights'

const [me, setMe] = createSignal<Me>()

export { me }

export const welcome = (next: Me): Me => {
  trust(next.csrf)
  meet(next.umami ?? '', next.user)
  setMe(next)
  return next
}

export const refresh = async (): Promise<Me> => welcome(await get<Me>('/me'))
