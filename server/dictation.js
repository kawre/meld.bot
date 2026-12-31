import { BlockList, isIP } from 'node:net'
import { LIMITS } from '../core/dictation.js'
import { ChatError } from '../core/ports.js'

const DOC = 'dictation'
const PATIENCE = 120_000
const LIST_PATIENCE = 10_000
const LIVE_PATIENCE = 10_000
const LIST_AGE = 60_000
const ENDPOINT = '/audio/transcriptions'

const near = new BlockList()
for (const [address, bits] of [['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]]) near.addSubnet(address, bits)
near.addAddress('::1', 'ipv6')
near.addSubnet('fc00::', 7, 'ipv6')

export function isNear(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '')
  const family = isIP(host)
  if (family) return near.check(host, family === 4 ? 'ipv4' : 'ipv6')
  return !host.includes('.') || /\.(?:local|lan|internal|home\.arpa|ts\.net)$/.test(host)
}

export function readEndpoint(raw, endpoint = ENDPOINT) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  const url = text.length <= LIMITS.url && /^https?:\/\//i.test(text) ? URL.parse(text) : null
  if (!url || url.username || url.password) throw new ChatError('invalid', 'Enter the whole address of the service, e.g. https://api.example.com/v1.')
  if (url.protocol === 'http:' && !isNear(url.hostname)) throw new ChatError('invalid', 'Without HTTPS the service has to be in a private network. Enter an address starting with https://.')
  url.hash = ''
  const path = url.pathname.replace(/\/+$/, '')
  if (!path) url.pathname = `/v1${endpoint}`
  else if (/\/v\d+$/.test(path)) url.pathname = path + endpoint
  return url.href
}

export function readText(raw, limit) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text.length > limit || /[\x00-\x1f\x7f]/.test(text)) throw new ChatError('invalid', 'Invalid data.')
  return text
}

function readSettings({ url, model, language }) {
  const settings = { url: readEndpoint(url), model: readText(model, LIMITS.model), language: readText(language, LIMITS.language) }
  if (!/^(?:[a-z]{2,3}(?:-[a-z\d]{2,8})*)?$/i.test(settings.language)) throw new ChatError('invalid', 'Enter the language as a code, e.g. en, or leave the field empty.')
  return settings
}

export function readKey(raw) {
  const key = readText(raw, LIMITS.key)
  if (/[^\x21-\x7e]/.test(key)) throw new ChatError('invalid', 'This does not look like an API key.')
  return key
}

function readPreset(env) {
  if (!env.MELDBOT_DICTATION_URL) return
  try {
    return {
      settings: readSettings({ url: env.MELDBOT_DICTATION_URL, model: env.MELDBOT_DICTATION_MODEL, language: env.MELDBOT_DICTATION_LANGUAGE }),
      key: readKey(env.MELDBOT_DICTATION_KEY),
    }
  } catch (error) {
    console.warn(`The dictation settings in .env were skipped. ${error.message}`)
  }
}

function refusal(status) {
  if (status === 401 || status === 403) return new ChatError('setup', `The speech recognition service refused access (${status}). Check the API key and whether the service lets this server in.`)
  if (status === 404 || status === 405) return new ChatError('setup', `There is no speech recognition at this address (${status}). Check the address in the server settings.`)
  if (status === 413) return new ChatError('invalid', 'The speech recognition service says that this recording is too long.')
  if (status === 429 || status === 503) return new ChatError('limit', 'The speech recognition service is busy or its limit is used up. Try again in a moment.')
  return new ChatError('missing', `The speech recognition service returned error ${status}. Check the model and the language in the server settings.`)
}

function listRefusal(status) {
  if (status === 401 || status === 403 || status === 429 || status === 503) return refusal(status)
  return new ChatError('missing', `The speech recognition service did not give its list of models (${status}).`)
}

export function beside(raw, name, endpoint = ENDPOINT) {
  const url = new URL(readEndpoint(raw, endpoint))
  if (!url.pathname.endsWith(endpoint)) return
  url.pathname = url.pathname.slice(0, -endpoint.length) + name
  return url
}

const SPEECH_TASK = /speech-recognition|speech-to-text|transcri/i
const SPEECH_NAME = /whisper|transcri|speech-to-text|parakeet|canary|voxtral|asr|stt/i

const isLanguage = (code) => typeof code === 'string' && code.length <= LIMITS.language && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(code)

function readLanguages(item) {
  const list = [item?.languages, item?.language].find(Array.isArray) ?? []
  return [...new Set(list.filter(isLanguage))].slice(0, LIMITS.languages)
}

function readModels(body) {
  let answer
  try {
    answer = JSON.parse(body)
  } catch {
    return []
  }
  const list = [answer, answer?.data, answer?.models].find(Array.isArray) ?? []
  const found = new Map()
  for (const item of list) {
    if (typeof item?.task === 'string' && !SPEECH_TASK.test(item.task)) continue
    const id = typeof item === 'string' ? item : item?.id ?? item?.name
    if (typeof id !== 'string' || !id || id !== id.trim() || id.length > LIMITS.model || /[\x00-\x1f\x7f]/.test(id)) continue
    const languages = readLanguages(item)
    found.set(id, { id, live: item.streaming === true, ...(languages.length && { languages }) })
  }
  const models = [...found.values()]
  return [...models.filter(({ id }) => SPEECH_NAME.test(id)), ...models.filter(({ id }) => !SPEECH_NAME.test(id))].slice(0, LIMITS.models)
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
 * @param {Record<string, string | undefined>} [options.env]
 * @param {typeof fetch} [options.request]
 * @param {number} [options.patience]
 * @param {number} [options.listPatience]
 */
export function openDictation({ store, vault, env = {}, request = fetch, patience = PATIENCE, listPatience = LIST_PATIENCE }) {
  const preset = readPreset(env)
  const stored = store.readDoc(DOC)
  let saved = stored === undefined ? preset?.settings ?? null : stored
  let known = null
  const put = (next) => {
    store.writeDoc(DOC, next)
    saved = next
    known = null
  }
  const presetKey = ({ url }) => (preset && new URL(preset.settings.url).origin === new URL(url).origin ? preset.key : '')
  const show = () => (saved ? { url: saved.url, model: saved.model, language: saved.language, key: Boolean(saved.secret || presetKey(saved)) } : { url: '', model: '', language: '', key: false })

  function keyOf(settings) {
    const { secret } = settings
    if (!secret) return presetKey(settings)
    try {
      if (vault?.kind === secret.kind) return vault.open(secret.text)
    } catch {}
    throw new ChatError('setup', 'The saved key for speech recognition cannot be opened. Enter it again in the server settings.')
  }

  async function list({ url, key }) {
    const from = beside(url, '/models')
    const fresh = readKey(key)
    if (!from) return []
    const same = saved && new URL(saved.url).origin === from.origin
    const secret = fresh || (same ? keyOf(saved) : presetKey({ url: from }))
    let response
    let body
    try {
      response = await request(from.href, {
        redirect: 'error', signal: AbortSignal.timeout(listPatience),
        headers: { accept: 'application/json', ...(secret && { authorization: `Bearer ${secret}` }) },
      })
      body = await response.text()
    } catch {
      throw new ChatError('missing', 'The speech recognition service is not responding. Check that it is running and that this server can reach its address.')
    }
    if ([404, 405, 501].includes(response.status)) return []
    if (!response.ok) throw listRefusal(response.status)
    return readModels(body)
  }

  async function canListen() {
    if (!saved?.model) return false
    if (!known || known.until < Date.now()) known = { until: Date.now() + LIST_AGE, models: list({ url: saved.url }) }
    const { models } = known
    try {
      return (await models).some(({ id, live }) => live && id === saved?.model)
    } catch {
      if (known?.models === models) known = null
      return false
    }
  }

  return {
    ready: () => Boolean(saved),
    service: () => saved && { url: saved.url, key: () => keyOf(saved) },
    show,
    save({ url, key, model, language }) {
      const next = readSettings({ url, model, language })
      const fresh = readKey(key)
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
    models: async ({ url, key }) => ({ models: await list({ url, key }) }),
    async live({ id, seq, data, end }) {
      if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id) || !Number.isInteger(seq) || seq < 0) throw new ChatError('invalid', 'Invalid data.')
      const sound = Buffer.from(typeof data === 'string' ? data : '', 'base64')
      if (sound.length > LIMITS.live || sound.length % 2) throw new ChatError('invalid', 'Invalid data.')
      if (!await canListen() || !saved) return { live: false }
      const { url, model, language } = saved
      const to = beside(url, `${ENDPOINT}/live`)
      for (const [name, value] of Object.entries({ id, seq, model, language, end: end ? 1 : '' })) if (value !== '') to.searchParams.set(name, String(value))
      try {
        const key = keyOf(saved)
        const response = await request(to.href, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(LIVE_PATIENCE),
          headers: { accept: 'application/json', 'content-type': 'application/octet-stream', ...(key && { authorization: `Bearer ${key}` }) },
          body: sound,
        })
        const body = await response.text()
        return response.ok ? { live: true, text: readAnswer(body, response.headers.get('content-type')) } : { live: false }
      } catch {
        return { live: false }
      }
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
