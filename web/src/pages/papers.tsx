import { For } from 'solid-js'
import { me } from '../me'

const names = { privacy: 'Privacy', imprint: 'Impressum' }

/** Links to the pages that whoever runs the server wrote about themselves. The server has them, so they open anew. */
export const Papers = () => (
  <For each={me()?.papers ?? []}>
    {(paper) => (
      <a href={`/${paper}`} target="_self">
        {names[paper]}
      </a>
    )}
  </For>
)
