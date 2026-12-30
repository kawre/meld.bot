import { LIMITS, SPEECH } from '../core/dictation.js'
import { ChatError } from '../core/ports.js'
import { isNear, readEndpoint, readKey, readText } from './dictation.js'

const DOC = 'speech'
const PATIENCE = 90_000
const ENDPOINT = '/audio/speech'
const HEARD = '/audio/transcriptions'
/** Answers that mean the service cannot speak at all, or not without settings. */
const MUTE = new Set([400, 404, 405, 422, 501])

const originOf = (url) => new URL(url).origin

function refusal(status) {
  if (status === 401 || status === 403) return new ChatError('setup', `The speech service refused access (${status}). Check the API key and whether the service lets this server in.`)
  if (status === 404 || status === 405) return new ChatError('setup', `Nothing reads aloud at this address (${status}). Check the address in the server settings.`)
  if (status === 429 || status === 503) return new ChatError('limit', 'The speech service is busy or its limit is used up. Try again in a moment.')
  return new ChatError('missing', `The speech service returned error ${status}. Check the model and the voice in the server settings.`)
}

/**
 * Until someone decides otherwise, a dictation service in a private network is also asked to read aloud.
 * @param {object} options
 * @param {import('../core/ports.js').Store} options.store
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {Pick<ReturnType<import('./dictation.js').openDictation>, 'service'>} options.dictation
 * @param {typeof fetch} [options.request]
 * @param {number} [options.patience]
 */
export function openSpeech({ store, vault, dictation, request = fetch, patience = PATIENCE }) {
  let saved = store.readDoc(DOC)
  let mute = ''
  const put = (next) => {
    store.writeDoc(DOC, next)
    saved = next
  }
  const shared = () => {
    const url = dictation.service()?.url
    return url?.endsWith(HEARD) ? url.slice(0, -HEARD.length) + ENDPOINT : ''
  }

  function find() {
    if (saved === null) return
    const url = saved?.url || shared()
    if (!url) return
    if (!saved && (mute === url || !isNear(new URL(url).hostname))) return
    return { url, model: saved?.model ?? '', voice: saved?.voice ?? '', trial: !saved }
  }

  const ownSecret = (url) => (saved?.secret?.origin === originOf(url) ? saved.secret : undefined)
  function sharedKey(url) {
    const service = dictation.service()
    return service && originOf(service.url) === originOf(url) ? service.key() : ''
  }
  function keyOf(url) {
    const secret = ownSecret(url)
    if (!secret) return sharedKey(url)
    try {
      if (vault?.kind === secret.kind) return vault.open(secret.text)
    } catch {}
    throw new ChatError('setup', 'The saved key for reading aloud cannot be opened. Enter it again in the server settings.')
  }

  const show = () => {
    const service = find()
    return { on: Boolean(service), shared: shared(), url: saved?.url ?? '', model: saved?.model ?? '', voice: saved?.voice ?? '', key: Boolean(service && ownSecret(service.url)) }
  }

  async function ask({ url, model, voice }, input) {
    const key = keyOf(url)
    let response
    let audio
    try {
      response = await request(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(patience),
        headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) },
        body: JSON.stringify({ input, response_format: 'mp3', ...(model && { model }), ...(voice && { voice }) }),
      })
      audio = Buffer.from(await response.arrayBuffer())
    } catch {
      throw new ChatError('missing', 'The speech service is not responding. Check that it is running and that this server can reach its address.')
    }
    if (!response.ok) throw Object.assign(refusal(response.status), { mute: MUTE.has(response.status) })
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
    if (!audio.length || audio.length > SPEECH.audio || !/^audio\/[\w.+-]+$|^application\/octet-stream$/.test(type)) {
      throw Object.assign(new ChatError('missing', 'The speech service gave an answer Meldbot does not understand. Check its address.'), { mute: true })
    }
    return { data: audio.toString('base64'), type: type.startsWith('audio/') ? type : 'audio/mpeg' }
  }

  return {
    ready: () => Boolean(find()),
    show,
    save({ url, key, model, voice }) {
      const own = typeof url === 'string' && url.trim() ? readEndpoint(url, ENDPOINT) : ''
      const target = own || shared()
      if (!target) readEndpoint('')
      const next = { url: own, model: readText(model, LIMITS.model), voice: readText(voice, SPEECH.voice) }
      const fresh = readKey(key)
      if (fresh && !vault) throw new ChatError('invalid', 'This server has no safe place for the key.')
      const secret = fresh ? { kind: vault.kind, text: vault.seal(fresh), origin: originOf(target) } : ownSecret(target)
      put({ ...next, ...(secret && { secret }) })
      return show()
    },
    remove() {
      put(null)
      return show()
    },
    /** An empty answer means that the device should read with its own voice. */
    async speak({ text }) {
      const input = typeof text === 'string' ? text.trim() : ''
      if (!input || input.length > SPEECH.text) throw new ChatError('invalid', 'Invalid data.')
      const service = find()
      if (!service) return {}
      try {
        return await ask(service, input)
      } catch (error) {
        if (!service.trial) throw error
        if (error.mute) mute = service.url
        return {}
      }
    },
  }
}
