import assert from 'node:assert/strict'
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { desktopIcon } from '../electron/notification.js'
import { faces, noticeFace } from '../core/appearance.js'
import notificationIcon from '../src/skin/bloub/notification.ts'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { bodyOf, createNotices } from '../core/notices.js'
import { createApi } from '../server/api.js'
import { createDevices } from '../server/devices.js'
import { createPush, encrypt } from '../server/push.js'
import { openMirror } from '../src/lib/mirror.ts'

const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(ready) {
  for (let left = 1000; !ready(); left--) {
    assert.ok(left > 0, `timed out waiting for: ${ready}`)
    await pause()
  }
}
const words = { reply: 'New reply', failed: 'Failed', question: 'Asks', permission: 'Waits', token: 'Token' }

function memoryStore() {
  const rows = new Map()
  const docs = new Map()
  return { id: 'base', docs, readChats: () => [...rows.values()], writeChat: (row) => void rows.set(row.id, row), readDoc: (name) => docs.get(name), writeDoc: (name, data) => void docs.set(name, structuredClone(data)), close() {} }
}
function serve(t, { appearance, reply = async function* () { yield 'Hello **there**' }, noticePause = 40, adapters } = {}) {
  const asks = createAsks()
  const store = memoryStore()
  const provider = { id: 'a', label: 'A', fields: [], reply: async (...args) => reply(...args) }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {}, agents: { meldbot: { appearance } } }) } })
  const hub = createHub({ chat, store, asks, noticePause, adapters })
  t.after(() => hub.close())
  const notices = []
  hub.subscribe((event) => event?.notice && notices.push(event.notice))
  const idle = (id = 'c') => until(() => hub.look(id) && !hub.titles().some((one) => one.id === id && one.working))
  const send = (text = 'Hi', agent = 'meldbot') => hub.send({ chat: 'c', agent, message: { id: `m${text}`, text } })
  return { hub, chat, asks, store, notices, send, idle }
}

test('only the appearance of a known agent travels with notifications', () => {
  assert.equal(noticeFace('missing'), undefined)
  assert.equal(noticeFace('constructor'), undefined)
  assert.equal(noticeFace('editor'), faces.editor)
  assert.equal(noticeFace('meldbot'), faces.meldbot)
})

test('desktop accepts a decoded 192px PNG and falls back on missing or broken images', () => {
  const icon = 'data:image/png;base64,' + readFileSync(new URL('../public/pwa-192x192.png', import.meta.url), 'base64')
  const image = { isEmpty: () => false }
  const decode = { createFromBuffer: () => image }
  assert.equal(desktopIcon(icon, decode), image)
  const fallback = desktopIcon()
  assert.match(fallback, /icon\.png$/)
  assert.equal(desktopIcon('/other/file.png', decode), fallback)
  assert.equal(desktopIcon('data:image/png;base64,abc', decode), fallback)
  assert.equal(desktopIcon(icon, { createFromBuffer: () => ({ isEmpty: () => true }) }), fallback)
  assert.equal(desktopIcon(icon, { createFromBuffer() { throw new Error('failed') } }), fallback)
})

test('icons fall back when drawing is unavailable, invalid or fails', async (t) => {
  assert.equal(await notificationIcon(), undefined)
  assert.equal(await notificationIcon(faces.meldbot), undefined)
  let attempts = 0
  globalThis.OffscreenCanvas = class {
    constructor() {
      attempts++
      throw new Error('unavailable')
    }
  }
  t.after(() => delete globalThis.OffscreenCanvas)
  assert.equal(await notificationIcon({ ...faces.meldbot, shape: 'missing' }), undefined)
  assert.equal(await notificationIcon({ ...faces.meldbot, color: 'invalid' }), undefined)
  assert.equal(attempts, 0)
  assert.equal(await notificationIcon(faces.meldbot), undefined)
  assert.equal(await notificationIcon(faces.meldbot), undefined)
  assert.equal(attempts, 2)
})

test('agent icons draw a silhouette and two eyes, share renders and retry after a timeout', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const frames = []
  let stalled = false
  globalThis.Path2D = class {
    constructor(d) { this.d = d }
  }
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      this.frame = { width, height, fills: [], strokes: [] }
      frames.push(this.frame)
    }
    getContext(kind) {
      const { fills, strokes } = this.frame
      assert.equal(kind, '2d')
      return {
        translate() {}, scale() {}, save() {}, restore() {}, transform() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        stroke() { strokes.push(this.strokeStyle) },
        fill(path) { fills.push([this.fillStyle, path.d]) },
      }
    }
    convertToBlob() {
      return stalled ? new Promise(() => {}) : new Blob(['png'], { type: 'image/png' })
    }
  }
  globalThis.FileReader = class {
    readAsDataURL(blob) {
      this.result = 'data:' + blob.type + ';base64,cG5n'
      this.onloadend()
    }
  }
  t.after(() => {
    delete globalThis.OffscreenCanvas
    delete globalThis.Path2D
    delete globalThis.FileReader
  })
  const png = 'data:image/png;base64,cG5n'
  assert.deepEqual(await Promise.all([notificationIcon(faces.meldbot), notificationIcon({ ...faces.meldbot })]), [png, png])
  assert.equal(await notificationIcon(faces.meldbot), png)
  assert.equal(frames.length, 1)
  const [{ width, height, fills, strokes }] = frames
  assert.deepEqual([width, height], [192, 192])
  assert.equal(new Set(strokes).size, 2)
  assert.equal(fills[0][0], faces.meldbot.color)
  assert.equal(fills.length, 4)
  for (const [, path] of fills) assert.match(path, /^M/)
  const custom = { ...faces.meldbot, color: '#123456' }
  stalled = true
  const pending = notificationIcon(custom)
  t.mock.timers.tick(150)
  assert.equal(await pending, undefined)
  stalled = false
  assert.equal(await notificationIcon(custom), png)
  assert.equal(frames.length, 3)
  assert.equal(frames[2].fills[0][0], custom.color)
})

test('the main chat sends the chosen face with its notifications', async (t) => {
  const { hub, notices } = serve(t, { appearance: { shape: 'cloud', color: '#58DFBD', rev: 1 } })
  const { id } = hub.snapshot().chats.find(({ main }) => main)
  hub.send({ chat: id, message: { id: 'm1', text: 'Hi' } })
  await until(() => notices.length > 0)
  assert.deepEqual(notices[0].face, { style: 'plush', shape: 'cloud', color: '#58DFBD', expression: 'curious' })
})

test('a reply nobody has seen is announced once, with its text without marks', async (t) => {
  const { notices, send, idle } = serve(t)
  send()
  await idle()
  assert.deepEqual(notices, [])
  await until(() => notices.length > 0)
  await pause(80)
  assert.deepEqual(notices, [{ kind: 'reply', title: 'Hi', chat: 'c', face: { icon: 'chat', color: 'blue' }, text: 'Hello there' }])
})

test('a chat read in the meantime, a deleted one and a stopped reply stay quiet', async (t) => {
  const { hub, notices, send, idle } = serve(t)
  send('one')
  await idle()
  hub.read({ chat: 'c' })
  await pause(100)
  send('two')
  await idle()
  hub.remove({ chat: 'c' })
  await pause(100)
  assert.deepEqual(notices, [])

  const slow = serve(t, { reply: async function* (_request, _config, signal) { await new Promise((resolve) => signal.addEventListener('abort', resolve)) } })
  slow.send()
  await until(() => slow.hub.titles().some(({ working }) => working))
  slow.hub.stop({ chat: 'c' })
  await pause(100)
  assert.deepEqual(slow.notices, [])
})

test('a failed reply says so', async (t) => {
  const { notices, send } = serve(t, { reply: async function* () { throw new Error('broken') } })
  t.mock.method(console, 'error', () => {})
  send()
  await until(() => notices.length > 0)
  assert.equal(notices[0].kind, 'failed')
  assert.equal(bodyOf(notices[0], words), 'Failed')
})

test('a choice left open is announced as a question', async () => {
  const choice = { question: 'Which one?', kind: 'one', options: [{ label: 'A' }, { label: 'B' }] }
  const told = []
  createNotices({ find: () => ({ main: true, unread: true, messages: [{ role: 'assistant', text: '', choice }] }), asks: createAsks(), tell: (notice) => told.push(notice), pause: 1 }).reply('q')
  await until(() => told.length > 0)
  assert.deepEqual(told, [{ kind: 'question', title: 'Meld Bot', chat: 'q', text: 'Which one?' }])
  assert.equal(bodyOf(told[0], words), 'Which one?')
})

const chatOf = (...messages) => ({ title: 'Trip', unread: true, messages: messages.map((message, at) => ({ id: `r${at}`, role: 'assistant', text: 'Done', ...message })) })
async function announce(chat, quiet) {
  const told = []
  createNotices({ find: () => chat, asks: createAsks(), tell: (notice) => told.push(notice), pause: 1 }).reply('c', quiet)
  await until(() => told.length > 0)
  return told[0]
}

test('a mark in the reply decides about the notification and never shows', async (t) => {
  for (const [mark, quiet] of [['no', true], ['yes', undefined], ['perhaps', undefined]]) {
    const { hub, notices, send } = serve(t, { reply: async function* () { yield `Started.\n<chat-next></chat-next><chat-notify>${mark}</chat-notify>` } })
    send()
    await until(() => notices.length > 0)
    assert.equal(notices[0].quiet, quiet, mark)
    assert.equal(notices[0].text, 'Started.')
    assert.doesNotMatch(JSON.stringify(hub.look('c')), /chat-notify/)
    assert.equal(hub.look('c').unread, true)
  }
})

test('a mark before more text does not count', async (t) => {
  const { notices, send } = serve(t, { reply: async function* () {
    yield 'Looking.\n<chat-notify>no</chat-notify>'
    yield { action: { id: 'a', name: 'x', state: 'done' } }
    yield 'Your flight was cancelled.'
  } })
  send()
  await until(() => notices.length > 0)
  assert.equal(notices[0].quiet, undefined)
})

test('news that needs the user is never quiet, and a step is quiet unless the agent says otherwise', async (t) => {
  for (const [weight, mark, quiet] of [['urgent', 'no', undefined], ['step', '', true], ['step', 'yes', undefined], [undefined, 'no', true], [undefined, '', undefined]]) {
    const { hub, notices } = serve(t, { reply: async function* () { yield `News.${mark && `\n<chat-notify>${mark}</chat-notify>`}` } })
    hub.create({ chat: 'w', title: 'W' })
    void hub.wake({ chat: 'w', by: 'background', text: 'Task', note: 'Task', ...(weight && { weight }) })
    await until(() => notices.length > 0)
    assert.equal(notices[0].quiet, quiet, `${weight} ${mark}`)
    assert.equal('weight' in hub.look('w').messages[0], false)
  }
})

test('a reply that only started work is quiet without a mark', async (t) => {
  const jobs = []
  const { notices, send } = serve(t, { adapters: { going: () => [...jobs], tasks: [], references: [] }, reply: async function* () {
    jobs.push(`job ${jobs.length}`)
    yield 'I passed it on.'
  } })
  send()
  await until(() => notices.length > 0)
  assert.equal(notices[0].quiet, true)
})

test('questions and errors are loud whatever the agent thinks', async () => {
  const choice = { question: 'Which?', kind: 'one', options: [{ label: 'A' }, { label: 'B' }] }
  for (const message of [{ choice }, { error: 'Broken' }, { text: 'Shall I book it? 🙂' }]) assert.equal((await announce(chatOf(message), true)).quiet, undefined)
  assert.equal((await announce(chatOf({}), true)).quiet, true)
})

test('a quiet reply does not hide an important one still waiting to be announced', async () => {
  const chat = chatOf({ text: 'Booked for Friday' })
  const told = []
  const notices = createNotices({ find: () => chat, asks: createAsks(), tell: (notice) => told.push(notice), pause: 20 })
  notices.reply('c')
  chat.messages.push({ id: 'later', role: 'assistant', text: 'Tidying up' })
  notices.reply('c', true)
  await until(() => told.length > 0)
  await pause(40)
  assert.deepEqual(told, [{ kind: 'reply', title: 'Trip', chat: 'c', text: 'Booked for Friday' }])
})

test('replies close together ring once, but not after the user has read the chat or when it matters', async () => {
  const chat = chatOf({})
  const told = []
  let time = 0
  const notices = createNotices({ find: () => chat, asks: createAsks(), tell: (notice) => told.push(notice), pause: 1, now: () => time })
  const next = async (at, quiet) => {
    time = at
    const { length } = told
    notices.reply('c', quiet)
    await until(() => told.length > length)
    return Boolean(told.at(-1).again)
  }
  assert.equal(await next(0, true), false)
  assert.equal(await next(1000), false)
  assert.equal(await next(5000), true)
  assert.equal(await next(20_999), true)
  assert.equal(await next(21_000), false)
  notices.read('c')
  assert.equal(await next(22_000), false)
  chat.messages.push({ id: 'e', role: 'assistant', text: '', error: 'Broken' })
  assert.equal(await next(23_000), false)
})

test('a picture without words is announced too', async (t) => {
  const { hub, notices } = serve(t)
  hub.create({ chat: 'q', title: 'Q', icon: 'gift', color: 'pink' })
  hub.show({ chat: 'q', picture: { name: 'a.png', kind: 'image', data: 'data:image/png;base64,AAAA' } })
  await until(() => notices.length > 0)
  assert.deepEqual(notices, [{ kind: 'reply', title: 'Q', chat: 'q', face: { icon: 'gift', color: 'pink' } }])
  assert.equal(bodyOf(notices[0], words), 'New reply')
})

test('a request is announced only while it waits and nobody looks at it', async (t) => {
  const { hub, asks, notices } = serve(t)
  const { signal } = new AbortController()
  void asks.ask({ title: 'Answered', detail: '' }, signal)
  hub.approve({ id: asks.list[0].id, answer: 'once' })
  void asks.ask({ title: 'Seen', detail: '' }, signal)
  hub.seen({ asks: [asks.list[0].id, 'unknown'] })
  await pause(100)
  assert.deepEqual(notices, [])
  void asks.ask({ title: 'Token', detail: '', chat: 'c', enter: async () => {} }, signal)
  await until(() => notices.length > 0)
  await pause(80)
  assert.deepEqual(notices, [{ kind: 'token', title: 'Meld Bot', chat: 'c' }])
  assert.throws(() => hub.seen({}), { code: 'invalid' })
})

test('a notice reaches a device only after the reply it is about', async (t) => {
  const { hub, chat, send } = serve(t)
  const api = createApi({ hub, chat })
  t.mock.method(globalThis, 'fetch', (url, init) => api(new Request(new URL(url, 'http://localhost'), init)))
  const mirror = await openMirror({ load: async () => ({}), save() {} })
  t.after(() => mirror.close())
  const heard = []
  const leave = mirror.onNotice((notice) => heard.push([notice.kind, mirror.read().chats.some(({ id }) => id === 'c')]))
  mirror.start()
  await until(() => mirror.read().online)
  send()
  await until(() => heard.length > 0)
  assert.deepEqual(heard, [['reply', true]])
  leave()
})

test('Web Push encryption matches the example in RFC 8291', () => {
  const body = encrypt('When I grow up, I want to be a watermelon', {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }, { salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'), secret: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url') })
  assert.equal(body.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})

function browser(endpoint = 'https://push.example/one') {
  const own = createECDH('prime256v1')
  own.generateKeys()
  const auth = Buffer.alloc(16, 7)
  const derive = (key, salt, info, size) => Buffer.from(hkdfSync('sha256', key, salt, info, size))
  return {
    target: { kind: 'web', endpoint, p256dh: own.getPublicKey('base64url'), auth: auth.toString('base64url'), words },
    open(body) {
      const salt = body.subarray(0, 16)
      const from = body.subarray(21, 86)
      const shared = derive(own.computeSecret(from), auth, Buffer.concat([Buffer.from('WebPush: info\0'), own.getPublicKey(), from]), 32)
      const opener = createDecipheriv('aes-128-gcm', derive(shared, salt, 'Content-Encoding: aes128gcm\0', 16), derive(shared, salt, 'Content-Encoding: nonce\0', 12))
      opener.setAuthTag(body.subarray(-16))
      const text = Buffer.concat([opener.update(body.subarray(86, -16)), opener.final()])
      return JSON.parse(text.subarray(0, -1).toString())
    },
  }
}
function sender({ store = memoryStore(), status = 201, isKnown = () => true, allow = async () => '192.0.2.1', answer = { data: { status: 'ok' } } } = {}) {
  const sent = []
  const request = (options, onAnswer) => Object.assign(new EventEmitter(), {
    end(body) {
      sent.push({ ...options, body })
      onAnswer({ statusCode: status, resume() {} })
    },
  })
  const fetch = async (url, { body }) => {
    sent.push({ url, body: JSON.parse(body) })
    return Response.json(answer)
  }
  return { store, sent, push: createPush({ store, isKnown, allow, request, fetch, now: () => 1_000_000 }), count: () => store.docs.get('push').targets.length }
}
const notice = { kind: 'reply', title: 'Trip', chat: 'c', face: faces.meldbot, text: 'Secret words' }

test('a browser gets the text encrypted, with a pass signed by the key of the server', async () => {
  const { store, sent, push } = sender()
  const { target, open } = browser()
  push.save(target, 'd')
  push.save(target, 'd')
  await push.send(notice)
  assert.equal(sent.length, 1)
  const [{ host, servername, path, headers, body }] = sent
  assert.deepEqual([host, servername, path, headers['content-encoding']], ['192.0.2.1', 'push.example', '/one', 'aes128gcm'])
  assert.deepEqual(open(body), { title: 'Trip', body: 'Secret words', chat: 'c', face: faces.meldbot })
  const [, claims, signature, key] = /^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(headers.authorization)
  assert.equal(key, push.key)
  assert.deepEqual(JSON.parse(Buffer.from(claims.split('.')[1], 'base64url')), { aud: 'https://push.example', exp: 1000 + 12 * 3600, sub: 'https://github.com/kawre/meld.bot' })
  const point = Buffer.from(key, 'base64url')
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } })
  assert.ok(verify('sha256', Buffer.from(claims), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')))
  assert.equal(sender({ store }).push.key, push.key)
})

test('a phone app gets no text of the reply, because others carry it', async () => {
  const { sent, push, count } = sender({ answer: { data: { status: 'error', details: { error: 'DeviceNotRegistered' } } } })
  push.save({ kind: 'expo', token: 'ExponentPushToken[abc-1]', place: 's1', words })
  await push.send(notice)
  assert.equal(sent[0].url, 'https://exp.host/--/api/v2/push/send')
  assert.deepEqual([sent[0].body.title, sent[0].body.body, sent[0].body.data], ['Trip', 'New reply', { place: 's1', chat: 'c' }])
  assert.doesNotMatch(JSON.stringify(sent), /Secret/)
  assert.equal(count(), 0)
})

test('quiet replies reach only the devices that want everything', async () => {
  const { sent, push } = sender()
  push.save(browser('https://push.example/important').target)
  push.save({ ...browser('https://push.example/all').target, all: true })
  await push.send({ ...notice, quiet: true })
  assert.deepEqual(sent.map(({ path }) => path), ['/all'])
  await push.send(notice)
  assert.equal(sent.length, 3)
  push.save(browser('https://push.example/all').target)
  await push.send({ ...notice, quiet: true })
  assert.equal(sent.length, 3)
})

test('a repeated notice replaces the last one without a sound', async () => {
  const { sent, push } = sender()
  const { target, open } = browser()
  push.save(target)
  push.save({ kind: 'expo', token: 'ExponentPushToken[abc-1]', place: 's1', words })
  await push.send(notice)
  await push.send({ ...notice, again: true })
  const web = sent.filter(({ headers }) => headers)
  const phone = sent.filter(({ url }) => url).map(({ body }) => body)
  assert.deepEqual(web.map(({ body }) => open(body).again), [undefined, true])
  assert.match(web[0].headers.topic, /^[\w-]{32}$/)
  assert.equal(web[0].headers.topic, web[1].headers.topic)
  assert.deepEqual(phone.map(({ sound, interruptionLevel, collapseId, tag }) => [sound, interruptionLevel, collapseId, tag]), [['default', undefined, 'c', 'c'], [undefined, 'passive', 'c', 'c']])
})

test('expired, revoked and removed devices get nothing more; one that fails does not hold up the others', async (t) => {
  const expired = sender({ status: 410 })
  expired.push.save(browser().target)
  await expired.push.send(notice)
  assert.equal(expired.count(), 0)

  const revoked = sender({ isKnown: (id) => id !== 'gone' })
  revoked.push.save(browser('https://push.example/gone').target, 'gone')
  revoked.push.save(browser('https://push.example/kept').target, 'kept')
  await revoked.push.send(notice)
  assert.deepEqual(revoked.sent.map(({ path }) => path), ['/kept'])
  assert.equal(revoked.count(), 1)
  revoked.push.remove({ id: 'https://push.example/kept' })
  assert.equal(revoked.count(), 0)

  const errors = t.mock.method(console, 'error', () => {})
  const mixed = sender({ allow: async (host) => {
    if (host === 'inside.example') throw new Error('address not allowed')
    return '192.0.2.1'
  } })
  mixed.push.save(browser('https://inside.example/x').target)
  mixed.push.save(browser().target)
  await mixed.push.send(notice)
  assert.deepEqual(mixed.sent.map(({ servername }) => servername), ['push.example'])
  assert.equal(mixed.count(), 2)
  assert.doesNotMatch(String(errors.mock.calls[0].arguments[0]), /inside\.example|Secret/)
})

test('only real push addresses are accepted', () => {
  const { push } = sender()
  const { target } = browser()
  for (const change of [{ endpoint: 'http://push.example/a' }, { endpoint: 'https://push.example:8443/a' }, { endpoint: 'https://a:b@push.example/' }, { endpoint: 5 }, { auth: 'AA' }, { p256dh: '' }, { kind: 'other' }, { words: {} }, { words: { ...words, reply: 'x'.repeat(101) } }, { kind: 'expo', token: 'x' }, { kind: 'expo', token: 'ExponentPushToken[a]', place: '' }]) {
    assert.throws(() => push.save({ ...target, ...change }), { code: 'invalid' }, JSON.stringify(change))
  }
})

test('the API saves a target together with the device that asked', async (t) => {
  const { hub, chat, store } = serve(t)
  const devices = createDevices(store)
  const { push } = sender({ store })
  const api = createApi({ hub, chat, devices, push })
  const { id } = devices.enroll('Phone')
  assert.ok(devices.has(id) && !devices.has('other'))
  const post = (name, body) => api(new Request(`http://localhost/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { device: id })
  assert.equal((await (await api(new Request('http://localhost/api/status'))).json()).push, push.key)
  assert.equal((await post('push-save', browser().target)).status, 200)
  assert.equal(store.docs.get('push').targets[0].device, id)
  assert.equal((await post('seen', { asks: [] })).status, 200)
  assert.equal((await post('push-remove', { id: 'https://push.example/one' })).status, 200)
  assert.equal(store.docs.get('push').targets.length, 0)
})

test('the worker uses the PNG and retries with the app icon if it is rejected', async () => {
  const icons = []
  const self = {
    addEventListener(name, listener) { this[name] = listener },
    notificationIcon: async face => face && 'data:image/png;base64,abc',
    registration: { async showNotification(title, { icon }) {
      icons.push(icon)
      if (icons.length === 1) throw new Error('unsupported')
    } },
  }
  vm.runInNewContext(readFileSync(new URL('../public/push.js', import.meta.url), 'utf8'), { self })
  const push = face => new Promise(resolve => self.push({ data: { json: () => ({ face }) }, waitUntil: resolve }))
  await push(faces.meldbot)
  await push()
  await push(faces.meldbot)
  assert.deepEqual(icons, ['data:image/png;base64,abc', '/pwa-192x192.png', '/pwa-192x192.png', 'data:image/png;base64,abc'])
})

test('the service worker shows a notification, and a click opens the chat in the window that is already there', async () => {
  const listeners = {}
  const done = []
  let pages = []
  const self = {
    addEventListener: (name, listener) => (listeners[name] = listener),
    registration: { showNotification: async (title, options) => void done.push(['show', title, options.body, options.tag]) },
    clients: { matchAll: async () => pages, openWindow: async (url) => void done.push(['open', url]) },
  }
  vm.runInNewContext(readFileSync(new URL('../public/push.js', import.meta.url), 'utf8'), { self, URL, encodeURIComponent })
  const fire = (name, event) => new Promise((resolve) => listeners[name]({ ...event, waitUntil: resolve })).then((work) => work)
  await fire('push', { data: { json: () => ({ title: 'Trip', body: 'Hi', chat: 'c 1' }) } })
  const notification = { data: { chat: 'c 1' }, close: () => done.push(['close']) }
  await fire('notificationclick', { notification })
  pages = [{ url: 'https://chat.example/?x', postMessage: ({ openChat }) => done.push(['message', openChat]), focus: async () => void done.push(['focus']) }]
  await fire('notificationclick', { notification })
  assert.deepEqual(done, [['show', 'Trip', 'Hi', 'c 1'], ['close'], ['open', '/?chat=c%201'], ['close'], ['message', 'c 1'], ['focus']])
})

test('a late expiry cannot remove a replacement registration', async () => {
  for (const target of [browser().target, { kind: 'expo', token: 'ExponentPushToken[abc-1]', place: 's1', words }]) {
    const { push, count } = sender({ status: 410, answer: { data: { details: { error: 'DeviceNotRegistered' } } } })
    push.save(target, 'old')
    const sending = push.send(notice)
    push.save(target, 'new')
    await sending
    assert.equal(count(), 1)
  }
})
