import { LIMITS, SPEECH } from '../core/dictation.js'
import { ChatError } from '../core/ports.js'
import { beside, isNear, readEndpoint, readKey, readText } from './dictation.js'

const DOC = 'speech'
const PATIENCE = 90_000
const LIST_PATIENCE = 10_000
const ENDPOINT = '/audio/speech'
const HEARD = '/audio/transcriptions'
/** Answers that mean the service cannot speak at all, or not without settings. */
const MUTE = new Set([400, 404, 405, 422, 501])

const NO_ANSWER = 'The speech service is not responding. Check that it is running and that this server can reach its address.'
const SPEECH_TASK = /text-to-speech|speech-synthesis|tts/i
const SPEECH_NAME = /tts|text-to-speech|kokoro|piper|speech(?!-to-text)/i

const originOf = (url) => new URL(url).origin

function refusal(status) {
  if (status === 401 || status === 403) return new ChatError('setup', `The speech service refused access (${status}). Check the API key and whether the service lets this server in.`)
  if (status === 404 || status === 405) return new ChatError('setup', `Nothing reads aloud at this address (${status}). Check the address in the server settings.`)
  if (status === 429 || status === 503) return new ChatError('limit', 'The speech service is busy or its limit is used up. Try again in a moment.')
  return new ChatError('missing', `The speech service returned error ${status}. Check the model and the voice in the server settings.`)
}

function listRefusal(status) {
  if (status === 401 || status === 403 || status === 429 || status === 503) return refusal(status)
  return new ChatError('missing', `The speech service did not give its list of voices (${status}).`)
}

function readInput(text) {
  const input = typeof text === 'string' ? text.trim() : ''
  if (!input || input.length > SPEECH.text) throw new ChatError('invalid', 'Invalid data.')
  return input
}

function readList(body, name) {
  let answer
  try {
    answer = JSON.parse(body)
  } catch {
    return []
  }
  return [answer, answer?.[name], answer?.data].find(Array.isArray) ?? []
}

const isName = (text, limit) => typeof text === 'string' && text !== '' && text === text.trim() && text.length <= limit && !/[\x00-\x1f\x7f]/.test(text)

function readVoices(body) {
  const found = new Map()
  for (const item of readList(body, 'voices')) {
    const id = typeof item === 'string' ? item : item?.id ?? item?.voice_id ?? item?.name
    if (isName(id, SPEECH.voice)) found.set(id, { id, name: isName(item?.name, SPEECH.voice) ? item.name : id })
  }
  return [...found.values()].slice(0, SPEECH.voices)
}

function readModels(body) {
  const found = new Set()
  for (const item of readList(body, 'models')) {
    const id = typeof item === 'string' ? item : item?.id ?? item?.name
    if (isName(id, LIMITS.model) && (typeof item?.task === 'string' ? SPEECH_TASK.test(item.task) : SPEECH_NAME.test(id))) found.add(id)
  }
  return [...found].slice(0, LIMITS.models)
}

/**
 * Until someone decides otherwise, a dictation service in a private network is also asked to read aloud.
 * @param {object} options
 * @param {import('../core/ports.js').Store} options.store
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {Pick<ReturnType<import('./dictation.js').openDictation>, 'service'>} options.dictation
 * @param {typeof fetch} [options.request]
 * @param {number} [options.patience]
 * @param {number} [options.listPatience]
 */
export function openSpeech({ store, vault, dictation, request = fetch, patience = PATIENCE, listPatience = LIST_PATIENCE }) {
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

  function targetOf(url) {
    const own = typeof url === 'string' && url.trim() ? readEndpoint(url, ENDPOINT) : ''
    const target = own || shared()
    if (!target) readEndpoint('')
    return { own, target }
  }

  async function list(from, key) {
    let response
    let body
    try {
      response = await request(from.href, {
        redirect: 'error', signal: AbortSignal.timeout(listPatience),
        headers: { accept: 'application/json', ...(key && { authorization: `Bearer ${key}` }) },
      })
      body = await response.text()
    } catch {
      throw new ChatError('missing', NO_ANSWER)
    }
    if ([404, 405, 501].includes(response.status)) return ''
    if (!response.ok) throw listRefusal(response.status)
    return body
  }

  async function ask({ url, model, voice }, input, key = keyOf(url)) {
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
      throw new ChatError('missing', NO_ANSWER)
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
      const { own, target } = targetOf(url)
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
    /** What the service offers. A service without such lists gives empty ones. */
    async voices({ url, key }) {
      const { target } = targetOf(url)
      const fresh = readKey(key)
      const [voices, models] = ['/audio/voices', '/models'].map((name) => beside(target, name, ENDPOINT))
      if (!voices || !models) return { voices: [], models: [] }
      const secret = fresh || keyOf(target)
      const [spoken, offered] = await Promise.all([list(voices, secret), list(models, secret).catch(() => '')])
      return { voices: readVoices(spoken), models: readModels(offered) }
    },
    /** Reads with settings that are not saved yet. */
    async sample({ text, url, key, model, voice }) {
      const input = readInput(text)
      const { target } = targetOf(url)
      const fresh = readKey(key)
      return ask({ url: target, model: readText(model, LIMITS.model), voice: readText(voice, SPEECH.voice) }, input, fresh || keyOf(target))
    },
    /** An empty answer means that the device should read with its own voice. */
    async speak({ text }) {
      const input = readInput(text)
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
