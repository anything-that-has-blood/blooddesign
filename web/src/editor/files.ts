import type { Entry } from '../zip'

/** Where code names a picture or a font that the server keeps. */
const KEPT = /(?<=url\(|src=")\/assets\/[\w-]+\.\w+/g

const load = async (path: string) => {
  const answer = await fetch(path).catch(() => undefined)
  return answer?.ok ? answer.blob() : undefined
}

const asData = (file: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => fail(new Error('A file of the design cannot be read.'))
    reader.readAsDataURL(file)
  })

/** Code that finds the pictures and fonts of the design from anywhere, as long as this server is there. */
export const reachable = (code: string) => code.replace(KEPT, (path) => `${location.origin}${path}`)

/** Code that has the pictures and fonts of the design in it. */
export const carried = async (code: string) => {
  const found = new Map<string, string>()
  await Promise.all(
    [...new Set(code.match(KEPT))].map(async (path) => {
      const file = await load(path)
      if (file) found.set(path, await asData(file))
    }),
  )
  return reachable(code.replace(KEPT, (path) => found.get(path) ?? path))
}

/** The pictures and fonts that code names, in the folder from which a project serves files as they are. */
export const assetsOf = async (code: string): Promise<Entry[]> => {
  const all = await Promise.all(
    [...new Set(code.match(KEPT))].map(async (path) => {
      const file = await load(path)
      return file ? [{ name: `public${path}`, bytes: new Uint8Array(await file.arrayBuffer()) }] : []
    }),
  )
  return all.flat()
}

/** A picture with its data in its address, for a design that no server keeps. */
export const inside = (file: File): Promise<string> =>
  new Promise((done, fail) => {
    if (file.size > 140_000) {
      fail(new Error('Without an account, an image can have 140 KB at most.'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => done(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => fail(new Error('This image could not be read.'))
    reader.readAsDataURL(file)
  })
