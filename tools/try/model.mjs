// A model that is not one: speaks both languages, draws a card, looks at it, and says so. For trying the whole way without a key.
import { createServer } from 'node:http'

const card = `<div data-name="Card" style="width:320px;padding:24px;display:flex;flex-direction:column;gap:12px;background:#fff;border-radius:16px;font-family:'Space Grotesk'"><h2 style="margin:0;font-size:24px">Hello</h2><p style="margin:0;color:#555">Drawn by a model.</p></div>`

const read = async (req) => JSON.parse(Buffer.concat(await Array.fromAsync(req)).toString())
const pause = (ms) => new Promise((done) => setTimeout(done, ms))

createServer(async (req, res) => {
  const body = await read(req)
  const claude = req.url.endsWith('/v1/messages')
  const all = JSON.stringify(body.messages)
  const design = JSON.stringify(body.system ?? body.messages[0].content).match(/with the id ([a-z0-9]+)/)?.[1]
  const drawn = all.match(/New: ([a-z0-9-]+)/)?.[1]
  const seen = all.includes('image/png')
  const step = !drawn ? ['draw', { design, html: card }] : !seen ? ['look', { design, node: drawn }] : undefined
  const words = step ? (step[0] === 'draw' ? 'I draw a card. ' : 'I look at it. ') : 'Done: a card with a greeting.'
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`)
  if (claude) {
    send({ type: 'message_start', message: { usage: { input_tokens: 100 } } })
    send({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    for (const w of words.split(/(?<= )/)) { send({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: w } }); await pause(30) }
    send({ type: 'content_block_stop', index: 0 })
    if (step) {
      send({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: `t${Date.now()}`, name: step[0], input: {} } })
      send({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: JSON.stringify(step[1]) } })
      send({ type: 'content_block_stop', index: 1 })
    }
    send({ type: 'message_delta', delta: { stop_reason: step ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 20 } })
  } else {
    for (const w of words.split(/(?<= )/)) { send({ choices: [{ index: 0, delta: { content: w } }] }); await pause(30) }
    if (step) send({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: `t${Date.now()}`, type: 'function', function: { name: step[0], arguments: JSON.stringify(step[1]) } }] } }] })
    send({ choices: [{ index: 0, delta: {}, finish_reason: step ? 'tool_calls' : 'stop' }] })
    send({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } })
    res.write('data: [DONE]\n\n')
  }
  res.end()
}).listen(Number(process.argv[2] ?? 9444), process.argv[3] ?? '127.0.0.1')
