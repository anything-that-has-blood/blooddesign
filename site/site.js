/* The little that the site does by itself. It loads in the head, before anything shows, so that a dark page never begins white. */
const root = document.documentElement
const night = matchMedia('(prefers-color-scheme: dark)')

/** The same name as in the app, so on a server both have one choice. */
const chosen = () => {
  try {
    const it = localStorage.getItem('look')
    return it === 'light' || it === 'dark' ? it : 'system'
  } catch {
    return 'system'
  }
}
const showLook = (choice = chosen()) => {
  root.dataset.choice = choice
  root.dataset.look = choice === 'system' ? (night.matches ? 'dark' : 'light') : choice
  for (const b of document.querySelectorAll('#looks button')) b.setAttribute('aria-pressed', String(b.dataset.look === choice))
}
showLook()
night.addEventListener('change', () => showLook())

document.addEventListener('DOMContentLoaded', () => {
  const $ = (q, from = document) => from.querySelector(q)
  const all = (q, from = document) => [...from.querySelectorAll(q)]
  const base = document.body.dataset.base

  const told = $('#told')
  let quiet
  const tell = (words) => {
    told.textContent = words
    told.classList.add('on')
    clearTimeout(quiet)
    quiet = setTimeout(() => told.classList.remove('on'), 2200)
  }

  /* Light or dark. */
  const looks = $('#looks')
  const opener = $('[popovertarget="looks"]')
  let from = 0
  looks.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return
    showLook()
    from = scrollY
    const at = opener.getBoundingClientRect()
    looks.style.top = `${at.bottom + 4}px`
    looks.style.left = `${Math.max(8, Math.min(at.left, innerWidth - 206))}px`
  })
  addEventListener('scroll', () => looks.matches(':popover-open') && Math.abs(scrollY - from) > 10 && looks.hidePopover(), { passive: true })
  for (const b of all('button', looks))
    b.addEventListener('click', () => {
      const choice = b.dataset.look
      try {
        if (choice === 'system') localStorage.removeItem('look')
        else localStorage.setItem('look', choice)
      } catch {
        // Without storage it holds for this page.
      }
      showLook(choice)
      looks.hidePopover()
    })

  /* Copy what is beside the button. */
  for (const b of all('[data-copy]'))
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText($('code', b.parentElement).textContent.trimEnd())
        tell('Copied')
      } catch {
        tell('The browser did not allow copying. Select the text and copy it.')
      }
    })

  /* A link that takes a moment says so, and cannot be pressed twice. The words keep their place, so the button does not move. */
  const settle = (a) => {
    a.removeAttribute('aria-busy')
    $('.going-there', a)?.remove()
    const now = $('.doing', a)
    if (now) a.textContent = now.firstElementChild.textContent
  }
  for (const a of all('[data-slow]'))
    a.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      if (a.getAttribute('aria-busy')) return e.preventDefault()
      a.setAttribute('aria-busy', 'true')
      const spin = document.createElement('i')
      spin.className = 'spin'
      const now = document.createElement('span')
      now.setAttribute('role', 'status')
      now.append(spin, a.dataset.slow || 'Opening')
      if (a.classList.contains('btn')) {
        const was = document.createElement('span')
        was.className = 'off'
        was.append(...a.childNodes)
        const both = document.createElement('span')
        both.className = 'doing'
        both.append(was, now)
        a.append(both)
      } else {
        now.className = 'going-there'
        a.prepend(now)
      }
      setTimeout(() => {
        if (!a.getAttribute('aria-busy')) return
        settle(a)
        tell('This did not open. Check the connection and try again.')
      }, 20_000)
    })
  // Back from there, the browser may show this page as it was left.
  addEventListener('pageshow', () => all('[aria-busy]').forEach(settle))

  /* A press beside a dialog closes it, and does nothing else. */
  for (const d of all('dialog'))
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-close]')) d.close()
    })

  /* The contents on a phone. */
  const drawer = $('#drawer')
  $('[data-contents]')?.addEventListener('click', async () => {
    const body = $('.drawer-body')
    const here = $('#contents')
    if (!body.firstChild && here) {
      const list = here.cloneNode(true)
      list.removeAttribute('id')
      body.append(list)
    }
    drawer.showModal()
    if (!body.firstChild) await fillDrawer(body)
    $('[aria-current]', body)?.scrollIntoView({ block: 'center' })
  })
  // The first page has its list as topics.
  const fillDrawer = async (body) => {
    const list = document.createElement('nav')
    list.className = 'contents'
    list.setAttribute('aria-label', 'Contents')
    for (const topic of all('.topics section')) list.append($('h2', topic).cloneNode(true), $('ul', topic).cloneNode(true))
    if (!list.firstChild) {
      const a = document.createElement('a')
      a.href = `${base}/docs/`
      a.textContent = 'All pages'
      list.append(a)
    }
    body.append(list)
  }
  drawer?.addEventListener('click', (e) => e.target.closest('a') && drawer.close())

  /* Which heading somebody reads. */
  const marks = all('.on-page a')
  if (marks.length > 0) {
    const heads = marks.map((a) => document.getElementById(a.hash.slice(1)))
    let asked = false
    const mark = () => {
      asked = false
      const end = innerHeight + scrollY >= root.scrollHeight - 2
      const at = end ? heads.length - 1 : heads.findLastIndex((h) => h.getBoundingClientRect().top < 120)
      marks.forEach((a, i) => (i === Math.max(0, at) ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')))
    }
    addEventListener(
      'scroll',
      () => {
        if (asked) return
        asked = true
        requestAnimationFrame(mark)
      },
      { passive: true },
    )
    mark()
  }
  const side = $('.side')
  const now = side && $('[aria-current]', side)
  if (now && now.offsetTop > side.clientHeight - 80) side.scrollTop = now.offsetTop - side.clientHeight / 2

  /* The search. It loads its list when somebody first opens it. */
  const finder = $('#finder')
  if (!finder) return
  const field = $('input', finder)
  const state = $('.finder-state', finder)
  const found = $('#found')
  let list
  const load = async () => {
    const spin = document.createElement('i')
    spin.className = 'spin'
    state.replaceChildren(spin, 'Loading the search')
    try {
      const answer = await fetch(`${base}/site/search.json`, { signal: AbortSignal.timeout(20_000) })
      if (!answer.ok) throw new Error(String(answer.status))
      list = await answer.json()
      state.textContent = ''
      look()
    } catch {
      const again = document.createElement('button')
      again.type = 'button'
      again.className = 'btn'
      again.textContent = 'Try again'
      again.addEventListener('click', load)
      state.replaceChildren('The search did not load.', again)
    }
  }
  const openFinder = () => {
    if (finder.open) return
    if (drawer.open) drawer.close()
    finder.showModal()
    field.select()
    if (!list) load()
  }
  /** The text around the first word that was found, with each found word marked. */
  const excerpt = (text, words) => {
    const low = text.toLowerCase()
    const first = Math.min(...words.map((w) => low.indexOf(w)).filter((i) => i >= 0), text.length)
    let from = first === text.length ? 0 : Math.max(0, first - 50)
    if (from > 0) from = text.indexOf(' ', from) + 1
    const part = (from > 0 ? '… ' : '') + text.slice(from, from + 180)
    const out = document.createElement('p')
    const safe = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    part.split(new RegExp(`(${safe})`, 'i')).forEach((piece, i) => {
      if (i % 2 === 0) return out.append(piece)
      const mark = document.createElement('mark')
      mark.textContent = piece
      out.append(mark)
    })
    return out
  }
  const look = () => {
    if (!list) return
    const words = field.value.toLowerCase().split(/\s+/).filter(Boolean)
    found.replaceChildren()
    state.textContent = ''
    if (words.length === 0) return
    const scored = []
    for (const p of list) {
      const title = (p.at || p.page).toLowerCase()
      const text = p.text.toLowerCase()
      const page = p.page.toLowerCase()
      let score = p.at ? 0 : 1
      for (const w of words) {
        const n = (title.startsWith(w) ? 12 : title.includes(w) ? 8 : 0) + (p.at && page.includes(w) ? 3 : 0) + (text.includes(w) ? 2 : 0)
        if (n === 0) {
          score = -1
          break
        }
        score += n
      }
      if (score > 0) scored.push([score, p])
    }
    scored.sort((a, b) => b[0] - a[0])
    if (scored.length === 0) {
      state.textContent = `Nothing has “${field.value.trim()}” in it.`
      return
    }
    for (const [, p] of scored.slice(0, 20)) {
      const a = document.createElement('a')
      a.href = p.to
      const title = document.createElement('strong')
      title.append(p.page)
      if (p.at) title.append($('.finder-next').content.cloneNode(true), p.at)
      a.append(title, excerpt(p.text, words))
      const li = document.createElement('li')
      li.append(a)
      found.append(li)
    }
    pick(0)
  }
  const pick = (i) => {
    const links = all('a', found)
    if (links.length === 0) return
    const at = (i + links.length) % links.length
    links.forEach((a, n) => (n === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')))
    if (i !== 0) links[at].scrollIntoView({ block: 'nearest' })
  }
  const picked = () => all('a', found).findIndex((a) => a.hasAttribute('aria-current'))
  field.addEventListener('input', look)
  field.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      pick(picked() + (e.key === 'ArrowDown' ? 1 : -1))
    }
    if (e.key === 'Enter' && !e.isComposing) $('a[aria-current]', found)?.click()
  })
  found.addEventListener('click', (e) => e.target.closest('a') && finder.close())
  for (const b of all('[data-find]')) b.addEventListener('click', openFinder)
  addEventListener('keydown', (e) => {
    const writes = e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')
    if ((e.key === '/' && !writes && !e.metaKey && !e.ctrlKey) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault()
      openFinder()
    }
  })
})
