import { get, post, type Skill } from '../api'
import { copyText, tell, tellWhy } from '../ui'
import type { Studio } from './studio'

export const kinds: { id: Skill['kind']; text: string; hint: string }[] = [
  { id: 'move', text: 'Moves', hint: 'Work on what is there. Pick a layer first to keep it to that.' },
  { id: 'piece', text: 'Pieces', hint: 'Things to design, with what makes them good.' },
  { id: 'look', text: 'Looks', hint: 'Colours, fonts and shapes that fit together, by day and by night.' },
  { id: 'rule', text: 'Rules', hint: 'What you switch on here holds for everything that agents do in this design.' },
]

export const loadShelf = (s: Studio) =>
  get<Skill[]>(s.stays ? `/workspaces/${s.opened.card.workspace}/skills` : '/skills').then(
    (all) => s.shelf.set(all),
    tellWhy,
  )

export const hasAgent = (s: Studio) => s.stays && s.may && s.opened.models.length > 0

/** Takes a skill for the next message. Without an agent here, its words go to the one that somebody has elsewhere. */
export const choose = (s: Studio, skill: Skill): boolean => {
  if (!hasAgent(s)) {
    copyText(skill.text, `${skill.name} is copied. Paste it to your own agent.`)
    return false
  }
  if (!s.chosen.now.includes(skill.id)) s.chosen.set([...s.chosen.now.slice(-5), skill.id])
  return true
}
export const unchoose = (s: Studio, id: string) => s.chosen.set(s.chosen.now.filter((c) => c !== id))

/** Whether anything that is drawn follows the values of a look. */
const follows = (s: Studio, skill: Skill): boolean => {
  const doc = s.engine('save', null)
  return skill.values.some((v) => doc.includes(`var(--${v.name})`))
}

export const useLook = async (s: Studio, skill: Skill) => {
  const { name, values } = skill
  s.change(values.map((token) => ({ op: 'set_token', token })))
  s.card.set({ ...s.card.now, system: skill.id })
  if (s.stays) await post(`/files/${s.file}/system`, { id: skill.id, values: false }).catch(tellWhy)
  if (s.layers.now.length === 0 || follows(s, skill)) return
  const restyle = s.shelf.now.find((k) => k.id === 'restyle')
  if (restyle && hasAgent(s)) {
    choose(s, restyle)
    tell(`This design has colours of its own. Send “${restyle.name}”, and the agent brings it into ${name}.`)
  } else tell(`${name} is in the values now. This design does not use them yet.`)
}

export const dropLook = (s: Studio) => {
  s.card.set({ ...s.card.now, system: '' })
  if (s.stays) post(`/files/${s.file}/system`, { id: '' }).catch(tellWhy)
}

export const rulesOf = (s: Studio) => s.card.see().rules.split(' ').filter(Boolean)

export const flipRule = (s: Studio, id: string) => {
  const now = s.card.now.rules.split(' ').filter(Boolean)
  const ids = now.includes(id) ? now.filter((r) => r !== id) : [...now, id]
  s.card.set({ ...s.card.now, rules: ids.join(' ') })
  post(`/files/${s.file}/rules`, { ids }).catch((error) => {
    s.card.set({ ...s.card.now, rules: now.join(' ') })
    tellWhy(error)
  })
}

/** What fits best to some letters: first where they begin the name, then where they are in it, then in what it is about. Its group counts when nothing else fits. */
export const search = (all: Skill[], words: string): Skill[] => {
  const want = words.trim().toLowerCase()
  if (want === '') return all
  const rank = (k: Skill) => {
    const name = k.name.toLowerCase()
    if (name.startsWith(want) || k.id === want) return 0
    if (name.includes(want)) return 1
    return k.about.toLowerCase().includes(want) ? 2 : 3
  }
  const near = all
    .map((k) => ({ k, at: rank(k) }))
    .filter(({ at }) => at < 3)
    .sort((a, b) => a.at - b.at)
    .map(({ k }) => k)
  return near.length > 0 ? near : all.filter((k) => k.group.toLowerCase().includes(want))
}

/** A skill in the form that coding agents keep: a head with name and description, then the text. */
export const readSkillFile = (file: string): { name: string; about: string; text: string } => {
  const [, head = '', text = file] = file.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/) ?? []
  const field = (name: string) =>
    (head.match(new RegExp(`^${name}:[ \\t]*(.*(?:\\r?\\n[ \\t]+.*)*)`, 'm'))?.[1] ?? '')
      .replace(/^[>|][+-]?\s*/, '')
      .replace(/\s*\r?\n\s+/g, ' ')
      .replace(/^(['"])(.*)\1$/, '$2')
      .trim()
  const title = text.match(/^#\s+(.+)$/m)?.[1] ?? ''
  const name = (field('name') || title).replaceAll('-', ' ')
  return { name: name && `${name[0]?.toUpperCase()}${name.slice(1)}`, about: field('description'), text: text.trim() }
}
