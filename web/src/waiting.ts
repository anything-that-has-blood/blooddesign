/** A Figma file that somebody chose in the list of designs. The new design asks for it when it is open. */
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

/** Whether it begins as such a file does, so that no design is made for something else. */
export const looksRight = async (file: File) => /^(PK|fig-)/.test(await file.slice(0, 4).text())

/** Browsers and mail programs add `.zip` to the name, because such a file is one. */
export const isFigma = (file: File) => /\.fig(\.zip)?$/i.test(file.name)
export const figmaName = (file: File) => file.name.replace(/\.fig(\.zip)?$|\.zip$/i, '') || 'From Figma'
