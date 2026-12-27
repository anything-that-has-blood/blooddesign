import { track } from '../insights'
import { download, tell } from '../ui'
import { zip } from '../zip'
import type { GodotScene } from './engine'
import type { Studio } from './studio'

/** A picture that shows nothing, for one that cannot be loaded, because a scene does not open when a file is missing. */
const NOTHING =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const bytesOf = (src: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0))

/** Godot goes by the ending of a file, and an address does not always tell what it leads to. */
const kindOf = (bytes: Uint8Array) =>
  bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg' : bytes[0] === 0x52 && bytes[8] === 0x57 ? 'webp' : 'png'

const load = async (src: string): Promise<Uint8Array<ArrayBuffer>> => {
  if (src.startsWith('data:')) return bytesOf(src)
  const answer = await fetch(src)
  if (!answer.ok) throw new Error(`${src} answered with ${answer.status}`)
  return new Uint8Array(await answer.arrayBuffer())
}

/** A scene does not open when a file is missing, so a font of the computer takes its place. */
const withoutFont = (scene: string, path: string) => {
  const line = scene.split('\n').find((l) => l.startsWith('[ext_resource ') && l.includes(` path="${path}" `)) ?? ''
  const id = line.match(/id="(\w+)"/)?.[1] ?? ''
  return scene
    .replace(line, `[sub_resource type="SystemFont" id="${id}"]`)
    .replaceAll(`ExtResource("${id}")`, `SubResource("${id}")`)
}

/** A frame as a scene for Godot, together with its pictures. */
export const godotFiles = async (s: Studio, id: string) => {
  const made: GodotScene = s.engine('godot', { id, dark: s.dark.now })
  const text = (words: string) => new TextEncoder().encode(words)
  const files: { name: string; bytes: Uint8Array<ArrayBuffer> }[] = []
  const notes = [...made.notes]
  let { scene } = made
  for (const { path, text: words = '', src = '' } of made.files) {
    if (src === '') {
      files.push({ name: path, bytes: text(words) })
      continue
    }
    if (/\.(woff2?|ttf|otf)$/.test(path)) {
      const font = await load(src).catch(() => undefined)
      if (font) files.push({ name: path, bytes: font })
      else {
        notes.push(`The font ${path} could not be loaded. The scene uses one of the computer.`)
        scene = withoutFont(scene, path)
      }
      continue
    }
    const bytes = await load(src).catch(() => {
      notes.push(`The picture ${src} could not be loaded. Put it in the place of ${path}.`)
      return bytesOf(NOTHING)
    })
    const name = path.replace(/\w+$/, kindOf(bytes))
    scene = scene.replace(`path="${path}"`, `path="${name}"`)
    files.push({ name, bytes })
  }
  files.push({ name: `${made.name}.tscn`, bytes: text(scene) })
  if (notes.length > 0) files.push({ name: `${made.name}.notes.txt`, bytes: text(`${notes.join('\n')}\n`) })
  return { name: made.name, files, notes }
}

export const saveGodot = async (s: Studio, id: string) => {
  const { name, files, notes } = await godotFiles(s, id)
  download(`${name}.zip`, zip(files))
  track('copy code', { kind: 'godot' })
  tell(notes.length > 0 ? 'Saved. The notes in the file say what Godot shows in another way.' : 'Saved.')
}
