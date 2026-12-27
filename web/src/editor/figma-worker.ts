import { openDesk } from './wasm'

/** An engine beside the page, so that the canvas goes on while a large Figma file opens. It does what it is asked. */
export type Ask = { open: Blob; code: WebAssembly.Module } | { method: string; args: unknown }

let desk: Awaited<ReturnType<typeof openDesk>> | undefined

const answer = async (ask: Ask): Promise<Uint8Array<ArrayBuffer> | undefined> => {
  if ('method' in ask) return desk?.call(ask.method, ask.args)
  desk = await openDesk(ask.code)
  return desk.file(new Uint8Array(await ask.open.arrayBuffer()))
}

addEventListener('message', async ({ data }: MessageEvent<Ask>) => {
  // The engine says what is wrong with a file. It only stops when it has no more memory.
  const bytes = await answer(data).catch(() => undefined)
  postMessage(bytes, { transfer: bytes ? [bytes.buffer] : [] })
})
