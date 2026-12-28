/** What everybody has to know who reads a design from the page. */

/** What lies above what among siblings: below all, in the flow, placed, and then by `z-index`. */
export const levelOf = (look: CSSStyleDeclaration, laid: boolean) => {
  const placed = look.position !== 'static'
  const z = placed || laid ? Number.parseInt(look.zIndex, 10) || 0 : 0
  if (z !== 0) return z > 0 ? z + 1 : z
  return placed || look.opacity !== '1' || look.transform !== 'none' || look.rotate !== 'none' || look.filter !== 'none'
    ? 1
    : 0
}

export const cased = (text: string, how: string) =>
  how === 'uppercase'
    ? text.toUpperCase()
    : how === 'lowercase'
      ? text.toLowerCase()
      : how === 'capitalize'
        ? text.charAt(0).toUpperCase() + text.slice(1)
        : text
