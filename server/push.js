import { createCipheriv, createECDH, createHash, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto'
import { request as httpsRequest } from 'node:https'
import { bodyOf } from '../core/notices.js'
import { ChatError } from '../core/ports.js'

const EXPO = 'https://exp.host/--/api/v2/push/send'
const ABOUT = 'https://github.com/kawre/meld.bot'
const KINDS = ['reply', 'failed', 'question', 'permission', 'token']
const PATIENCE = 15_000
const DAY = 24 * 60 * 60
const MAX_TARGETS = 50

const invalid = () => new ChatError('invalid', 'Invalid data.')
const encode = (data) => Buffer.from(data).toString('base64url')
const topicOf = (chat) => createHash('sha256').update(chat).digest('base64url').slice(0, 32)
const decode = (text) => Buffer.from(typeof text === 'string' ? text : '', 'base64url')

export function encrypt(text, { p256dh, auth }, { salt = randomBytes(16), secret } = {}) {
  const own = createECDH('prime256v1')
  if (secret) own.setPrivateKey(secret)
  else own.generateKeys()
  const from = own.getPublicKey()
  const to = decode(p256dh)
  const derive = (key, salt, info, size) => Buffer.from(hkdfSync('sha256', key, salt, info, size))
  const shared = derive(own.computeSecret(to), decode(auth), Buffer.concat([Buffer.from('WebPush: info\0'), to, from]), 32)
  const cipher = createCipheriv('aes-128-gcm', derive(shared, salt, 'Content-Encoding: aes128gcm\0', 16), derive(shared, salt, 'Content-Encoding: nonce\0', 12))
  const size = Buffer.alloc(4)
  size.writeUInt32BE(4096)
  return Buffer.concat([salt, size, Buffer.from([from.length]), from, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()])
}

function newKeys() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = privateKey.export({ format: 'jwk' })
  return { jwk, key: encode(Buffer.concat([Buffer.from([4]), decode(jwk.x), decode(jwk.y)])) }
}

function readTarget({ kind, endpoint, p256dh, auth, token, place, words, all }) {
  const said = Object.fromEntries(KINDS.map((name) => [name, words?.[name]]))
  if (Object.values(said).some((word) => typeof word !== 'string' || !word || word.length > 100)) throw invalid()
  const wide = all === true && { all }
  if (kind === 'expo') {
    if (typeof token !== 'string' || !/^Expo(nent)?PushToken\[[\w-]{1,100}\]$/.test(token)) throw invalid()
    if (typeof place !== 'string' || !/^[\w-]{1,64}$/.test(place)) throw invalid()
    return { id: token, kind, place, words: said, ...wide }
  }
  const url = typeof endpoint === 'string' && endpoint.length <= 2000 ? URL.parse(endpoint) : null
  if (kind !== 'web' || url?.protocol !== 'https:' || url.port || url.username || url.password) throw invalid()
  if (decode(p256dh).length !== 65 || decode(auth).length !== 16) throw invalid()
  return { id: url.href, kind, p256dh, auth, words: said, ...wide }
}

export function createPush({ store, isKnown, allow, request = httpsRequest, fetch = globalThis.fetch, now = Date.now }) {
  let saved = store.readDoc('push')
  if (!saved) keep({ ...newKeys(), targets: [] })
  const { key, jwk } = saved
  const signer = createPrivateKey({ key: jwk, format: 'jwk' })

  function keep(next) {
    store.writeDoc('push', next)
    saved = next
  }
  const drop = (id) => saved.targets.some((one) => one.id === id) && keep({ ...saved, targets: saved.targets.filter((one) => one.id !== id) })

  function expire(target) {
    if (saved.targets.includes(target)) drop(target.id)
  }

  function passFor(origin) {
    const claims = [{ typ: 'JWT', alg: 'ES256' }, { aud: origin, exp: Math.floor(now() / 1000) + DAY / 2, sub: ABOUT }].map((part) => encode(JSON.stringify(part))).join('.')
    return `vapid t=${claims}.${encode(sign('sha256', Buffer.from(claims), { key: signer, dsaEncoding: 'ieee-p1363' }))}, k=${key}`
  }

  async function sendWeb(target, notice) {
    const { id, words, p256dh, auth } = target
    const url = new URL(id)
    const body = encrypt(JSON.stringify({ title: notice.title, body: bodyOf(notice, words), chat: notice.chat, face: notice.face, ...(notice.again && { again: true }) }), { p256dh, auth })
    const signal = AbortSignal.timeout(PATIENCE)
    const host = await allow(url.hostname, 443)
    const status = await new Promise((resolve, reject) => {
      request({
        host, servername: url.hostname, port: 443, path: url.pathname + url.search, method: 'POST', agent: false, signal,
        headers: { host: url.host, authorization: passFor(url.origin), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', 'content-length': body.length, ttl: DAY, urgency: 'high', ...(notice.chat && { topic: topicOf(notice.chat) }) },
      }, (answer) => {
        answer.resume()
        resolve(answer.statusCode)
      }).on('error', reject).end(body)
    })
    if (status === 404 || status === 410) expire(target)
    else if (status >= 300) throw new Error(`status ${status}`)
  }

  async function sendExpo(target, { kind, title, chat, again }) {
    const { id, words, place } = target
    const response = await fetch(EXPO, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: id, title, body: words[kind], ...(again ? { interruptionLevel: 'passive' } : { sound: 'default' }), ...(chat && { collapseId: chat, tag: chat }), priority: 'high', channelId: 'default', ttl: DAY, data: { place, ...(chat && { chat }) } }),
      signal: AbortSignal.timeout(PATIENCE),
    })
    if (!response.ok) throw new Error(`status ${response.status}`)
    const { data } = await response.json()
    if (data?.details?.error === 'DeviceNotRegistered') expire(target)
    else if (data?.status === 'error') throw new Error(data.details?.error ?? 'refused')
  }

  return {
    key,
    save(body, device) {
      const target = { ...readTarget(body), ...(device && { device }) }
      keep({ ...saved, targets: [target, ...saved.targets.filter(({ id }) => id !== target.id)].slice(0, MAX_TARGETS) })
    },
    remove: ({ id }) => void drop(id),
    async send(notice) {
      const gone = saved.targets.filter(({ device }) => device && !isKnown(device))
      if (gone.length > 0) keep({ ...saved, targets: saved.targets.filter((one) => !gone.includes(one)) })
      await Promise.all(saved.targets.filter(({ all }) => all || !notice.quiet).map((target) => (target.kind === 'expo' ? sendExpo : sendWeb)(target, notice)
        .catch((error) => console.error(`A notification was not delivered (${target.kind}): ${error.message}`))))
    },
  }
}
