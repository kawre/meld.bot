// The shared server: the database, several devices at once, broken connections and two programs on one database.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createApi, guard } from '../server/api.js'
import { createHost } from '../server/host.js'
import { openStore, StoreBusy } from '../server/store.js'
import { command } from '../src/lib/api.ts'
import { openMirror } from '../src/lib/mirror.ts'

const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(ready, what = String(ready)) {
  for (let left = 1000; !ready(); left--) {
    assert.ok(left > 0, `timed out waiting for: ${what}`)
    await pause()
  }
}

/** The database folder. Cleans up only after closing everything passed in `use`. */
function temp(t) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-baza-'))
  const open = []
  t.after(async () => {
    for (const one of open.reverse()) one.close()
    await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  return { folder, use: (one) => (open.push(one), one) }
}

/** A provider whose reply the test dictates. */
function dictated() {
  const talks = []
  return {
    talks,
    provider: {
      id: 'a', label: 'A', fields: [],
      async reply(request, _config, signal) {
        const queue = []
        let wake = () => {}
        const push = (part) => {
          queue.push(part)
          wake()
        }
        talks.push({ request, say: push, end: () => push(null), signal })
        signal.addEventListener('abort', () => push(null))
        return (async function* () {
          for (;;) {
            while (queue.length === 0) await new Promise((resolve) => (wake = resolve))
            const part = queue.shift()
            if (part === null) return
            yield part
          }
        })()
      },
    },
  }
}

function serve({ folder, use }, { provider } = dictated()) {
  let ids = 0
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) } })
  const hub = use(createHub({ chat, store: openStore(folder), asks: createAsks(), newId: () => `s${++ids}` }))
  return { hub, api: createApi({ hub, chat }) }
}

/** A device with its own storage; `net.api` is the server, and null means no network. */
async function device(use, cache = {}) {
  const memory = { cache }
  const mirror = use(await openMirror({ load: async () => memory.cache, save: (next) => void (memory.cache = next) }))
  mirror.start()
  return { mirror, memory, see: () => mirror.read(), texts: () => mirror.read().chats.flatMap(({ messages }) => messages.map(({ text, error }) => error ?? text)) }
}
function network(t, api) {
  const net = { api }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!net.api) throw new TypeError('no network')
    return net.api(new Request(new URL(url, 'http://localhost'), init))
  })
  return net
}
const say = (mirror, text, { chat = 'c', id = text.replaceAll(' ', '-') } = {}) => mirror.send({ chat, think: false, message: { id, role: 'user', text, at: 1 } })

test('two devices see the same, and either can add to the reply or stop it', async (t) => {
  const space = temp(t)
  const model = dictated()
  const { hub, api } = serve(space, model)
  network(t, api)
  const phone = await device(space.use)
  const pc = await device(space.use)
  await until(() => phone.see().online && pc.see().online)

  say(phone.mirror, 'Question')
  await until(() => model.talks.length === 1 && pc.see().turns.c?.accepted)
  model.talks[0].say('One ')
  await until(() => pc.see().turns.c.writing)
  assert.deepEqual(pc.see().turns.c.tail, [], 'a message being written is not shown in pieces')
  model.talks[0].say('two')
  model.talks[0].say({ step: true })
  await until(() => pc.see().turns.c.tail[0]?.text === 'One two')
  assert.equal(pc.see().turns.c.writing, undefined)
  say(pc.mirror, 'Follow-up')
  await until(() => phone.see().turns.c.tail.at(-1).text === 'Follow-up')
  assert.deepEqual(phone.see().turns.c.tail, pc.see().turns.c.tail)

  await pc.mirror.stop('c')
  await until(() => !phone.see().turns.c)
  assert.deepEqual(phone.see().chats, pc.see().chats)
  // Fields without a value do not cross the network.
  assert.deepEqual(phone.see().chats, JSON.parse(JSON.stringify(hub.snapshot().chats)))
  assert.ok(model.talks.at(-1).signal.aborted)
})

test('the unread part starts at the first message nobody has read, until someone reads it or writes', async (t) => {
  const space = temp(t)
  const model = dictated()
  const { hub, api } = serve(space, model)
  network(t, api)
  const phone = await device(space.use)
  await until(() => phone.see().online)
  const chat = () => hub.look('c')
  const reply = async (text) => {
    const count = model.talks.length
    await until(() => model.talks.length === count && !model.talks[count - 1].ended && hub.working)
    const talk = model.talks[count - 1]
    talk.ended = true
    talk.say(text)
    talk.end()
    await until(() => !hub.working)
  }
  const textAt = (id) => chat().messages.find((message) => message.id === id)?.text

  hub.send({ chat: 'c', message: { id: 'q', text: 'Question' } })
  await until(() => model.talks.length === 1)
  assert.equal(chat().unread, undefined)
  await reply('First')
  assert.deepEqual([chat().unread, textAt(chat().unreadFrom)], [true, 'First'])

  const woken = hub.wake({ chat: 'c', by: 'background', text: 'Task finished: x' })
  await until(() => model.talks.length === 2)
  await reply('Second')
  await woken
  assert.equal(textAt(chat().unreadFrom), 'First', 'a later reply does not move the start')
  await until(() => phone.see().chats[0]?.unreadFrom === chat().unreadFrom)

  hub.read({ chat: 'c' })
  assert.deepEqual([chat().unread, chat().unreadFrom], [undefined, undefined])
  const again = hub.wake({ chat: 'c', by: 'background', text: 'Task finished: y' })
  await until(() => model.talks.length === 3)
  await reply('Third')
  await again
  assert.equal(textAt(chat().unreadFrom), 'Task finished: y', 'the news that woke the agent is new too')

  hub.send({ chat: 'c', message: { id: 'q2', text: 'Next' } })
  assert.deepEqual([chat().unread, chat().unreadFrom], [undefined, undefined])
  await until(() => model.talks.length === 4)
  await reply('Fourth')
  assert.equal(textAt(chat().unreadFrom), 'Fourth')

  hub.read({ chat: 'c' })
  hub.show({ chat: 'c', picture: { name: 'a.png', kind: 'image', data: 'x' }, caption: 'Look' })
  assert.equal(textAt(chat().unreadFrom), 'Look')
})

test('a layout changed on two devices at once keeps both changes', async (t) => {
  const space = temp(t)
  network(t, serve(space).api)
  const a = await device(space.use)
  const b = await device(space.use)
  await until(() => a.see().online && b.see().online)
  const add = (what) => (layout) => ({ list: [...(layout?.list ?? []), what] })
  await Promise.all([a.mirror.arrange(add('a1')), b.mirror.arrange(add('b1')), a.mirror.arrange(add('a2')), b.mirror.arrange(add('b2'))])
  await until(() => a.see().layout.list.length === 4 && b.see().layout.list.length === 4)
  assert.deepEqual(a.see().layout, b.see().layout)
  assert.deepEqual([...a.see().layout.list].sort(), ['a1', 'a2', 'b1', 'b2'])
})

test('offline the history is visible, and an unsent message waits for "Retry" and is not duplicated', async (t) => {
  const space = temp(t)
  const model = dictated()
  const { api } = serve(space, model)
  const net = network(t, api)
  const first = await device(space.use)
  await until(() => first.see().online)
  say(first.mirror, 'Question')
  await until(() => model.talks.length === 1)
  model.talks[0].say('Reply')
  model.talks[0].end()
  await until(() => first.texts().includes('Reply') && !first.see().turns.c)

  net.api = null
  say(first.mirror, 'Offline')
  assert.deepEqual(first.see().turns.c, { accepted: false, tail: [] }, 'the agent reacts right after sending')
  await until(() => first.texts().some((text) => /connect/.test(text)))
  assert.equal(first.see().chats[0].messages.at(-2).delivery, 'failed')
  first.mirror.close()

  // The app restarted, still offline.
  const second = await device(space.use, structuredClone(first.memory.cache))
  assert.deepEqual(second.texts().slice(0, 3), ['Question', 'Reply', 'Offline'])
  // The message arrived, but the confirmation never came back.
  net.api = async (request) => {
    const response = await api(request)
    if (request.url.endsWith('/send')) throw new TypeError('dropped')
    return response
  }
  await until(() => second.see().online, 'connection')
  assert.ok(second.mirror.resend('c'))
  await until(() => model.talks.length === 2 && second.see().turns.c?.accepted)
  net.api = api
  second.mirror.resend('c')
  say(second.mirror, 'Offline')
  await pause(50)
  assert.equal(second.texts().filter((text) => text === 'Offline').length, 1)
  assert.equal(model.talks.length, 2)
})

test('after a break a device gets only what it lacks, deletions included', async (t) => {
  const space = temp(t)
  const { hub, api } = serve(space)
  const net = network(t, api)
  hub.adopt({ chats: ['a', 'b', 'c'].map((id) => ({ id, title: id, updatedAt: 1, messages: [{ id: `w${id}`, role: 'assistant', text: id }] })) })
  const one = await device(space.use)
  await until(() => one.see().chats.length === 3)
  one.mirror.close()
  hub.remove({ chat: 'a' })
  hub.rename({ chat: 'b', title: 'New' })

  let first
  net.api = async (request) => {
    const response = await api(request)
    if (!request.url.includes('/events')) return response
    const [mine, theirs] = response.body.tee()
    first ??= mine.getReader().read().then(({ value }) => JSON.parse(new TextDecoder().decode(value).slice(5)))
    return new Response(theirs, response)
  }
  const back = await device(space.use, structuredClone(one.memory.cache))
  await until(() => back.see().online)
  const { full, chats, removed } = await first
  assert.deepEqual([full, chats.map(({ id }) => id), removed], [false, ['b'], ['a']])
  assert.deepEqual(back.see().chats.map(({ title }) => title), ['New', 'c'])

  hub.restore({ chat: 'a' })
  await until(() => back.see().chats.length === 3)
})

test('old chats from a device reach the server once, and a new database recovers them from the copy', async (t) => {
  const space = temp(t)
  const before = serve(space)
  const net = network(t, before.api)
  const old = { chats: [{ id: 'old', title: 'Old', updatedAt: 5, messages: [{ id: 'm', role: 'user', text: 'Hey' }] }], layout: { main: ['meldbot'] } }
  const pc = await device(space.use, old)
  await until(() => pc.see().online && pc.see().chats.length === 1)
  assert.match(pc.see().chats[0].messages.at(-1).error, /[Tt]ry again/, 'an interrupted question can be retried')
  assert.deepEqual(before.hub.snapshot().layout, { rev: 1, data: old.layout })
  // Another device with its own layout overwrites nothing.
  const phone = await device(space.use, { ...old, layout: { main: ['meldbot'] } })
  await until(() => phone.see().online)
  assert.deepEqual(phone.see().layout, old.layout)
  assert.equal(phone.see().chats.length, 1)
  before.hub.remove({ chat: 'old' })
  await until(() => pc.see().chats.length === 0)
  before.hub.restore({ chat: 'old' })
  await until(() => pc.see().chats.length === 1 && phone.see().chats.length === 1)

  // The database is gone, and an empty one already runs at the same address.
  const fresh = serve(temp(t))
  net.api = fresh.api
  before.hub.close()
  await until(() => fresh.hub.snapshot().chats.length === 1 && pc.see().online && phone.see().online)
  assert.equal(pc.see().chats[0].title, 'Old')
})

test('after a crash during a reply the chat says what happened and can be retried once', async (t) => {
  const space = temp(t)
  const store = openStore(space.folder)
  store.writeChat({ id: 'c', rev: 7, removed: null, chat: { id: 'c', title: 'C', updatedAt: 1, messages: [{ id: 'p', role: 'user', text: 'Question' }] } })
  store.close()
  const model = dictated()
  const { hub } = serve(space, model)
  const { seq, chats } = hub.snapshot()
  assert.equal(seq, 8)
  const [asked, broken] = chats[0].messages
  assert.equal(asked.delivery, 'failed')
  assert.match(broken.error, /closed/)
  hub.retry({ chat: 'c', after: broken.id })
  assert.throws(() => hub.retry({ chat: 'c', after: broken.id }), { code: 'conflict' })
  await until(() => model.talks.length === 1)
  // Closing midway saves what has been produced so far.
  model.talks[0].say('Half')
  await until(() => hub.snapshot().turns.c.writing)
  hub.close()
  const again = openStore(space.folder)
  const { chat } = again.readChats()[0]
  again.close()
  assert.equal(chat.messages.at(-1).text, 'Half')
  assert.match(chat.messages.at(-1).error, /interrupted/)
})

test('a deleted chat leaves the database only once the time to undo has passed', (t) => {
  const space = temp(t)
  let now = 0
  const chat = createChat({ providers: [dictated().provider], settings: { load: () => ({ values: {} }) } })
  const store = openStore(space.folder)
  const hub = space.use(createHub({ chat, store, asks: createAsks(), now: () => now }))
  hub.adopt({ chats: ['a', 'b'].map((id) => ({ id, title: id, updatedAt: 1, messages: [] })) })
  now = 1
  hub.remove({ chat: 'a' })
  hub.restore({ chat: 'a' })
  hub.remove({ chat: 'a' })
  now += 2 * 3600e3
  hub.remove({ chat: 'b' })
  assert.deepEqual(store.readChats().map(({ id, chat }) => [id, Boolean(chat)]).sort(), [['a', false], ['b', true]])
  assert.throws(() => hub.restore({ chat: 'a' }), { code: 'not-found' })
  assert.throws(() => hub.send({ chat: 'a', message: { id: 'x', text: 'x' } }), { code: 'not-found' })
})

test('only one program at a time opens the database', (t) => {
  const { folder, use } = temp(t)
  const store = openStore(folder)
  assert.throws(() => openStore(folder), StoreBusy)
  store.close()
  use(openStore(folder))
})

test('the second program forwards requests to the first and takes over the server once it closes', { timeout: 20_000 }, async (t) => {
  const { folder, use } = temp(t)
  const window = use(createHost({ folder }))
  const phone = use(createHost({ folder }))
  const ask = (host, name, body, door) =>
    host.handle(new Request(`http://localhost/api/${name}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), door)
  await window.start()
  await phone.start()
  const chats = [{ id: 'a', title: 'A', updatedAt: 1, messages: [] }]
  assert.equal((await ask(phone, 'adopt', { chats }, { safe: false })).status, 200)
  const { safe, protected: guarded } = await (await ask(phone, 'status', undefined, { safe: false, locked: true })).json()
  assert.deepEqual([safe, guarded], [false, true], 'safety is judged by the program the request came to')

  const events = (await ask(phone, 'events')).body.getReader()
  const read = async () => JSON.parse(new TextDecoder().decode((await events.read()).value).slice(5))
  assert.equal((await read()).chats.length, 1)
  await ask(window, 'rename', { chat: 'a', title: 'B' })
  assert.equal((await read()).chats[0].title, 'B')

  window.close()
  assert.equal((await events.read().catch(() => ({ done: true }))).done, true)
  assert.equal((await ask(phone, 'rename', { chat: 'a', title: 'C' })).status, 200)
  const third = use(createHost({ folder }))
  const first = await (await ask(third, 'events')).body.getReader().read()
  assert.match(new TextDecoder().decode(first.value), /"title":"C"/)
})

test('a phone forwarded through a second host authenticates with its device token and can be revoked from the window host', { timeout: 15_000 }, async (t) => {
  const { folder, use } = temp(t)
  const window = use(createHost({ folder }))
  const phone = use(createHost({ folder }))
  await window.start()
  await phone.start()
  const door = guard(phone.handle, { password: 'phone-code', devices: phone.devices })

  const enrolled = await (await door(new Request('http://localhost/api/device-connect', {
    method: 'POST',
    headers: { authorization: 'Bearer phone-code', 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Meldbot iOS' }),
  }))).json()
  assert.ok(enrolled.token.startsWith('mdb_'))

  const reader = (await door(new Request('http://localhost/api/events', {
    headers: { authorization: `Bearer ${enrolled.token}` },
  }))).body.getReader()
  await reader.read()

  const list = await (await window.handle(new Request('http://localhost/api/devices'))).json()
  assert.equal(list.length, 1)
  assert.equal(list[0].id, enrolled.id)
  assert.equal(list[0].online, true)

  const disconnected = reader.read().catch(() => ({ done: true }))
  const revoked = await window.handle(new Request('http://localhost/api/device-revoke', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: enrolled.id }),
  }))
  assert.equal(revoked.status, 200)
  assert.deepEqual(await revoked.json(), [])
  assert.ok((await disconnected).done)
  assert.equal((await door(new Request('http://localhost/api/status', {
    headers: { authorization: `Bearer ${enrolled.token}` },
  }))).status, 401)
})

test('a host that gets a refusal reads the address of the server again', { timeout: 15_000 }, async (t) => {
  const { folder, use } = temp(t)
  use(openStore(folder))
  let token = 'first'
  const server = createServer((req, res) => {
    res.setHeader('x-meldbot-door', '1')
    res.writeHead(req.headers.authorization === `Bearer ${token}` ? 200 : 401).end('{}')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const announce = () => writeFileSync(path.join(folder, 'server.json'), JSON.stringify({ port: server.address().port, token }))
  announce()
  const host = use(createHost({ folder }))
  const status = async () => (await host.handle(new Request('http://localhost/api/status'))).status
  assert.equal(await status(), 200)
  token = 'second'
  announce()
  assert.equal(await status(), 200)
})

test('a command without a connection ends with a clear error', async (t) => {
  network(t, null)
  await assert.rejects(command('rename', { chat: 'a', title: 'b' }), { code: 'network', message: /connect/ })
})

test('a second device sees what the agent is doing until the reply ends, and no pieces of the reply', async (t) => {
  const space = temp(t)
  const model = dictated()
  const { hub, api } = serve(space, model)
  network(t, api)
  const phone = await device(space.use)
  const pc = await device(space.use)
  await until(() => phone.see().online && pc.see().online)
  const events = []
  hub.subscribe((event) => event?.turns?.c && events.push(event.turns.c))

  phone.mirror.send({ chat: 'c', agent: 'meldbot', think: false, message: { id: 'q', role: 'user', text: 'Question', at: 1 } })
  await until(() => model.talks.length === 1 && pc.see().turns.c?.accepted)
  const [{ request, say: reply, end }] = model.talks
  const shown = () => pc.see().turns.c.actions?.map(({ kind, detail, state }) => [kind, detail, state])
  request.onAction({ id: '1', kind: 'command', detail: 'ls', state: 'working' })
  await until(() => shown()?.length === 1)
  assert.deepEqual(shown(), [['command', 'ls', 'working']])

  events.length = 0
  reply('One')
  await until(() => pc.see().turns.c.writing)
  for (const piece of [' two', ' three', ' four']) {
    reply(piece)
    await new Promise((resolve) => setTimeout(resolve, 80))
  }
  assert.equal(events.length, 1, 'more words change nothing on the devices')
  assert.deepEqual(events[0], { accepted: true, writing: true, from: 0, tail: [] }, 'unchanged actions are not sent again')
  assert.deepEqual(shown(), [['command', 'ls', 'working']])

  end()
  await until(() => !pc.see().turns.c && !phone.see().turns.c)
  assert.equal(phone.see().chats[0].messages.at(-1).text, 'One two three four')
})
