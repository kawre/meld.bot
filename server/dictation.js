import { BlockList, isIP } from 'node:net'
import { LIMITS } from '../core/dictation.js'
import { ChatError } from '../core/ports.js'

const DOC = 'dictation'
const PATIENCE = 120_000
const ENDPOINT = '/audio/transcriptions'

const near = new BlockList()
for (const [address, bits] of [['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]]) near.addSubnet(address, bits)
near.addAddress('::1', 'ipv6')
near.addSubnet('fc00::', 7, 'ipv6')

function isNear(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '')
  const family = isIP(host)
  if (family) return near.check(host, family === 4 ? 'ipv4' : 'ipv6')
  return !host.includes('.') || /\.(?:local|lan|internal|home\.arpa|ts\.net)$/.test(host)
}

export function readEndpoint(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  const url = text.length <= LIMITS.url && /^https?:\/\//i.test(text) ? URL.parse(text) : null
  if (!url || url.username || url.password) throw new ChatError('invalid', 'Enter the whole address of the service, e.g. https://api.example.com/v1.')
  if (url.protocol === 'http:' && !isNear(url.hostname)) throw new ChatError('invalid', 'Without HTTPS the service has to be in a private network. Enter an address starting with https://.')
  url.hash = ''
  const path = url.pathname.replace(/\/+$/, '')
  if (!path) url.pathname = `/v1${ENDPOINT}`
  else if (/\/v\d+$/.test(path)) url.pathname = path + ENDPOINT
  return url.href
}

function readText(raw, limit) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text.length > limit || /[\x00-\x1f\x7f]/.test(text)) throw new ChatError('invalid', 'Invalid data.')
  return text
}

function refusal(status) {
  if (status === 401 || status === 403) return new ChatError('setup', `The speech recognition service refused access (${status}). Check the API key and whether the service lets this server in.`)
  if (status === 404 || status === 405) return new ChatError('setup', `There is no speech recognition at this address (${status}). Check the address in the server settings.`)
  if (status === 413) return new ChatError('invalid', 'The speech recognition service says that this recording is too long.')
  if (status === 429 || status === 503) return new ChatError('limit', 'The speech recognition service is busy or its limit is used up. Try again in a moment.')
  return new ChatError('missing', `The speech recognition service returned error ${status}. Check the model and the language in the server settings.`)
}

function readAnswer(body, type) {
  let text
  try {
    text = JSON.parse(body)?.text
  } catch {
    if (type?.startsWith('text/plain')) text = body
  }
  if (typeof text !== 'string') throw new ChatError('missing', 'The speech recognition service gave an answer Meldbot does not understand. Check its address.')
  return text.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim()
}

/**
 * @param {object} options
 * @param {import('../core/ports.js').Store} options.store
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {typeof fetch} [options.request]
 * @param {number} [options.patience]
 */
export function openDictation({ store, vault, request = fetch, patience = PATIENCE }) {
  let saved = store.readDoc(DOC) ?? null
  const put = (next) => {
    store.writeDoc(DOC, next)
    saved = next
  }
  const show = () => (saved ? { url: saved.url, model: saved.model, language: saved.language, key: Boolean(saved.secret) } : { url: '', model: '', language: '', key: false })

  function keyOf({ secret }) {
    if (!secret) return ''
    try {
      if (vault?.kind === secret.kind) return vault.open(secret.text)
    } catch {}
    throw new ChatError('setup', 'The saved key for speech recognition cannot be opened. Enter it again in the server settings.')
  }

  return {
    ready: () => Boolean(saved),
    show,
    save({ url, key, model, language }) {
      const next = { url: readEndpoint(url), model: readText(model, LIMITS.model), language: readText(language, LIMITS.language) }
      if (!/^(?:[a-z]{2,3}(?:-[a-z\d]{2,8})*)?$/i.test(next.language)) throw new ChatError('invalid', 'Enter the language as a code, e.g. en, or leave the field empty.')
      const fresh = readText(key, LIMITS.key)
      if (/[^\x21-\x7e]/.test(fresh)) throw new ChatError('invalid', 'This does not look like an API key.')
      if (fresh && !vault) throw new ChatError('invalid', 'This server has no safe place for the key.')
      const kept = saved && new URL(saved.url).origin === new URL(next.url).origin ? saved.secret : undefined
      const secret = fresh ? { kind: vault.kind, text: vault.seal(fresh) } : kept
      put({ ...next, ...(secret && { secret }) })
      return show()
    },
    remove() {
      put(null)
      return show()
    },
    async transcribe({ data }) {
      if (!saved) throw new ChatError('setup', 'Dictation is not set up on this server.')
      const audio = Buffer.from(typeof data === 'string' ? data : '', 'base64')
      if (audio.length > LIMITS.audio) throw new ChatError('invalid', 'This recording is too long.')
      if (audio.toString('latin1', 0, 4) !== 'RIFF' || audio.toString('latin1', 8, 12) !== 'WAVE') throw new ChatError('invalid', 'Invalid data.')
      const { url, model, language } = saved
      const key = keyOf(saved)
      const form = new FormData()
      form.set('file', new Blob([audio], { type: 'audio/wav' }), 'dictation.wav')
      if (model) form.set('model', model)
      if (language) form.set('language', language)
      let response
      let body
      try {
        response = await request(url, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(patience),
          headers: { accept: 'application/json', ...(key && { authorization: `Bearer ${key}` }) },
          body: form,
        })
        body = await response.text()
      } catch {
        throw new ChatError('missing', 'The speech recognition service is not responding. Check that it is running and that this server can reach its address.')
      }
      if (!response.ok) throw refusal(response.status)
      return { text: readAnswer(body, response.headers.get('content-type')) }
    },
  }
}
