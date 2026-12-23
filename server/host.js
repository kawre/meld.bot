// Jeden wspólny serwer na komputerze, choć korzystają z niego dwa programy: okno i `npm run phone`.
// Prowadzi go ten, który pierwszy otworzy bazę. Drugi przekazuje mu żądania, a po jego zamknięciu przejmuje pracę.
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

/** Tu komputer trzyma wspólną bazę, niezależnie od tego, który program ją prowadzi. */
export const homeFolder = () => process.env.MELDBOT_DATA || path.join(os.homedir(), '.meldbot')

/** @param {Parameters<typeof createBackend>[0]} options */
export function createHost(options) {
  const file = path.join(options.folder, 'serwer.json')
  let mine = null
  let claiming = null
  let closed = false

  /** Przejmuje bazę, jeśli jest wolna. Równoległe próby łączy w jedną. */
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
      headers: { 'content-type': req.headers.get('content-type') ?? '', authorization: `Bearer ${token}`, [DOOR]: JSON.stringify({ safe, locked }) },
      body,
      signal: req.signal,
    })
    // Port mógł już dostać zupełnie inny program.
    if (!response.headers.has(DOOR)) throw new Error('To nie Meldbot')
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
          if (left === 0 || closed || req.signal.aborted) return Response.json({ code: 'network', error: 'Meldbot właśnie się uruchamia. Ponów za chwilę.' }, { status: 503 })
        }
        await wait(PAUSE)
        await claim()
        if (mine) return mine.api(new Request(req.url, { method: req.method, headers: req.headers, body }), door)
      }
    },
    /** Otwiera bazę od razu, zanim ktoś o coś zapyta. */
    start: claim,
    /** Czeka, aż agenci skończą. Praca, która stoi na pytaniu o zgodę, sama się nie skończy, więc na nią nie czekamy. */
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
