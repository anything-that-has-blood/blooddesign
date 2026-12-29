/** A Figma file or web pages that somebody chose in the list of designs. The new design asks for it when it is open. */
let waiting: { design: string; file: File } | undefined

export const letWait = (design: string, file: File) => {
  waiting = { design, file }
}

export const takeWaiting = (design: string): File | undefined => {
  if (waiting?.design !== design) return undefined
  const { file } = waiting
  waiting = undefined
  return file
}

/** Whether the name says that there is a design in it, and not a picture. Browsers and mail programs add `.zip` to a Figma file. */
export const isDesign = (file: File) => /\.(fig|zip|html?)$/i.test(file.name)
export const figmaName = (file: File) => file.name.replace(/\.fig(\.zip)?$|\.zip$/i, '') || 'From Figma'
