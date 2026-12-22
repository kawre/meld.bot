// Wspólne API czatu: używa go serwer PWA, Vite w trybie dev i proces główny Electrona.
// Klucz do modelu nigdy nie trafia do interfejsu.
import { createHash, timingSafeEqual } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'

export const DEFAULTS = { baseUrl: 'https://api.grok.com/v1', model: 'grok-4.7' }

const MAX_BODY = 60 * 1024 * 1024
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status, code, error) => json({ code, error }, status)

const same = (a, b) => {
  const hash = (value) => createHash('sha256').update(value).digest()
  return timingSafeEqual(hash(a), hash(b))
}

const isLocal = (url) => LOCAL.has(url.hostname)

/** Konfiguracja ze zmiennych środowiskowych (serwer i dev). */
export const envConfig = (env) => ({
  apiKey: env.XAI_API_KEY || '',
  baseUrl: env.MELDBOT_BASE_URL || DEFAULTS.baseUrl,
  model: env.MELDBOT_MODEL || DEFAULTS.model,
})

/**
 * @param {object} options
 * @param {() => {apiKey: string, baseUrl: string, model: string}} options.getConfig
 * @param {(config: object) => void} [options.saveConfig] tylko desktop: ustawienia edytowane w aplikacji
 * @param {string} [options.password] hasło dostępu; bez niego API odpowiada tylko na localhost
 * @param {typeof fetch} [options.fetch]
 */
export function createApi({ getConfig, saveConfig, password, fetch: request = fetch }) {
  const status = () => {
    const { apiKey, baseUrl, model } = getConfig()
    return { ready: Boolean(apiKey), editable: Boolean(saveConfig), locked: false, protected: Boolean(password), baseUrl, model }
  }

  return async function handle(req) {
    const url = new URL(req.url)
    // Desktop ma własny protokół app://, niedostępny dla obcych stron.
    if (!saveConfig) {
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

    const route = `${req.method} ${url.pathname}`
    if (route === 'GET /api/status') return json(status())
    if (route !== 'POST /api/chat' && !(route === 'POST /api/settings' && saveConfig)) {
      return fail(404, 'not-found', 'Nie ma takiego adresu.')
    }

    // Wymóg JSON-a blokuje żądania z obcych stron (przeglądarka musiałaby najpierw zapytać o CORS).
    if (!req.headers.get('content-type')?.startsWith('application/json')) {
      return fail(415, 'invalid', 'Oczekiwano danych JSON.')
    }
    let body
    try {
      body = await req.json()
    } catch {
      return fail(400, 'invalid', 'Nieprawidłowe dane.')
    }

    if (url.pathname === '/api/settings') {
      const error = applySettings(body, getConfig(), saveConfig)
      return error ? fail(400, 'invalid', error) : json(status())
    }
    return chat(body, getConfig(), request, req.signal)
  }
}

function applySettings(body, current, save) {
  const text = (value) => (typeof value === 'string' ? value.trim() : '')
  const baseUrl = (text(body?.baseUrl) || DEFAULTS.baseUrl).replace(/\/+$/, '')
  const model = text(body?.model) || DEFAULTS.model
  let apiKey = text(body?.apiKey)
  let url
  try {
    url = new URL(baseUrl)
  } catch {
    return 'Adres API jest nieprawidłowy.'
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url))) {
    return 'Adres API musi zaczynać się od https://.'
  }
  if (!apiKey) {
    // Zapisany klucz nie może po cichu trafić do innego dostawcy.
    if (!current.apiKey || new URL(current.baseUrl).origin !== url.origin) return 'Podaj klucz API dla tego adresu.'
    apiKey = current.apiKey
  }
  if (!/^[\x21-\x7e]+$/.test(apiKey)) return 'Klucz API zawiera niedozwolone znaki.'
  try {
    save({ apiKey, baseUrl, model })
  } catch (error) {
    return error.message
  }
}

function toInput(messages) {
  if (!Array.isArray(messages) || messages.length === 0) throw new Error()
  return messages.map(({ role, text, files = [] }) => {
    if (typeof text !== 'string' || !Array.isArray(files)) throw new Error()
    if (role === 'assistant') return { role, content: text }
    if (role !== 'user') throw new Error()
    const content = files.map(({ name, kind, data }) => {
      if (typeof data !== 'string') throw new Error()
      if (kind !== 'image') return { type: 'input_text', text: `Plik „${name}”:\n\n${data}` }
      if (!data.startsWith('data:image/')) throw new Error()
      return { type: 'input_image', image_url: data, detail: 'auto' }
    })
    if (text) content.push({ type: 'input_text', text })
    return { role, content }
  })
}

const profiles = new Map([
  ['meldbot', 'Jesteś Meldbotem, rzeczowym i życzliwym asystentem.'],
  ['byte', 'Masz na imię Byte. Pomagasz programować. Diagnozuj przyczyny błędów, proponuj minimalne poprawki i pokazuj, jak je przetestować.'],
  ['luna', 'Masz na imię Luna. Pomagasz pisać i redagować. Dopasuj styl do odbiorcy, zachowaj sens oryginału i podaj gotowy tekst.'],
  ['atlas', 'Masz na imię Atlas. Pomagasz analizować dane i planować. Oddzielaj fakty od założeń, porównuj warianty i wskazuj kolejny krok.'],
])

async function chat(body, { apiKey, baseUrl, model }, request, signal) {
  if (!apiKey) return fail(503, 'setup', 'Model nie jest jeszcze podłączony. Dodaj klucz API.')
  let input
  try {
    input = toInput(body?.messages)
  } catch {
    return fail(400, 'invalid', 'Nieprawidłowa wiadomość.')
  }

  const upstream = new AbortController()
  const abort = () => upstream.abort()
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) abort()

  let response
  try {
    response = await request(`${baseUrl}/responses`, {
      method: 'POST',
      redirect: 'error',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({
        model,
        input,
        instructions: `${profiles.get(body.agent) ?? profiles.get('meldbot')} Odpowiadaj zwięźle, w języku użytkownika, w Markdownie. Dzisiejsza data: ${new Date().toISOString().slice(0, 10)}.`,
        reasoning: { effort: body.think ? 'high' : 'low' },
        store: false,
        stream: true,
      }),
      signal: upstream.signal,
    })
  } catch {
    return fail(502, 'network', 'Nie udało się połączyć z modelem. Sprawdź połączenie i ponów.')
  }
  if (!response.ok) return explain(response)

  const reader = response.body.getReader()
  return new Response(
    new ReadableStream({
      async pull(controller) {
        try {
          const { done, value } = await reader.read()
          if (done) controller.close()
          else controller.enqueue(value)
        } catch (error) {
          controller.error(error)
        }
      },
      cancel: abort,
    }),
    { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } },
  )
}

async function explain(response) {
  const raw = await response.text().catch(() => '')
  let detail = ''
  try {
    const { error } = JSON.parse(raw)
    detail = typeof error === 'string' ? error : (error?.message ?? '')
  } catch {
    // Odpowiedź nie jest JSON-em, wystarczy kod.
  }
  // Grok zgłasza błędny klucz kodem 400.
  if (response.status === 401 || /incorrect api key|invalid api key/i.test(detail)) {
    return fail(502, 'setup', 'Klucz API został odrzucony. Sprawdź go w ustawieniach.')
  }
  if (response.status === 429) return fail(429, 'limit', 'Przekroczono limit zapytań. Spróbuj za chwilę.')
  return fail(502, 'model', `Model zwrócił błąd ${response.status}${detail ? `: ${detail.slice(0, 300)}` : '.'}`)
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
