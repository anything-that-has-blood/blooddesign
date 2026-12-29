import { Upload, X } from 'bloodicons/nodes'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { base64, type Font, post, why } from './api'
import { track } from './insights'
import { cleanFamily, FONT_FILES, isFont, type Letters, lettersOf } from './typeface'
import { Doing, Icon, Sheet, tell } from './ui'

const weights: [string, string][] = [
  ['100', 'Thin'],
  ['200', 'Extra light'],
  ['300', 'Light'],
  ['400', 'Regular'],
  ['500', 'Medium'],
  ['600', 'Semibold'],
  ['700', 'Bold'],
  ['800', 'Extra bold'],
  ['900', 'Black'],
  ['100 900', 'All weights'],
]
export const weightName = (weight: string) =>
  weights.find(([id]) => id === weight)?.[1] ?? (weight.includes(' ') ? weight.replace(' ', ' to ') : weight)

export type Brought = Letters & { file: File }
type Row = Brought & { id: number; shown: string; trouble: string }

export const keepFont = async (workspace: string, { file, family, weight, italic }: Brought) =>
  post<Font>(`/workspaces/${workspace}/fonts`, { family, weight, italic, data: await base64(file) })

let count = 0

/** Takes font files, shows what they are, and lets people correct it before `keep` gets each. */
export function TypefaceSheet(props: {
  first: File[]
  most: number
  keep: (one: Brought) => Promise<unknown>
  /** Gets the names of what was kept. */
  done: (families: string[]) => void
  close: () => void
}) {
  const [rows, setRows] = createSignal<Row[]>([])
  const [busy, setBusy] = createSignal(false)
  const looks: FontFace[] = []
  let input: HTMLInputElement | undefined
  onCleanup(() => {
    for (const look of looks) document.fonts.delete(look)
  })

  const take = async (files: File[]) => {
    if (files.some((file) => !isFont(file))) tell('A typeface is a WOFF2, WOFF, TTF or OTF file.')
    const fresh = await Promise.all(
      files.filter(isFont).map(async (file): Promise<Row> => {
        const id = ++count
        const shown = `brought-${id}`
        const letters = await lettersOf(file)
        let trouble =
          file.size > props.most ? `Larger than ${Math.floor(props.most / 1000)} KB. A WOFF2 file is smaller.` : ''
        try {
          const look = new FontFace(shown, await file.arrayBuffer(), { weight: letters.weight })
          await look.load()
          document.fonts.add(look)
          looks.push(look)
        } catch {
          trouble = 'The browser cannot read this file.'
        }
        return { ...letters, file, id, shown, trouble }
      }),
    )
    setRows((all) => [...all, ...fresh])
  }
  take(props.first)

  const change = (id: number, to: Partial<Row>) =>
    setRows((all) => all.map((row) => (row.id === id ? { ...row, ...to } : row)))
  const ready = () => rows().filter((row) => row.trouble === '' && cleanFamily(row.family) !== '')
  const save = async () => {
    setBusy(true)
    const kept = new Set<string>()
    let left = rows().length
    for (const row of ready()) {
      const family = cleanFamily(row.family)
      try {
        await props.keep({ file: row.file, family, weight: row.weight, italic: row.italic })
        kept.add(family)
        left -= 1
        setRows((all) => all.filter((one) => one.id !== row.id))
      } catch (error) {
        change(row.id, { trouble: why(error) })
      }
    }
    setBusy(false)
    track('add typefaces', { families: kept.size })
    if (kept.size > 0) props.done([...kept])
    if (left === 0) props.close()
  }

  return (
    <Sheet title="Add a typeface" close={props.close}>
      <div class="stack">
        <p class="hint">Add only typefaces whose licence lets you use them on websites.</p>
        <Show when={rows().length > 0}>
          <ul class="brought">
            <For each={rows()} keyed={(row) => row.id}>
              {(row) => (
                <li>
                  <p
                    class="sample"
                    style={{
                      'font-family': row().shown,
                      'font-weight': row().weight.includes(' ') ? '500' : row().weight,
                    }}
                  >
                    Hamburg 0123 &amp;?!
                  </p>
                  <button
                    type="button"
                    class="btn plain icon small"
                    aria-label={`Leave out ${row().file.name}`}
                    onClick={() => setRows((all) => all.filter((one) => one.id !== row().id))}
                  >
                    <Icon of={X} size={14} />
                  </button>
                  <div class="letters">
                    <input
                      class="input"
                      aria-label="Name"
                      value={row().family}
                      maxlength="60"
                      onChange={(e) => change(row().id, { family: e.currentTarget.value, trouble: '' })}
                    />
                    <select
                      class="input"
                      aria-label="Weight"
                      onChange={(e) => change(row().id, { weight: e.currentTarget.value, trouble: '' })}
                    >
                      <Show when={!weights.some(([id]) => id === row().weight)}>
                        <option value={row().weight} selected>
                          {weightName(row().weight)}
                        </option>
                      </Show>
                      <For each={weights}>
                        {([id, text]) => (
                          <option value={id} selected={id === row().weight}>
                            {text}
                          </option>
                        )}
                      </For>
                    </select>
                    <label class="row">
                      <input
                        type="checkbox"
                        checked={row().italic}
                        onChange={(e) => change(row().id, { italic: e.currentTarget.checked, trouble: '' })}
                      />
                      Italic
                    </label>
                  </div>
                  <Show when={row().trouble}>
                    <p class="hint trouble" role="alert">
                      {row().trouble}
                    </p>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={FONT_FILES}
          onChange={(e) => {
            take([...(e.currentTarget.files ?? [])])
            e.currentTarget.value = ''
          }}
        />
        <div class="row">
          <button type="button" class={rows().length > 0 ? 'btn' : 'btn main'} onClick={() => input?.click()}>
            <Icon of={Upload} /> {rows().length > 0 ? 'More files' : 'Choose files'}
          </button>
          <Show when={rows().length > 0}>
            <button type="button" class="btn main" disabled={busy() || ready().length === 0} onClick={save}>
              <Doing
                busy={busy()}
                text={`Add ${ready().length === 1 ? '1 file' : `${ready().length} files`}`}
                now="Adding"
              />
            </button>
          </Show>
        </div>
      </div>
    </Sheet>
  )
}
