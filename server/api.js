// Adapter HTTP: tłumaczy żądania interfejsu na polecenia wspólnego serwera, a jego zmiany na strumień zdarzeń.
import { createHash, timingSafeEqual } from 'node:crypto'
import os from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { isLocal } from '../core/chat.js'
import { ChatError } from '../core/ports.js'
import app from '../package.json' with { type: 'json' }

/** Rośnie, gdy starszy interfejs przestaje pasować do serwera. */
const API = 1
const MAX_BODY = 60 * 1024 * 1024
/** Cisza dłuższa niż ta znaczy, że połączenie padło (interfejs czeka trochę dłużej). */
const BEAT = 15_000
/** Tyle zdarzeń może czekać na powolne urządzenie. Potem łączy się od nowa i dostaje sam wynik. */
const MAX_WAITING = 500
const STATUS = { invalid: 400, forbidden: 403, 'not-found': 404, conflict: 409, limit: 429, setup: 503, missing: 503 }

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status, code, error) => json({ code, error }, status)

/**
 * Drzwi, przez które przyszło żądanie; tożsamość sprawdza już `guard`.
 * @typedef {object} Door
 * @property {boolean} [safe] nikt po drodze nie podejrzy ani nie podmieni danych, więc można stąd zgodzić się na polecenie
 * @property {boolean} [locked] do wejścia potrzebne jest hasło
 * @typedef {(req: Request, door?: Door) => Promise<Response>} Handle
 */

/** @returns {Handle} */
export function createApi({ hub, chat }) {
  const status = ({ safe = true, locked = false }) =>
    ({ ...chat.status(), name: os.hostname(), editable: chat.editable, locked: false, protected: locked, safe })

  const commands = {
    send: hub.send,
    stop: hub.stop,
    retry: hub.retry,
    rename: hub.rename,
    read: hub.read,
    remove: hub.remove,
    restore: hub.restore,
    layout: hub.arrange,
    download: ({ provider }) => chat.download(provider),
    'sign-in': ({ provider }) => chat.signIn(provider).start(),
    'sign-in-state': ({ provider }) => ({ state: chat.signIn(provider).state() }),
    'sign-in-code': ({ provider, code }) => chat.signIn(provider).enter(code),
    adopt: (body) => hub.adopt(body),
    answer(body, { safe = true }) {
      if (body.answer && !safe) throw new ChatError('forbidden', 'Ta sieć nie jest szyfrowana, więc zgodę dasz w aplikacji na komputerze.')
      hub.approve(body)
    },
    settings(body, door) {
      if (body.agents) hub.assign(body.agents)
      else hub.configure(body)
      return status(door)
    },
  }

  return async function handle(req, door = {}) {
    const url = new URL(req.url)
    const [, , name, id] = url.pathname.split('/')
    try {
      if (req.method === 'GET') {
        if (name === 'info') return json({ app: 'meldbot', version: app.version, api: API })
        if (name === 'status') return json(status(door))
        if (name === 'providers') return json(await chat.describe(id))
        if (name === 'limits') return json(await chat.limits(id))
        if (name === 'events') return watch(hub, url.searchParams)
      }
      if (req.method !== 'POST' || id !== undefined || !Object.hasOwn(commands, name)) {
        return fail(404, 'not-found', 'Nie ma takiego adresu.')
      }
      // Wymóg JSON-a blokuje żądania z obcych stron (przeglądarka musiałaby najpierw zapytać o CORS).
      if (!req.headers.get('content-type')?.startsWith('application/json')) return fail(415, 'invalid', 'Oczekiwano danych JSON.')
      const body = await req.json().catch(() => null)
      if (typeof body !== 'object' || !body) return fail(400, 'invalid', 'Nieprawidłowe dane.')
      return json((await commands[name](body, door)) ?? {})
    } catch (error) {
      if (error instanceof ChatError) return fail(STATUS[error.code] ?? 502, error.code, error.message)
      console.error(error)
      return fail(500, 'server', 'Błąd aplikacji. Ponów.')
    }
  }
}

/** Najpierw wszystko, czego urządzenie nie ma, a potem zmiany na żywo. */
function watch(hub, query) {
  const encoder = new TextEncoder()
  let leave
  let beat
  const close = () => {
    clearInterval(beat)
    leave?.()
  }
  const stream = new ReadableStream({
    start(controller) {
      const end = () => {
        close()
        controller.close()
      }
      const send = (text) => (controller.desiredSize < -MAX_WAITING ? end() : controller.enqueue(encoder.encode(text)))
      const tell = (event) => (event ? send(`data: ${JSON.stringify(event)}\n\n`) : end())
      const since = query.get('since')
      tell(hub.snapshot(query.get('store'), since ? Number(since) : NaN))
      leave = hub.subscribe(tell)
      beat = setInterval(() => send(':\n\n'), BEAT)
      beat.unref?.()
    },
    cancel: close,
  })
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
  })
}

const same = (a, b) => {
  const hash = (value) => createHash('sha256').update(value).digest()
  return timingSafeEqual(hash(a), hash(b))
}

/**
 * Sprawdza hasło. Bez hasła wpuszcza tylko z tego samego komputera. Wersję serwera zna każdy.
 * @param {Handle} handle
 * @returns {Handle}
 */
export const guard = (handle, { password } = {}) => async (req, door) => {
  const url = new URL(req.url)
  if (url.pathname === '/api/info') return handle(req, door)
  if (password) {
    const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
    if (!same(encodeURIComponent(password), given)) {
      if (given) await wait(1000)
      return fail(401, 'password', 'Podaj kod dostępu.')
    }
  } else if (!isLocal(url)) {
    return fail(403, 'forbidden', 'Dostęp spoza tego komputera wymaga hasła na serwerze.')
  }
  return handle(req, { ...door, locked: Boolean(password) })
}

/** Połączenie z tego samego komputera albo przez Tailscale, który sam szyfruje. HTTPS kończy się na tym samym komputerze. */
export const isPrivate = (address = '') => {
  const ip = address.replace(/^::ffff:/, '')
  const [a, b] = ip.split('.').map(Number)
  return a === 127 || ip === '::1' || (a === 100 && b >= 64 && b < 128) || ip.startsWith('fd7a:115c:a1e0:')
}

/**
 * Podpina API pod serwer HTTP Node.js (`next` dostaje wszystko spoza /api/).
 * @param {Handle} handle
 * @param {(req: import('node:http').IncomingMessage) => Door} [doorOf]
 */
export const toMiddleware = (handle, doorOf = ({ socket }) => ({ safe: isPrivate(socket.localAddress) })) => async (req, res, next) => {
  if (!req.url.startsWith('/api/')) return next()
  const gone = new AbortController()
  res.on('close', () => gone.abort())
  try {
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) return tooLarge(res)
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY) return tooLarge(res)
      chunks.push(chunk)
    }
    const response = await handle(
      new Request(new URL(req.url, `http://${req.headers.host || 'invalid'}`), {
        method: req.method,
        headers: Object.entries(req.headers).filter(([name]) => ['authorization', 'content-type'].includes(name)),
        body: chunks.length && req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined,
        signal: gone.signal,
      }),
      doorOf(req),
    )
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.flushHeaders()
    if (!response.body) return res.end()
    const reader = response.body.getReader()
    const leave = () => void reader.cancel().catch(() => {})
    // Strumień zdarzeń sam się nie kończy, więc rozłączone urządzenie trzeba wypisać.
    if (gone.signal.aborted) return leave()
    gone.signal.addEventListener('abort', leave, { once: true })
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!res.write(value)) await new Promise((resolve) => {
        res.once('drain', resolve)
        res.once('close', resolve)
      })
    }
    res.end()
  } catch {
    if (res.headersSent) res.destroy()
    else res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"Błąd serwera."}')
  }
}

function tooLarge(res) {
  res.writeHead(413, { 'content-type': 'application/json', connection: 'close' })
  res.end(JSON.stringify({ code: 'invalid', error: 'Wiadomość z załącznikami jest za duża.' }))
}
