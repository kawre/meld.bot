// Meldbot's own tools for agents (MCP over HTTP), for programs running on the same computer as the server.
// Every agent in a chat has a secret address of its own, which works only while its reply lasts.
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import app from '../package.json' with { type: 'json' }

/** The largest file of an agent, with room for how a program writes down other letters than English. */
const MAX_BODY = 8 * 1024 * 1024
/** A message to another agent can take minutes. A sign of life keeps the connection from being closed as dead. */
const BEAT = 10_000

const UP_FRONT = 'antigravity/alwaysLoad'

const refuse = (text) => new Error(text)

const resting = (list) => ({
  list,
  resting: true,
  call: async () => {
    throw refuse('The reply has ended.')
  },
})

/** @returns {import('../core/ports.js').Tools & {close(): void}} */
export function createTools({ beat = BEAT, maxDesks = 200 } = {}) {
  /** Kept between replies, because a program with a session remembers the address. */
  const tokens = new Map()
  const desks = new Map()
  let listening = null

  async function answer(desk, { method, params }, stop) {
    if (method === 'initialize') {
      return {
        protocolVersion: params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'meldbot', version: app.version },
      }
    }
    if (method === 'ping') return {}
    if (method === 'tools/list') return { tools: desk.list.map(({ rare, ...tool }) => (rare ? tool : { ...tool, _meta: { [UP_FRONT]: true } })) }
    if (method !== 'tools/call') return undefined
    try {
      const result = await desk.call(params?.name, params?.arguments ?? {}, stop)
      const parts = result?.parts ?? [result?.image ? result : { text: result }]
      return { content: parts.map(({ image, text }) => (image ? { type: 'image', mimeType: image.type, data: Buffer.from(image.data).toString('base64') } : { type: 'text', text })) }
    } catch (error) {
      return { content: [{ type: 'text', text: error.message }], isError: true }
    }
  }

  async function handle(req, res) {
    // A page in a browser always gives its origin, and none has any business here.
    if (req.headers.origin || !/^127\.0\.0\.1(:|$)/.test(req.headers.host ?? '')) return res.writeHead(403).end()
    const desk = desks.get(req.url.slice(1))
    if (!desk) return res.writeHead(404).end()
    if (req.method === 'DELETE') return res.writeHead(200).end()
    if (req.method !== 'POST') return res.writeHead(405, { allow: 'POST, DELETE' }).end()
    let text = ''
    for await (const chunk of req.setEncoding('utf8')) {
      text += chunk
      if (text.length > MAX_BODY) return res.writeHead(413).end()
    }
    let message
    try {
      message = JSON.parse(text)
    } catch {
      return res.writeHead(400).end()
    }
    // A notification needs no answer.
    if (message?.id === undefined || !message.method) return res.writeHead(202).end()

    const gone = new AbortController()
    res.on('close', () => gone.abort())
    const live = message.method === 'tools/call' && req.headers.accept?.includes('text/event-stream')
    let timer
    if (live) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).flushHeaders()
      timer = setInterval(() => res.write(':\n\n'), beat)
    }
    const result = await answer(desk, message, gone.signal).finally(() => clearInterval(timer))
    if (gone.signal.aborted) return
    const reply = JSON.stringify({ jsonrpc: '2.0', id: message.id, ...(result ? { result } : { error: { code: -32601, message: 'Method not found' } }) })
    if (live) res.end(`event: message\ndata: ${reply}\n\n`)
    else res.writeHead(200, { 'content-type': 'application/json' }).end(reply)
  }

  /** The port opens with the first reply. */
  async function listen() {
    const server = createServer((req, res) => {
      handle(req, res).catch(() => res.destroy())
    }).listen(0, '127.0.0.1')
    server.unref()
    await once(server, 'listening')
    return server
  }

  return {
    async open(key, desk, { once = false } = {}) {
      listening ??= listen()
      const { port } = (await listening).address()
      let token = tokens.get(key)
      if (!token) token = randomBytes(24).toString('hex')
      tokens.delete(key)
      tokens.set(key, token)
      desks.set(token, desk)
      for (const [oldKey, oldToken] of tokens) {
        if (tokens.size <= maxDesks) break
        if (oldKey === key || !desks.get(oldToken)?.resting) continue
        tokens.delete(oldKey)
        desks.delete(oldToken)
      }
      return {
        url: `http://127.0.0.1:${port}/${token}`,
        close() {
          if (desks.get(token) !== desk) return
          if (!once) return void desks.set(token, resting(desk.list))
          desks.delete(token)
          if (tokens.get(key) === token) tokens.delete(key)
        },
      }
    },
    close() {
      tokens.clear()
      desks.clear()
      void listening?.then((server) => {
        server.closeAllConnections()
        server.close()
      })
    },
  }
}
