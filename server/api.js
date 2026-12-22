// Adapter HTTP: tłumaczy żądania interfejsu na wywołania rdzenia. Używa go serwer PWA, Vite i Electron.
import { createHash, timingSafeEqual } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { isLocal } from '../core/chat.js'
import { ChatError } from '../core/ports.js'

const MAX_BODY = 60 * 1024 * 1024
const STATUS = { invalid: 400, 'not-found': 404, limit: 429, setup: 503, missing: 503 }

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status, code, error) => json({ code, error }, status)

const same = (a, b) => {
  const hash = (value) => createHash('sha256').update(value).digest()
  return timingSafeEqual(hash(a), hash(b))
}

/**
 * @param {object} options
 * @param {ReturnType<import('../core/chat.js').createChat>} options.chat
 * @param {string} [options.password] hasło dostępu; bez niego API odpowiada tylko na localhost
 * @param {boolean} [options.trusted] desktop: protokół app:// jest niedostępny dla obcych stron
 */
export function createApi({ chat, password, trusted = false }) {
  const status = () => ({ ...chat.status(), editable: chat.editable, locked: false, protected: Boolean(password) })

  async function route(req, url) {
    const name = `${req.method} ${url.pathname}`
    if (name === 'GET /api/status') return json(status())
    if (name.startsWith('GET /api/providers/') && chat.editable) return json(await chat.describe(url.pathname.split('/')[3]))
    if (name !== 'POST /api/chat' && name !== 'POST /api/steer' && !(name === 'POST /api/settings' && chat.editable)) {
      return fail(404, 'not-found', 'Nie ma takiego adresu.')
    }

    // Wymóg JSON-a blokuje żądania z obcych stron (przeglądarka musiałaby najpierw zapytać o CORS).
    if (!req.headers.get('content-type')?.startsWith('application/json')) {
      return fail(415, 'invalid', 'Oczekiwano danych JSON.')
    }
    const body = await req.json().catch(() => null)
    if (!body) return fail(400, 'invalid', 'Nieprawidłowe dane.')

    if (url.pathname === '/api/settings') {
      if (body.agents) chat.assign(body.agents)
      else chat.configure(body)
      return json(status())
    }
    if (url.pathname === '/api/steer') {
      chat.steer(body)
      return json({})
    }
    const gone = new AbortController()
    const text = await chat.reply(body, AbortSignal.any([req.signal, gone.signal]))
    return new Response(toEvents(text, gone), {
      headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
    })
  }

  return async function handle(req) {
    const url = new URL(req.url)
    if (!trusted) {
      if (password) {
        const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
        if (!same(encodeURIComponent(password), given)) {
          if (given) await wait(1000)
          return fail(401, 'password', 'Podaj hasło dostępu.')
        }
      } else if (!isLocal(url)) {
        return fail(403, 'forbidden', 'Dostęp spoza tego komputera wymaga ustawienia MELDBOT_PASSWORD na serwerze.')
      }
    }
    try {
      return await route(req, url)
    } catch (error) {
      if (error instanceof ChatError) return fail(STATUS[error.code] ?? 502, error.code, error.message)
      console.error(error)
      return fail(500, 'server', 'Błąd aplikacji. Ponów.')
    }
  }
}

/** Strumień dla interfejsu: fragmenty `text`, `step`, `steered` i `team`, a na końcu zawsze `done` albo `error`. */
function toEvents(text, gone) {
  const encoder = new TextEncoder()
  const iterator = text[Symbol.asyncIterator]()
  return new ReadableStream({
    async pull(controller) {
      let event
      try {
        const { done, value } = await iterator.next()
        event = done ? { type: 'done' } : typeof value === 'string' ? { type: 'text', text: value } : { type: Object.keys(value)[0], ...value }
      } catch (error) {
        event =
          error instanceof ChatError
            ? { type: 'error', code: error.code, error: error.message }
            : { type: 'error', code: 'network', error: 'Połączenie z modelem zostało przerwane. Ponów odpowiedź.' }
      }
      if (gone.signal.aborted) return
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      if (event.type === 'done' || event.type === 'error') controller.close()
    },
    cancel: () => gone.abort(),
  })
}

/** Podpina API pod serwer HTTP Node.js (`next` dostaje wszystko spoza /api/). */
export const toMiddleware = (handle) => async (req, res, next) => {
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
    )
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.flushHeaders()
    for await (const chunk of response.body ?? []) res.write(chunk)
    res.end()
  } catch {
    if (res.headersSent) res.destroy()
    else res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"Błąd serwera."}')
  }
}

function tooLarge(res) {
  res.writeHead(413, { 'content-type': 'application/json', connection: 'close' })
  res.end(JSON.stringify({ code: 'invalid', error: 'Rozmowa z załącznikami jest za duża. Zacznij nową.' }))
}
