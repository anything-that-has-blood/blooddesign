import type { Component } from './engine'

export type Variant = Map<string, string>

/** `size=large, tone=quiet` as pairs. */
export const readVariant = (text: string): Variant =>
  new Map(
    text.split(',').flatMap((part): [string, string][] => {
      const [name = '', value = ''] = part.split('=').map((it) => it.trim())
      return name && value ? [[name, value]] : []
    }),
  )

const systemOf = (origin: string) => origin.split('/')[0] ?? ''

/** The components among which an instance of this one can choose, itself too. */
export const familyOf = (all: Component[], id: string): Component[] => {
  const own = all.find((c) => c.id === id)
  if (!own?.family) return []
  return all.filter((c) => c.family === own.family && systemOf(c.origin) === systemOf(own.origin))
}

/** Each property of a family with its values, in the order in which they come. */
export const properties = (family: Component[]): { name: string; values: string[] }[] => {
  const out = new Map<string, string[]>()
  for (const { variant } of family)
    for (const [name, value] of readVariant(variant)) {
      const values = out.get(name) ?? []
      if (!values.includes(value)) out.set(name, [...values, value])
    }
  return [...out].map(([name, values]) => ({ name, values }))
}

/** The one that has this value, and otherwise most in common with what is shown now. */
export const closest = (family: Component[], now: Variant, name: string, value: string): Component | undefined => {
  const near = (c: Component) => [...readVariant(c.variant)].filter(([k, v]) => now.get(k) === v).length
  return family.filter((c) => readVariant(c.variant).get(name) === value).sort((a, b) => near(b) - near(a))[0]
}

/** One entry for each family and each component without one. */
export const grouped = (all: Component[]): { name: string; first: Component; count: number }[] => {
  const out = new Map<string, { name: string; first: Component; count: number }>()
  for (const c of all) {
    const key = c.family ? `family ${systemOf(c.origin)} ${c.family}` : c.id
    const had = out.get(key)
    if (had) had.count += 1
    else out.set(key, { name: c.family || c.name, first: c, count: 1 })
  }
  return [...out.values()]
}
