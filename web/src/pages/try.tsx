import { createSignal, onSettled, Show } from 'solid-js'
import { type Opened, why } from '../api'
import { DEMO, SOURCE } from '../brand'
import { Bench } from '../editor/Editor'
import { Studio } from '../editor/studio'
import { me } from '../me'
import { sample, values } from './sample'

const KEPT = 'try'
const BLANK = JSON.stringify({ pages: [{ id: 'page1', name: 'Page 1' }] })

/** The real editor without an account. The design stays in this browser. */
export function Try() {
  const [studio, setStudio] = createSignal<Studio>()
  const [trouble, setTrouble] = createSignal('')
  let open: Studio | undefined
  let gone = false
  const load = async () => {
    const kept = localStorage.getItem(KEPT)
    const opened: Opened = {
      card: {
        id: '',
        workspace: '',
        name: 'Night ferry',
        system: '',
        rules: '',
        share: '',
        created: 0,
        updated: 0,
        trashed: 0,
        source: '',
      },
      role: 'editor',
      doc: kept ?? BLANK,
      seq: 0,
      run: null,
      models: [],
      me: { id: '', email: '', name: '' },
    }
    open = await Studio.show('', opened)
    if (kept === null) {
      open.engine('change', { ops: values.map((token) => ({ op: 'set_token', token })), group: '' })
      open.engine('import', { html: sample, parent: open.about.now.page || 'page1', before: '', instead: '' })
      // Opened anew, so that the sample is where undo ends, and not a step that it takes away.
      const doc = open.engine('save', null)
      open.end()
      open = await Studio.show('', { ...opened, doc })
    }
    if (gone) {
      open.end()
      return
    }
    open.keep = (doc) => localStorage.setItem(KEPT, doc)
    setStudio(open)
  }
  const start = () => load().catch((error) => setTrouble(why(error)))
  const restart = () => {
    if (!confirm('Start the demo again? What you changed in it is lost.')) return
    // Without this, the last changes would be kept after all when it ends.
    if (open) open.keep = undefined
    open?.end()
    localStorage.removeItem(KEPT)
    setStudio(undefined)
    start()
  }
  onSettled(() => {
    start()
    return () => {
      gone = true
      open?.end()
    }
  })
  return (
    <Show when={studio()} keyed fallback={<div class="wait">{trouble() || 'Opening the editor'}</div>}>
      {(s) => <Bench s={s} join={DEMO ? SOURCE : me()?.open ? '/signup' : '/login'} restart={restart} />}
    </Show>
  )
}
