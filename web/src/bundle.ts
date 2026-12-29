import { type Card, getFile, post } from './api'
import { track } from './insights'
import { download, tell } from './ui'

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Saves whole designs as one file, to open in another blooddesign. */
export const saveDesigns = async (workspace: string, ids: string[], comments = false) => {
  const { name, data, missing } = await getFile(
    `/workspaces/${workspace}/bundle?ids=${ids.join(',')}${comments ? '&comments=1' : ''}`,
  )
  download(name, data)
  track('export', { format: 'design', frames: ids.length })
  tell(
    missing > 0
      ? `Saved ${name}. ${missing === 1 ? 'A picture or font' : `${missing} pictures or fonts`} had been deleted here before, so the file does not have ${missing === 1 ? 'it' : 'them'}.`
      : `Saved ${name}.`,
  )
}

/** Such a file begins as gzip does. Not every system knows its ending, so only this counts. */
export const isDesignFile = async (file: File) => {
  const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  return a === 0x1f && b === 0x8b
}

/** What a server takes at most, a proxy in front of it included. */
const MOST = 41_000_000

/** Makes new designs from such a file. */
export const openDesigns = async (workspace: string, file: File) => {
  if (file.size > MOST) throw new Error('This file is larger than 41 MB, the most that can be imported.')
  const got = await post<{ designs: Card[]; lost: number }>(
    `/workspaces/${workspace}/bundle`,
    new Blob([file], { type: 'application/gzip' }),
  )
  const [only] = got.designs
  const what = got.designs.length === 1 && only ? `Imported “${only.name}”.` : `Imported ${got.designs.length} designs.`
  tell(got.lost > 0 ? `${what} ${count(got.lost, 'layer')} in the file could not be read.` : what)
}
