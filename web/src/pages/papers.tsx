import { For, Show } from 'solid-js'
import { askAgain, offered } from '../insights'
import { me } from '../me'

const names = { privacy: 'Privacy', imprint: 'Impressum' }

/** Links to the pages that whoever runs the server wrote about themselves, and a mail to them. The server has the pages, so they open anew. */
export const Papers = () => (
  <>
    <For each={me()?.papers ?? []}>
      {(paper) => (
        <a href={`/${paper}`} target="_self">
          {names[paper]}
        </a>
      )}
    </For>
    <Show when={me()?.contact}>{(address) => <a href={`mailto:${address()}`}>Contact</a>}</Show>
    <Show when={offered()}>
      <button type="button" class="link" onClick={askAgain}>
        Analytics
      </button>
    </Show>
  </>
)
