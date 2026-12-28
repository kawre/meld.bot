// One shared server per computer, even though two programs use it: the window and `npm run phone`.
// Whichever opens the database first runs it. The other forwards requests to it and takes over once it closes.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { toMiddleware } from './api.js'
import { createBackend } from './backend.js'
import { StoreBusy } from './store.js'

const same = (a, b) => {
  const hash = (value) => createHash('sha256').update(value).digest()
  return timingSafeEqual(hash(a), hash(b))
}

const DOOR = 'x-meldbot-door'
const TRIES = 20
const PAUSE = 150
const MAX_AUTH_BODY = 16 * 1024

/** The computer keeps the shared database here, whichever program runs it. */
export const homeFolder = () => process.env.MELDBOT_DATA || path.join(os.homedir(), '.meldbot')

/** @param {Parameters<typeof createBackend>[0]} options */
export function createHost(options) {
  const file = path.join(options.folder, 'server.json')
  let mine = null
  let claiming = null
  let closed = false
  let target = null
  const readTarget = () => (target ??= JSON.parse(readFileSync(file, 'utf8')))

  /** Takes over the database if it is free. Parallel attempts are merged into one. */
  const claim = () => (claiming ??= open().finally(() => (claiming = null)))
  async function open() {
    if (mine || closed) return
    let backend
    try {
      backend = createBackend(options)
    } catch (error) {
      if (error instanceof StoreBusy) return
      throw error
    }
    const token = randomBytes(32).toString('hex')
    const api = toMiddleware(backend.api, ({ headers }) => JSON.parse(headers[DOOR] ?? '{}'))
    const server = createServer(async (req, res) => {
      res.setHeader(DOOR, '1')
      const given = req.headers.authorization?.replace(/^Bearer /, '') ?? ''
      if (!same(token, given)) return res.writeHead(401, { 'content-type': 'application/json' }).end('{"code":"password","error":"Enter the access code."}')
      if (req.url === '/_device-auth' && req.method === 'POST') {
        try {
          const chunks = []
          let size = 0
          for await (const chunk of req) {
            size += chunk.length
            if (size > MAX_AUTH_BODY) return res.writeHead(413, { 'content-type': 'application/json' }).end('{"error":"Too large."}')
            chunks.push(chunk)
          }
          const { action, value } = JSON.parse(Buffer.concat(chunks).toString())
          const result = action === 'authenticate' ? backend.devices.authenticate(value)
            : action === 'hasPair' ? backend.devices.hasPair(value)
            : action === 'claimPair' ? backend.devices.claimPair(value)
            : undefined
          return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ result: result ?? null }))
        } catch {
          if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"Invalid data."}')
          return
        }
      }
      void api(req, res, () => res.writeHead(404).end())
    }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    writeFileSync(`${file}.tmp`, JSON.stringify({ port: server.address().port, token }), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
    mine = { ...backend, server }
  }

  async function forward(req, body, { safe, locked, device, auth }) {
    const { port, token } = readTarget()
    const { pathname, search } = new URL(req.url)
    const response = await fetch(`http://127.0.0.1:${port}${pathname}${search}`, {
      method: req.method,
      headers: {
        'content-type': req.headers.get('content-type') ?? '',
        'user-agent': req.headers.get('user-agent') ?? '',
        'x-meldbot-client': req.headers.get('x-meldbot-client') ?? '',
        authorization: `Bearer ${token}`,
        [DOOR]: JSON.stringify({ safe, locked, device, auth }),
      },
      body,
      signal: req.signal,
    })
    // The port may already belong to an entirely different program.
    if (!response.headers.has(DOOR) || response.status === 401) throw new Error('Not Meldbot')
    return new Response(response.body, { status: response.status, headers: response.headers })
  }

  async function deviceAuth(action, value) {
    if (!mine) await claim()
    if (mine) return mine.devices[action](value)
    for (let left = TRIES; ; left--) {
      try {
        const { port, token } = readTarget()
        const response = await fetch(`http://127.0.0.1:${port}/_device-auth`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify({ action, value }),
        })
        if (!response.headers.has(DOOR) || !response.ok) throw new Error('Not Meldbot')
        return (await response.json()).result ?? undefined
      } catch {
        target = null
        if (left === 0 || closed) return undefined
      }
      await wait(PAUSE)
      await claim()
      if (mine) return mine.devices[action](value)
    }
  }

  return {
    devices: {
      authenticate: (value) => deviceAuth('authenticate', value),
      hasPair: async (value) => Boolean(await deviceAuth('hasPair', value)),
      claimPair: async (value) => Boolean(await deviceAuth('claimPair', value)),
    },
    /** @type {import('./api.js').Handle} */
    async handle(req, door = {}) {
      if (!mine) await claim()
      if (mine) return mine.api(req, door)
      const body = req.method === 'POST' ? await req.arrayBuffer() : undefined
      for (let left = TRIES; ; left--) {
        try {
          return await forward(req, body, door)
        } catch {
          target = null
          if (left === 0 || closed || req.signal.aborted) return Response.json({ code: 'network', error: 'Meldbot is just starting. Try again in a moment.' }, { status: 503 })
        }
        await wait(PAUSE)
        await claim()
        if (mine) return mine.api(new Request(req.url, { method: req.method, headers: req.headers, body }), door)
      }
    },
    /** Opens the database right away, before anyone asks for anything. */
    start: claim,
    /** Waits until the agents finish. Work stuck on a permission request will not end by itself, so we do not wait for it. */
    async idle() {
      while (mine?.hub.working) await wait(500)
    },
    close() {
      closed = true
      mine?.close()
      mine?.server.closeAllConnections()
      mine?.server.close()
      mine = null
    },
  }
}
