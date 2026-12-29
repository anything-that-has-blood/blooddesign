import { Download } from 'bloodicons/nodes'
import { createSignal, Show } from 'solid-js'
import { post } from '../api'
import { saveDesigns } from '../bundle'
import { track } from '../insights'
import { Doing, download, Sheet, tell, tellWhy } from '../ui'
import { type Entry, zip } from '../zip'
import type { Screen } from './engine'
import { type Option, Pick } from './fields'
import { assetsOf, carried } from './files'
import { godotFiles } from './godot'
import { Screens } from './Screens'
import { saveSlides } from './slides'
import type { Studio } from './studio'

export type Far = 'png' | 'jpg' | 'webp' | 'pdf'

/** Asks the server for a picture or a PDF of a frame. What is too large for `scale` comes back smaller. */
export const pictureOf = async (s: Studio, node: string, format: Far, scale: number) => {
  const made = await post<{ data?: string; scale?: number; error?: string }>(`/files/${s.file}/export`, {
    node,
    format,
    scale,
  })
  if (!made.data) throw new Error(made.error ?? 'The file could not be made.')
  const bytes = Uint8Array.from(atob(made.data), (c) => c.charCodeAt(0))
  return { bytes, scale: format === 'pdf' ? scale : (made.scale ?? scale) }
}

const pictures: (Option & { id: Far })[] = [
  { id: 'png', text: 'PNG' },
  { id: 'jpg', text: 'JPG' },
  { id: 'webp', text: 'WebP' },
]
const far: (Option & { id: Far })[] = [...pictures, { id: 'pdf', text: 'PDF' }]
const near: Option[] = [
  { id: 'html', text: 'Web page (HTML)' },
  { id: 'react', text: 'React' },
  { id: 'godot', text: 'Scene for Godot' },
  { id: 'pptx', text: 'PowerPoint' },
]
const sizes: Option[] = [
  { id: '1', text: '1x' },
  { id: '2', text: '2x' },
  { id: '3', text: '3x' },
  { id: '4', text: '4x' },
]

/** Says that something did not get the size that somebody asked for. */
export const saidOf = (asked: number, got: number) =>
  got < asked - 0.005 ? `Saved at ${Math.floor(got * 100) / 100}x, because ${asked}x is too large.` : 'Saved.'
export const pictureName = (title: string, format: Far, scale: number) =>
  `${fileName(title)}${scale > 1 && format !== 'pdf' ? `@${scale}x` : ''}.${format}`

const bytes = (text: string) => new TextEncoder().encode(text)
const fileName = (name: string) =>
  name
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/^\.+/, '')
    .trim() || 'Untitled'

/** What one frame becomes. */
const filesOf = async (s: Studio, { id, title }: Screen, format: string): Promise<Entry[]> => {
  const name = fileName(title)
  if (format === 'html')
    return [
      {
        name: `${name}.html`,
        bytes: bytes(await carried(s.engine('html', { ids: [id], title, theme: '', use: 'code' }))),
      },
    ]
  if (format === 'react') {
    const { name: part, jsx, css } = s.engine('react', { id })
    return [
      { name: `${part}.tsx`, bytes: bytes(jsx) },
      { name: `${part}.css`, bytes: bytes(css) },
      ...(await assetsOf(jsx + css)),
    ]
  }
  return (await godotFiles(s, id)).files
}

/** Gives each its own folder when files of the same name are there already. */
const placed = (files: Entry[], folder: string, taken: Set<string>): Entry[] => {
  for (let n = 1; ; n++) {
    const at = [folder, n > 1 ? `${n}` : ''].filter(Boolean).join('/')
    const all = files.map((f) => ({ ...f, name: at ? `${at}/${f.name}` : f.name }))
    if (all.some((f) => taken.has(f.name.toLowerCase()))) continue
    for (const f of all) taken.add(f.name.toLowerCase())
    return all
  }
}

const whole: Option = { id: 'design', text: 'Design file, to edit elsewhere' }

/** Saves frames of any pages at once, or with `only` a picture of one thing. */
export function ExportSheet(props: { s: Studio; only?: string; whole?: boolean; close: () => void }) {
  const { s } = props
  const { only: one } = props
  const all = one
    ? [{ id: one, page: s.about.now.page, title: s.engine('seen', { id: one })?.title ?? '', w: 0, h: 0 }]
    : s.engine('screens', null)
  const { pages } = s.about.now
  const options = one ? pictures : s.stays ? [...far, ...near, whole] : near
  const [chosen, setChosen] = createSignal(all.map((l) => l.id))
  const [format, setFormat] = createSignal(props.whole ? whole.id : (options[0]?.id ?? ''))
  const [size, setSize] = createSignal(one ? '2' : '1')
  const [done, setDone] = createSignal(-1)
  const [talk, setTalk] = createSignal(false)
  const isWhole = () => format() === whole.id
  const comments = () => s.remarks.see().length
  const save = async () => {
    if (isWhole()) {
      setDone(0)
      await s.settled()
      await saveDesigns(s.card.now.workspace, [s.card.now.id], talk())
      return props.close()
    }
    const picked = all.filter((l) => chosen().includes(l.id))
    if (format() === 'pptx') {
      const notes = await saveSlides(s, picked, fileName(s.card.now.name), setDone)
      tell(['Saved.', ...notes].join(' '))
      return props.close()
    }
    const kind = far.find((f) => f.id === format())?.id
    const scale = kind === 'pdf' ? 1 : Number(size())
    let least = scale
    // A page in code fits all sizes. Pictures and scenes are of one size each.
    const screens =
      format() === 'html' || format() === 'react'
        ? picked
        : picked.flatMap((l) => [
            l,
            ...(l.sizes ?? []).map((z) => ({ id: z.id, title: `${l.title}, ${z.size}`, page: l.page, w: z.w, h: 0 })),
          ])
    const many = new Set(screens.map((l) => l.page)).size > 1
    const files: Entry[] = []
    const taken = new Set<string>()
    if (s.stays) await s.settled()
    for (const [i, screen] of screens.entries()) {
      setDone(i)
      const page = pages.findIndex((p) => p.id === screen.page)
      const folder = many ? `${page + 1} ${fileName(pages[page]?.name ?? '')}` : ''
      let made: Entry[]
      if (kind) {
        const picture = await pictureOf(s, screen.id, kind, scale)
        least = Math.min(least, picture.scale)
        made = [{ name: pictureName(screen.title, kind, scale), bytes: picture.bytes }]
      } else made = await filesOf(s, screen, format())
      files.push(...placed(made, folder, taken))
    }
    const [only] = files
    if (only && files.length === 1) download(only.name, new Blob([only.bytes]))
    else download(`${fileName(s.card.now.name)}.zip`, zip(files))
    track('export', { format: format(), frames: screens.length })
    if (screens.length > 1 && least < scale - 0.005) tell(`Saved. What is too large for ${scale}x is smaller.`)
    else tell(saidOf(scale, least))
    props.close()
  }
  return (
    <Sheet title={one ? `Save “${all[0]?.title}” as a picture` : 'Export pages and frames'} close={props.close}>
      <Show when={all.length > 0 || isWhole()} fallback={<p>There is no frame in this design yet.</p>}>
        <div class="stack">
          <Show when={!one && !isWhole()}>
            <Screens pages={pages} all={all} chosen={chosen()} set={setChosen} />
          </Show>
          <div class="label">
            Save as
            <Pick title="Save as" value={format()} options={options} set={setFormat} />
          </div>
          <Show when={pictures.some((f) => f.id === format())}>
            <div class="label">
              Size
              <Pick title="Size" value={size()} options={sizes} set={setSize} />
            </div>
          </Show>
          <Show when={isWhole()}>
            <p class="hint">
              Everything in this design, with its pictures, typefaces and design system. Somebody else can import the
              file in their own blooddesign and edit it. Versions are not in it.
            </p>
            <Show when={comments() > 0}>
              <label class="check">
                <input
                  type="checkbox"
                  checked={talk()}
                  disabled={done() >= 0}
                  onChange={(e) => setTalk(e.currentTarget.checked)}
                />
                <span>{comments() === 1 ? 'Include the comment' : `Include ${comments()} comments`}</span>
              </label>
              <Show when={talk()}>
                <p class="hint">Whoever gets the file sees the names of the people who wrote and resolved them.</p>
              </Show>
            </Show>
          </Show>
          <Show when={format() === 'jpg'}>
            <p class="hint">JPG has no transparency. What is see-through gets white.</p>
          </Show>
          <Show when={format() === 'pptx'}>
            <p class="hint">
              Each frame is a slide, with texts and shapes that you can edit. Drawings become pictures. The typefaces
              have to be on the computer that opens the file.
            </p>
          </Show>
          <div class="row">
            <button
              type="button"
              class="btn main"
              disabled={(chosen().length === 0 && !isWhole()) || done() >= 0}
              onClick={() =>
                save()
                  .catch(tellWhy)
                  .finally(() => setDone(-1))
              }
            >
              <Doing busy={done() >= 0} text="Export" now="Exporting" icon={Download} />
            </button>
            <span class="hint" role="status">
              {isWhole()
                ? ''
                : done() >= 0
                  ? `Making ${done() + 1} of ${chosen().length}`
                  : chosen().length > 1 && format() !== 'pptx'
                    ? 'You get one ZIP file.'
                    : ''}
            </span>
          </div>
        </div>
      </Show>
    </Sheet>
  )
}
