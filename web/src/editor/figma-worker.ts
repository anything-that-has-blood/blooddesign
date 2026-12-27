import { openDesk } from './wasm'

/** An engine beside the page, so that the canvas goes on while a large Figma file opens. It does what it is asked. */
export type Ask = { open: Blob; code: WebAssembly.Module } | { method: string; id: string }

let desk: Awaited<ReturnType<typeof openDesk>> | undefined

const answer = async (ask: Ask): Promise<unknown> => {
  if ('method' in ask) return JSON.parse(desk?.call(ask.method, { id: ask.id }) ?? 'null')
  desk = await openDesk(ask.code)
  return JSON.parse(desk.file(new Uint8Array(await ask.open.arrayBuffer())))
}

addEventListener('message', async ({ data }: MessageEvent<Ask>) => {
  try {
    postMessage(await answer(data))
  } catch {
    // The engine says what is wrong with a file. It only stops when it has no more memory.
    postMessage({ error: 'This file is too large to open here.' })
  }
})
