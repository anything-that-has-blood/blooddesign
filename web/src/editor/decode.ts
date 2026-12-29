/** Decodes pictures beside the page, with their colours put right, so that the page only has to pass them on to the card. */
type Asked = { what: number; src: string; less: number }

const paper = new OffscreenCanvas(1, 1)
const pen = paper.getContext('2d', { willReadFrequently: true })

const decode = async ({ what, src, less }: Asked) => {
  let bits: ImageBitmap | undefined
  try {
    const raw = await createImageBitmap(await (await fetch(src)).blob())
    if (pen) {
      paper.width = Math.max(1, Math.round(raw.width / 2 ** less))
      paper.height = Math.max(1, Math.round(raw.height / 2 ** less))
      pen.imageSmoothingQuality = 'high'
      pen.drawImage(raw, 0, 0, paper.width, paper.height)
      raw.close()
      bits = await createImageBitmap(paper, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' })
    }
  } catch {
    // A picture from another server may not be read. The painter leaves it out.
  }
  if (bits) postMessage({ what, src, less, bits }, { transfer: [bits] })
  else postMessage({ what, src, less })
}

// One after the other, because they share the canvas.
let last = Promise.resolve()
addEventListener('message', (e: MessageEvent<Asked>) => {
  last = last.then(() => decode(e.data))
})
