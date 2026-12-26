import { createSignal, onSettled, Show } from 'solid-js'
import { type Opened, why } from '../api'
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
  onSettled(() => {
    let open: Studio | undefined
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
        open.turnTo('')
      }
      open.keep = (doc) => localStorage.setItem(KEPT, doc)
      setStudio(open)
    }
    load().catch((error) => setTrouble(why(error)))
    return () => open?.end()
  })
  return (
    <Show when={studio()} keyed fallback={<div class="wait">{trouble() || 'Opening the editor'}</div>}>
      {(s) => <Bench s={s} join={me()?.open ? '/signup' : '/login'} />}
    </Show>
  )
}
