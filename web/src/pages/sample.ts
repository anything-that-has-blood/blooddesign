import type { Token } from '../editor/engine'

/** What the design of the page without an account begins with. */
export const values: Token[] = [
  { name: 'ink', value: '#10243a', dark: '#eaf1f6', kind: 'color' },
  { name: 'muted', value: '#54687b', dark: '#9db0c0', kind: 'color' },
  { name: 'bg', value: '#e9f0f4', dark: '#0d1b2a', kind: 'color' },
  { name: 'surface', value: '#ffffff', dark: '#172a3c', kind: 'color' },
  { name: 'accent', value: '#ffd23f', dark: '#ffd23f', kind: 'color' },
  { name: 'on-accent', value: '#10243a', dark: '#10243a', kind: 'color' },
  { name: 'line', value: '#d3e0e8', dark: '#24394c', kind: 'color' },
  { name: 'stroke', value: '1px', kind: 'size', min: 0, max: 6, step: 1 },
  { name: 'shadow', value: 'none', kind: 'shadow' },
  { name: 'weight-head', value: '700', kind: 'number', min: 300, max: 900, step: 100 },
  { name: 'font-head', value: "'Schibsted Grotesk', sans-serif", kind: 'font' },
  { name: 'font-body', value: "'Schibsted Grotesk', sans-serif", kind: 'font' },
  { name: 'radius', value: '18px', kind: 'size', min: 0, max: 40, step: 1 },
]

const FONT = 'font-family:var(--font-body)'
const HEAD = 'font-family:var(--font-head);font-weight:var(--weight-head)'
const CARD =
  'border:var(--stroke) solid var(--line);border-radius:var(--radius);background-color:var(--surface);box-shadow:var(--shadow)'
const PHONE = `width:390px;height:680px;padding:28px 20px;display:flex;flex-direction:column;gap:14px;background-color:var(--bg);color:var(--ink);overflow:hidden;${FONT}`

const crossing = (time: string, to: string, left: string) => `
  <a data-name="${time}" data-link="#ticket" style="display:flex;align-items:center;gap:16px;padding:18px;${CARD}">
    <strong style="font-size:30px;${HEAD};letter-spacing:-0.03em;line-height:1">${time}</strong>
    <div data-name="Way" style="display:flex;flex-direction:column;gap:2px;flex-grow:1;flex-basis:0">
      <span style="font-size:15px;font-weight:600">${to}</span>
      <span style="font-size:13px;color:var(--muted)">${left}</span>
    </div>
  </a>`

const seats = `<style>
  body { display: grid; gap: 14px; padding: 18px; background: var(--surface); color: var(--ink); font: 14px var(--font-body) }
  #rows { display: grid; grid-template-columns: repeat(3, 1fr) 0 repeat(3, 1fr); gap: 8px }
  #rows button { aspect-ratio: 1; border: 0; border-radius: 9px; background: var(--bg); color: inherit; font: inherit; cursor: pointer }
  #rows button:nth-child(6n + 4) { grid-column: 5 }
  #rows button:disabled { opacity: .35; cursor: default; text-decoration: line-through }
  #rows button[aria-pressed=true] { background: var(--accent); color: var(--on-accent); font-weight: 700 }
</style>
<div id="rows"></div>
<output id="sum">Pick your seats</output>
<script>
  const taken = ['1B', '2E', '2F', '3A']
  const picked = new Set()
  const rows = document.getElementById('rows')
  for (const row of [1, 2, 3])
    for (const place of 'ABCDEF') {
      const seat = document.createElement('button')
      seat.textContent = row + place
      seat.disabled = taken.includes(row + place)
      seat.ariaPressed = 'false'
      seat.onclick = () => {
        picked.delete(row + place) || picked.add(row + place)
        seat.ariaPressed = String(picked.has(row + place))
        document.getElementById('sum').textContent = picked.size
          ? [...picked].join(', ') + ' for ' + picked.size * 14 + ' €'
          : 'Pick your seats'
      }
      rows.append(seat)
    }
</script>`

const quoted = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

export const sample = `
<div id="times" data-name="Timetable" style="position:absolute;left:0px;top:0px;${PHONE}">
  <span style="font-size:14px;color:var(--muted)">Harbour north</span>
  <h1 style="font-size:40px;${HEAD};letter-spacing:-0.035em;line-height:1.02">Tonight across the bay</h1>
  <div data-name="Crossings" style="display:flex;flex-direction:column;gap:10px;margin-top:14px">
    ${crossing('19:40', 'Lighthouse pier', '14 seats left')}
    ${crossing('20:55', 'Lighthouse pier', '31 seats left')}
    ${crossing('22:10', 'Saltmarsh', 'The last one today')}
  </div>
</div>
<div id="ticket" data-name="Crossing" style="position:absolute;left:470px;top:0px;${PHONE}">
  <a data-link="back" style="font-size:14px;color:var(--muted)">← All crossings</a>
  <div data-name="Times" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:4px 12px">
    <strong style="font-size:76px;${HEAD};letter-spacing:-0.055em;line-height:0.9">19:40</strong>
    <span style="font-size:15px;color:var(--muted)">35 minutes</span>
  </div>
  <div data-name="Route" style="display:flex;justify-content:space-between;padding-top:14px;padding-bottom:14px;border-top:1px dashed var(--line);border-bottom:1px dashed var(--line);font-size:15px">
    <span>Harbour north</span><span>Lighthouse pier</span>
  </div>
  <iframe data-name="Seats" style="width:350px;height:238px;${CARD}" srcdoc="${quoted(seats)}"></iframe>
  <div data-name="Book" style="display:flex;justify-content:center;align-items:center;height:56px;margin-top:auto;border-radius:var(--radius);background-color:var(--accent);color:var(--on-accent);font-size:17px;font-weight:700">Hold my seats</div>
</div>`
