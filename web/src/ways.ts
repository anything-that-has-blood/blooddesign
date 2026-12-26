import { HANDLE } from './brand'

const mcp = `${location.origin}/mcp`

/** How each coding agent gets to know this service. */
export const ways = [
  {
    id: 'claude',
    name: 'Claude Code',
    text: `claude mcp add --transport http ${HANDLE} ${mcp}`,
    next: 'Run this in a terminal. Then type /mcp in Claude Code and log in.',
  },
  {
    id: 'codex',
    name: 'Codex',
    text: `codex mcp add ${HANDLE} --url ${mcp}`,
    next: 'Run this in a terminal. Codex opens the login.',
  },
  {
    id: 'cursor',
    name: 'Cursor, VS Code and others',
    text: `{ "mcpServers": { "${HANDLE}": { "url": "${mcp}" } } }`,
    next: 'Put this into the MCP settings of the editor, and log in when it asks.',
  },
  {
    id: 'web',
    name: 'Claude and ChatGPT on the web',
    text: mcp,
    next: 'Add this address as a connector in the settings, and log in.',
  },
]
