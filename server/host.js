// One shared server per computer, even though two programs use it: the window and `npm run phone`.
// Whichever opens the database first runs it. The other forwards requests to it and takes over once it closes.
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { guard, toMiddleware } from './api.js'
import { createBackend } from './backend.js'
import { StoreBusy } from './store.js'

const DOOR = 'x-meldbot-door'
const TRIES = 20
const PAUSE = 150

/** The computer keeps the shared database here, whichever program runs it. */
export const homeFolder = () => process.env.MELDBOT_DATA || path.join(os.homedir(), '.meldbot')

/** @param {Parameters<typeof createBackend>[0]} options */
export function createHost(options) {
  const file = path.join(options.folder, 'server.json')
  let mine = null
  let claiming = null
  let closed = false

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
    const api = toMiddleware(guard(backend.api, { password: token }), ({ headers }) => JSON.parse(headers[DOOR] ?? '{}'))
    const server = createServer((req, res) => {
      res.setHeader(DOOR, '1')
      void api(req, res, () => res.writeHead(404).end())
    }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    writeFileSync(`${file}.tmp`, JSON.stringify({ port: server.address().port, token }), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
    mine = { ...backend, server }
  }

  async function forward(req, body, { safe, locked }) {
    const { port, token } = JSON.parse(readFileSync(file, 'utf8'))
    const { pathname, search } = new URL(req.url)
    const response = await fetch(`http://127.0.0.1:${port}${pathname}${search}`, {
      method: req.method,
      headers: {
        'content-type': req.headers.get('content-type') ?? '',
        'user-agent': req.headers.get('user-agent') ?? '',
        'x-meldbot-device': req.headers.get('x-meldbot-device') ?? '',
        'x-meldbot-client': req.headers.get('x-meldbot-client') ?? '',
        authorization: `Bearer ${token}`,
        [DOOR]: JSON.stringify({ safe, locked }),
      },
      body,
      signal: req.signal,
    })
    // The port may already belong to an entirely different program.
    if (!response.headers.has(DOOR)) throw new Error('Not Meldbot')
    return new Response(response.body, { status: response.status, headers: response.headers })
  }

  return {
    /** @type {import('./api.js').Handle} */
    async handle(req, door = {}) {
      if (!mine) await claim()
      if (mine) return mine.api(req, door)
      const body = req.method === 'POST' ? await req.arrayBuffer() : undefined
      for (let left = TRIES; ; left--) {
        try {
          return await forward(req, body, door)
        } catch {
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
