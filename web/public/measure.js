/* Writes down what a browser shows of a screen: where layers and words are, and their colours. It decides nothing: the rules are
   in engine/checks.blood. The page loads this file, and the worker runs it in its own Chrome, so both see the same. */
globalThis.blooddesignMeasure = (root) => {
  const page = root.ownerDocument
  const view = page.defaultView
  const ink = page.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const known = new Map()
  const colour = (said) => {
    const had = known.get(said)
    if (had) return had
    const plain = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(said)
    let out
    if (plain) out = [Number(plain[1]), Number(plain[2]), Number(plain[3]), plain[4] === undefined ? 1 : Number(plain[4])]
    else {
      ink.clearRect(0, 0, 1, 1)
      ink.fillStyle = 'rgba(0, 0, 0, 0)'
      ink.fillStyle = said
      ink.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ink.getImageData(0, 0, 1, 1).data
      out = [r, g, b, a / 255]
    }
    known.set(said, out)
    return out
  }
  const zero = root.getBoundingClientRect()
  const near = (n) => Math.round(n * 10) / 10
  const cuts = (way) => way === 'hidden' || way === 'clip'
  const rolls = (way) => way === 'auto' || way === 'scroll'
  const parts = []
  const wordsOf = (from, layer, look, out) => {
    for (const one of from.childNodes) {
      if (one.nodeType === 1 && !one.dataset.id && one.localName !== 'svg') wordsOf(one, layer, look, out)
      if (one.nodeType !== 3 || one.data.trim() === '') continue
      const range = page.createRange()
      range.selectNodeContents(one)
      const lines = [...range.getClientRects()].filter((r) => r.width > 0)
      if (lines.length === 0) continue
      const own = view.getComputedStyle(one.parentElement)
      out.push({
        text: one.data.trim().slice(0, 80),
        own: one.parentElement === layer,
        color: colour(own.webkitTextFillColor || own.color),
        shine: own.webkitBackgroundClip === 'text',
        size: Number.parseFloat(own.fontSize),
        weight: Number(own.fontWeight),
        x: near(Math.min(...lines.map((r) => r.left)) - zero.x),
        y: near(Math.min(...lines.map((r) => r.top)) - zero.y),
        r: near(Math.max(...lines.map((r) => r.right)) - zero.x),
        b: near(Math.max(...lines.map((r) => r.bottom)) - zero.y),
        short: look.textOverflow === 'ellipsis' || look.webkitLineClamp !== 'none',
      })
    }
  }
  const read = (el, up, alpha, turned) => {
    const look = view.getComputedStyle(el)
    if (look.display === 'none') return
    const box = el.getBoundingClientRect()
    const at = parts.length
    const shows = alpha * Number.parseFloat(look.opacity)
    const isTurned = turned || look.transform !== 'none' || look.rotate !== 'none' || look.scale !== 'none'
    const words = []
    wordsOf(el, el, look, words)
    parts.push({
      id: el.dataset.id,
      up,
      x: near(box.x - zero.x),
      y: near(box.y - zero.y),
      w: near(box.width),
      h: near(box.height),
      alpha: shows,
      seen: look.visibility === 'visible',
      turned: isTurned,
      flows: look.position !== 'absolute' && look.position !== 'fixed',
      lays: /flex|grid/.test(look.display),
      cut_x: cuts(look.overflowX),
      cut_y: cuts(look.overflowY),
      roll_x: rolls(look.overflowX),
      roll_y: rolls(look.overflowY),
      ground: colour(look.backgroundColor),
      line: Number.parseFloat(look.borderTopWidth) || 0,
      // What nobody can name one colour for: pictures, gradients, drawings and what is mixed with the ground.
      mixed:
        look.backgroundImage !== 'none' ||
        look.backdropFilter !== 'none' ||
        look.filter !== 'none' ||
        look.mixBlendMode !== 'normal' ||
        el.localName === 'img' ||
        el.localName === 'iframe' ||
        el.firstElementChild?.localName === 'svg',
      words,
    })
    for (const kid of el.children) if (kid.dataset?.id) read(kid, at, shows, isTurned)
  }
  read(root, -1, 1, false)
  return parts
}
