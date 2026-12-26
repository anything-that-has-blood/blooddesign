import { Download } from 'lucide'
import { createSignal, Show } from 'solid-js'
import { post } from '../api'
import { track } from '../insights'
import { download, Icon, Sheet, tell, tellWhy } from '../ui'
import { type Entry, zip } from '../zip'
import type { Screen } from './engine'
import { type Option, Pick } from './fields'
import { godotFiles } from './godot'
import { Screens } from './Screens'
import type { Studio } from './studio'

/** Asks the server for a picture or a PDF of a frame. */
export const pictureOf = async (s: Studio, node: string, format: 'png' | 'pdf', scale: number) => {
  const made = await post<{ data?: string; error?: string }>(`/files/${s.file}/export`, { node, format, scale })
  if (!made.data) throw new Error(made.error ?? 'The file could not be made.')
  return Uint8Array.from(atob(made.data), (c) => c.charCodeAt(0))
}

const formats: (Option & { far: boolean })[] = [
  { id: 'png', text: 'PNG', far: true },
  { id: 'png2', text: 'PNG, twice the size', far: true },
  { id: 'pdf', text: 'PDF', far: true },
  { id: 'html', text: 'Web page (HTML)', far: false },
  { id: 'react', text: 'React', far: false },
  { id: 'godot', text: 'Scene for Godot', far: false },
]

const bytes = (text: string) => new TextEncoder().encode(text)
const fileName = (name: string) =>
  name
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/^\.+/, '')
    .trim() || 'Untitled'

/** What one frame becomes. */
const filesOf = async (s: Studio, { id, title }: Screen, format: string): Promise<Entry[]> => {
  const name = fileName(title)
  if (format === 'png' || format === 'png2')
    return [{ name: `${name}.png`, bytes: await pictureOf(s, id, 'png', format === 'png2' ? 2 : 1) }]
  if (format === 'pdf') return [{ name: `${name}.pdf`, bytes: await pictureOf(s, id, 'pdf', 1) }]
  if (format === 'html')
    return [{ name: `${name}.html`, bytes: bytes(s.engine('html', { ids: [id], title, theme: '', use: 'code' })) }]
  if (format === 'react') {
    const { name: part, jsx, css } = s.engine('react', { id })
    return [
      { name: `${part}.tsx`, bytes: bytes(jsx) },
      { name: `${part}.css`, bytes: bytes(css) },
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

/** Saves frames of any pages at once. */
export function ExportSheet(props: { s: Studio; close: () => void }) {
  const { s } = props
  const all = s.engine('screens', null)
  const { pages } = s.about.now
  const options = formats.filter((f) => s.stays || !f.far)
  const [chosen, setChosen] = createSignal(all.map((l) => l.id))
  const [format, setFormat] = createSignal(options[0]?.id ?? '')
  const [done, setDone] = createSignal(-1)
  const save = async () => {
    const screens = all.filter((l) => chosen().includes(l.id))
    const many = new Set(screens.map((l) => l.page)).size > 1
    const files: Entry[] = []
    const taken = new Set<string>()
    if (s.stays) await s.settled()
    for (const [i, screen] of screens.entries()) {
      setDone(i)
      const page = pages.findIndex((p) => p.id === screen.page)
      const folder = many ? `${page + 1} ${fileName(pages[page]?.name ?? '')}` : ''
      files.push(...placed(await filesOf(s, screen, format()), folder, taken))
    }
    const [only] = files
    if (only && files.length === 1) download(only.name, new Blob([only.bytes]))
    else download(`${fileName(s.card.now.name)}.zip`, zip(files))
    track('export', { format: format(), frames: screens.length })
    tell('Saved.')
    props.close()
  }
  return (
    <Sheet title="Export pages and frames" close={props.close}>
      <Show when={all.length > 0} fallback={<p>There is no frame in this design yet.</p>}>
        <div class="stack">
          <Screens pages={pages} all={all} chosen={chosen()} set={setChosen} />
          <div class="label">
            Save as
            <Pick title="Save as" value={format()} options={options} set={setFormat} />
          </div>
          <div class="row">
            <button
              type="button"
              class="btn main"
              disabled={chosen().length === 0 || done() >= 0}
              onClick={() =>
                save()
                  .catch(tellWhy)
                  .finally(() => setDone(-1))
              }
            >
              <Icon of={Download} /> Export
            </button>
            <span class="hint" role="status">
              {done() >= 0
                ? `Making ${done() + 1} of ${chosen().length}`
                : chosen().length > 1
                  ? 'You get one ZIP file.'
                  : ''}
            </span>
          </div>
        </div>
      </Show>
    </Sheet>
  )
}
