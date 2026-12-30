import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createGrok } from './grok.js'
import { createApi, doorAt, guard, isPrivate, toMiddleware } from '../server/api.js'
import { createDevices } from '../server/devices.js'
import { createTools } from '../server/tools.js'
import { getStatus } from '../src/lib/api.ts'
import { createSettings, plainVault } from '../server/settings.js'

const grok = { apiKey: 'xai-secret', baseUrl: 'https://api.example/v1', model: 'grok-test' }
const memory = (state) => ({ state, load: () => state, save: (next) => void (state = next) })
/** The whole API on a fake network; `save` only where settings are editable. */
function setup({ fetch, password, settings = memory({ provider: 'grok', values: { grok } }), more = [], asks = createAsks() } = {}) {
  const chat = createChat({ providers: [createGrok({ fetch }), ...more], settings })
  const hub = createHub({ chat, store: memoryStore(), asks })
  return Object.assign(guard(createApi({ hub, chat }), { password }), { hub })
}
/** An in-memory database. */
function memoryStore(docs = new Map()) {
  const rows = new Map()
  return {
    id: 'base', rows, readChats: () => [...rows.values()], writeChat: (row) => void rows.set(row.id, row),
    readDoc: (name) => docs.get(name), writeDoc: (name, data) => void docs.set(name, data), close() {},
  }
}
const post = (path, body, headers = {}, host = 'localhost') =>
  new Request(`http://${host}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
test('revoking a device invalidates its token, closes its streams and survives reopening the server', { timeout: 10000 }, async () => {
  const store = memoryStore(new Map([['devices', [{ id: 'old', digest: '00'.repeat(32), name: 'Old', legacy: false, blocked: true, lastLogin: 1 }]]]))
  const { hub } = setup()
  const open = () => {
    const devices = createDevices(store)
    return guard(createApi({ hub, chat: { status: () => ({}) }, devices }), { password: 'example', devices })
  }
  let api = open()
  const auth = (token) => ({ authorization: `Bearer ${token}` })
  const get = (token, name) => api(new Request('http://localhost/api/' + name, { headers: auth(token) }))
  const connect = (code, name) => api(post('/api/device-connect', { name }, auth(code)))

  const devA = await (await connect('example', 'Desktop')).json()
  assert.ok(devA.token.startsWith('mdb_'))
  assert.equal((await connect(devA.token, 'Again')).status, 403)

  const { code } = await (await api(post('/api/device-pair', {}, auth(devA.token)))).json()
  assert.equal((await get(code, 'status')).status, 401)
  const devB = await (await connect(code, 'Phone')).json()
  assert.ok(devB.token.startsWith('mdb_'))
  assert.equal((await connect(code, 'Reused')).status, 401)

  const reader = (await get(devB.token, 'events')).body.getReader()
  await reader.read()
  const rows = await (await get(devA.token, 'devices')).json()
  const other = rows.find((row) => !row.current)
  assert.equal(rows.length, 2)
  assert.equal(other.id, devB.id)
  assert.equal(other.name, 'Phone')
  assert.ok(other.online && other.lastLogin > 0)
  assert.equal(other.digest, undefined)
  assert.equal((await api(post('/api/device-revoke', { id: devA.id }, auth(devA.token)))).status, 400)

  const disconnected = reader.read().catch(() => ({ done: true }))
  const revokeRes = await api(post('/api/device-revoke', { id: devB.id }, auth(devA.token)))
  assert.equal(revokeRes.status, 200)
  assert.equal((await revokeRes.json()).length, 1)
  assert.ok((await disconnected).done)

  api = open()
  assert.equal((await get(devB.token, 'status')).status, 401)
  assert.equal((await get(devB.token, 'events')).status, 401)
  assert.equal((await get(devA.token, 'status')).status, 200)

  const { code: fresh } = await (await api(post('/api/device-pair', {}, auth(devA.token)))).json()
  const devB2 = await (await connect(fresh, 'Phone')).json()
  assert.notEqual(devB2.token, devB.token)
  assert.equal((await get(devB2.token, 'status')).status, 200)
  hub.close()
})

let count = 0
const message = (text = 'Hello') => ({ id: `m${++count}`, text })
/** Sends a message and waits for the reply to end. Returns the last message of the chat. */
async function talk(api, body = {}) {
  const chat = body.chat ?? `r${++count}`
  const response = await api(post('/api/send', { chat, message: message(), ...body }))
  assert.equal(response.status, 200)
  for (;;) {
    const { chats, turns } = api.hub.snapshot()
    if (!turns[chat]) return chats.find(({ id }) => id === chat).messages.at(-1)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

test('the profile picks the instruction; unknown and older chats use Meld Bot', async () => {
  let instructions
  const api = setup({
    fetch: async (_, init) => {
      instructions = JSON.parse(init.body).instructions
      return new Response('data: {"type":"response.completed"}\n\n')
    },
  })
  for (const [agent, expected] of [
    ['meldbot', /Byte.*programming/], ['meldbot', /Luna.*editing/], ['meldbot', /Atlas.*planning/],
    ['meldbot', /Meld Bot[\s\S]*meldbot: programming/], ['lead', /Meld Bot/], [undefined, /Meld Bot/],
  ]) {
    await talk(api, { agent })
    assert.match(instructions, expected)
  }
})

test('Grok: passes the chat to the model and the text back', async () => {
  let sent
  const api = setup({
    fetch: async (url, init) => {
      sent = { url, headers: init.headers, body: JSON.parse(init.body) }
      return new Response('data: {"type":"response.output_text.delta","delta":"Yes"}\n\ndata: {"type":"response.completed"}\n\n')
    },
  })
  const image = 'data:image/jpeg;base64,AAAA'
  const files = [{ name: 'a.jpg', kind: 'image', data: image }, { name: 'b.txt', kind: 'text', data: 'content' }]
  assert.equal((await talk(api, { chat: 'k', message: { id: 'p1', text: 'Co to?', files } })).text, 'Yes')
  await talk(api, { chat: 'k', think: true, message: { id: 'p2', text: 'Are you sure?' } })
  assert.equal(sent.url, 'https://api.example/v1/responses')
  assert.equal(sent.headers.authorization, 'Bearer xai-secret')
  assert.equal(sent.body.store, false)
  assert.equal(sent.body.reasoning.effort, 'high')
  assert.deepEqual(sent.body.input, [
    {
      role: 'user',
      content: [
        { type: 'input_image', image_url: image, detail: 'auto' },
        { type: 'input_text', text: 'File "b.txt":\n\ncontent' },
        { type: 'input_text', text: 'Co to?' },
      ],
    },
    { role: 'assistant', content: 'Yes' },
    { role: 'user', content: [{ type: 'input_text', text: 'Are you sure?' }] },
  ])
})

test('Grok: a cut-off stream is an error, not a complete reply', async () => {
  const api = setup({ fetch: async () => new Response('data: {"type":"response.output_text.delta","delta":"Ye"}\n\n') })
  const { text, error } = await talk(api)
  assert.equal(text, 'Ye')
  assert.match(error, /interrupted/)
})

test('without a password it works only on localhost, with one it requires it everywhere', async () => {
  const status = (host, headers) => new Request(`http://${host}/api/status`, { headers })
  const open = setup()
  assert.equal((await open(status('localhost'))).status, 200)
  assert.equal((await open(status('chat.example.com'))).status, 403)

  const locked = setup({ password: 'zażółć gęślą jaźń' })
  assert.equal((await locked(status('localhost'))).status, 401)
  assert.equal((await locked(status('localhost', { authorization: 'Bearer wrong' }))).status, 401)
  const good = { authorization: `Bearer ${encodeURIComponent('zażółć gęślą jaźń')}` }
  assert.equal((await locked(status('chat.example.com', good))).status, 200)
  assert.equal((await locked(post('/api/send', {}))).status, 401)
  assert.equal((await (await locked(new Request('http://chat.example.com/api/info'))).json()).app, 'meldbot')
})

test('rejects requests a foreign page sends without CORS', async () => {
  const api = setup({ fetch: () => assert.fail() })
  assert.equal((await api(post('/api/send', { chat: 'c', message: message() }, { 'content-type': 'text/plain' }))).status, 415)
})

test("Grok: translates the model's errors", async () => {
  const reply = async (status, body) =>
    (await talk(setup({ fetch: async () => Response.json(body, { status }) }))).error
  // The exact shape of api.grok.com's response to a bad key.
  assert.match(await reply(400, { code: 'invalid-argument', error: 'Incorrect API key provided. You can obtain…' }), /key/i)
  assert.match(await reply(429, {}), /limit/i)
  assert.match(await reply(400, { error: { message: 'bad model' } }), /bad model/)
})

test('settings neither return the key nor send it to another provider', async () => {
  const settings = memory({ provider: 'grok', values: { grok } })
  const api = setup({ settings })
  const save = (values) => api(post('/api/settings', { provider: 'grok', values }))
  assert.equal((await save({ baseUrl: 'https://inny.example/v1', model: 'x' })).status, 400)
  assert.equal((await save({ apiKey: 'k', baseUrl: 'http://inny.example/v1' })).status, 400)
  assert.deepEqual(settings.load().values.grok, grok)

  const kept = await save({ apiKey: '', baseUrl: 'https://api.example/v1/', model: 'new' })
  assert.ok(!(await kept.text()).includes('xai-secret'))
  assert.deepEqual(settings.load().values.grok, { ...grok, model: 'new' })
})

test("a new provider works once added to the list, and the previous one's data stays", async () => {
  const echo = {
    id: 'echo',
    label: 'Echo',
    fields: [{ name: 'model', label: 'Model', type: 'select' }],
    describe: async () => ({ fields: { model: { value: 'a', options: [{ value: 'a', name: 'A' }] } } }),
    reply: async ({ messages }, { model }) =>
      (async function* () {
        yield `${model}: ${messages.at(-1).text}`
      })(),
  }
  const settings = memory({ values: { grok } })
  const api = setup({ settings, more: [echo] })
  assert.equal((await (await api(new Request('http://localhost/api/providers/echo'))).json()).fields.model.value, 'a')
  assert.equal((await api(new Request('http://localhost/api/providers/brak'))).status, 404)

  const status = await (await api(post('/api/settings', { agents: { meldbot: { provider: 'echo', model: 'a' } } }))).json()
  assert.equal(status.agents.meldbot.provider, 'echo')
  assert.deepEqual(settings.load().values.grok, grok)
  assert.equal((await talk(api)).text, 'a: Hello')
})

test('settings: the environment fills the gaps, and keys reach the database only through the vault', () => {
  const providers = [createGrok()]
  const open = (options) => createSettings({ providers, ...options })
  const env = { XAI_API_KEY: 'ze-srodowiska', MELDBOT_MODEL: 'm' }
  const docs = new Map()
  const store = memoryStore(docs)
  const fromEnv = open({ store, env, vault: plainVault })
  assert.deepEqual(fromEnv.load().values.grok, { apiKey: 'ze-srodowiska', model: 'm', baseUrl: '' })

  // Changing agents does not copy the key from the environment to the database.
  fromEnv.save({ ...fromEnv.load(), agents: { meldbot: {} } })
  assert.equal(JSON.stringify([...docs]).includes('ze-srodowiska'), false)

  const locked = { kind: 'window', seal: (text) => Buffer.from(text).toString('base64'), open: (text) => Buffer.from(text, 'base64').toString() }
  const window = open({ store, vault: locked })
  window.save({ ...window.load(), values: { ...window.load().values, grok } })
  assert.equal(JSON.stringify([...docs]).includes('xai-secret'), false)
  assert.deepEqual(open({ store, vault: locked }).load().values.grok, grok)

  // A server without a vault cannot see the key, but does not destroy it either.
  const blind = open({ store })
  assert.notEqual(blind.load().values.grok.apiKey, 'xai-secret')
  assert.throws(() => blind.save({ ...blind.load(), values: { grok } }), { code: 'invalid' })
  blind.save({ ...blind.load(), agents: {} })
  assert.deepEqual(open({ store, vault: locked }).load().values.grok, grok)
})

test("saving over an old version of an agent or account is rejected instead of overwriting someone's change", async () => {
  const api = setup()
  const save = async (body) => {
    const response = await api(post('/api/settings', body))
    return [response.status, await response.json()]
  }
  const job = { provider: 'grok', model: '' }
  const [, first] = await save({ agents: { meldbot: { ...job, notes: 'computer', rev: 0 } } })
  assert.equal(first.agents.meldbot.rev, 1)
  const [status, { code }] = await save({ agents: { meldbot: { ...job, notes: 'phone', rev: 0 } } })
  assert.deepEqual([status, code], [409, 'conflict'])
  // Another agent is a separate version.
  assert.equal((await save({ agents: { meldbot: { ...job, rev: 0 } } }))[0], 200)

  const custom = { name: 'Spark', role: 'Learning', shape: 'ghost', color: '#ffffff' }
  await save({ agents: { 'agent-iskra1': { ...job, custom, rev: 0 } } })
  await save({ agents: { 'agent-iskra1': null } })
  assert.equal((await save({ agents: { 'agent-iskra1': { ...job, custom, rev: 1 } } }))[0], 409, 'saving does not bring back a removed agent')

  assert.equal((await save({ provider: 'grok', values: { model: 'x' }, rev: 0 }))[0], 200)
  assert.equal((await save({ provider: 'grok', values: { model: 'y' }, rev: 0 }))[0], 409)
})

test('a command can be allowed only over a safe connection, and refused always', async () => {
  const asks = createAsks({ newId: () => 'z' })
  const api = setup({ asks })
  const { signal } = new AbortController()
  const answer = (answer, safe) => api(post('/api/answer', { id: 'z', answer }), { safe })
  const first = asks.ask({ title: 'Claude', detail: 'rm' }, signal)
  assert.equal((await answer('once', false)).status, 403)
  assert.equal(asks.list.length, 1)
  assert.equal((await answer('once', true)).status, 200)
  assert.equal(await first, 'once')
  assert.equal((await answer(false, false)).status, 409, 'a second answer changes nothing')
  const second = asks.ask({ title: 'Claude', detail: 'rm' }, signal)
  await answer(false, false)
  assert.equal(await second, false)

  for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '100.101.2.3', 'fd7a:115c:a1e0::1']) assert.ok(isPrivate(address), address)
  for (const address of ['192.168.1.5', '100.20.1.1', '10.0.0.1', '0.0.0.0', undefined]) assert.ok(!isPrivate(address), address)
})

test('in a container the published address says whether the connection is safe', () => {
  const inside = { socket: { localAddress: '172.18.0.3' } }
  assert.equal(doorAt('100.101.2.3')(inside).safe, true)
  assert.equal(doorAt('127.0.0.1')(inside).safe, true)
  for (const published of ['0.0.0.0', '192.168.1.5', '', undefined]) assert.equal(doorAt(published)(inside).safe, false, published)
  assert.equal(doorAt()({ socket: { localAddress: '127.0.0.1' } }).safe, true)
})

test('without the access code a request is refused before its body arrives', { timeout: 10_000 }, async (t) => {
  let handled = 0
  const handle = guard(async (req) => {
    handled++
    return Response.json({ size: (await req.text()).length })
  }, { password: 'secret' })
  const server = createServer(toMiddleware(handle)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const { port } = server.address()
  for (const path of ['/api/send', '/api/info']) {
    const sent = request({ port, path, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': 50_000_000 } })
    sent.on('error', () => {})
    sent.write('{')
    const [response] = await once(sent, 'response')
    assert.equal(response.statusCode, 401, path)
    sent.destroy()
  }
  assert.equal(handled, 0)
  const good = await fetch(`http://127.0.0.1:${port}/api/send`, { method: 'POST', headers: { authorization: 'Bearer secret' }, body: 'x'.repeat(100_000) })
  assert.deepEqual(await good.json(), { size: 100_000 })
})

test('disconnecting a device does not interrupt the reply', { timeout: 10_000 }, async () => {
  let stream
  const api = setup({
    fetch: async () => new Response(new ReadableStream({ start: (controller) => void (stream = controller) })),
  })
  const server = createServer(toMiddleware(api)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const client = new AbortController()
  const events = await fetch(`${base}/api/events`, { signal: client.signal })
  await events.body.getReader().read()
  await fetch(`${base}/api/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat: 'c', message: { id: 'a', text: 'Hey' } }) })
  while (!stream) await new Promise((resolve) => setTimeout(resolve, 5))
  client.abort()
  await new Promise((resolve) => setTimeout(resolve, 50))
  stream.enqueue(new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":"Here"}\n\ndata: {"type":"response.completed"}\n\n'))
  while (api.hub.working) await new Promise((resolve) => setTimeout(resolve, 5))
  const [chat] = api.hub.snapshot().chats
  assert.equal(chat.messages.at(-1).text, 'Here')
  assert.equal(chat.unread, true)
  server.closeAllConnections()
  server.close()
})

test('a rejected status request cannot erase a newer device token', async () => {
  const changes = []
  const connection = {
    origin: '', password: 'mdb_old', onToken: token => changes.push(token),
    fetch: async () => Response.json({ code: 'password' }, { status: 401 }),
  }
  const pending = getStatus(connection)
  connection.password = 'mdb_new'
  await pending
  assert.equal(connection.password, 'mdb_new')
  assert.deepEqual(changes, [])
})

test('toMiddleware with guard authenticates a device once per read and keeps pairing code until handled', { timeout: 10_000 }, async (t) => {
  const store = memoryStore()
  const raw = createDevices(store)
  let authCalls = 0
  const devices = {
    ...raw,
    authenticate(token) {
      authCalls++
      return raw.authenticate(token)
    },
  }
  const { hub } = setup()
  const api = guard(createApi({ hub, chat: { status: () => ({}) }, devices }), { password: 'master-password', devices })
  const server = createServer(toMiddleware(api)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    hub.close()
    server.closeAllConnections()
    server.close()
  })
  const base = `http://127.0.0.1:${server.address().port}`
  const enrolled = await (await fetch(`${base}/api/device-connect`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer master-password' },
    body: JSON.stringify({ name: 'Laptop' }),
  })).json()
  authCalls = 0
  const status = await fetch(`${base}/api/status`, { headers: { authorization: `Bearer ${enrolled.token}` } })
  assert.equal(status.status, 200)
  assert.equal(authCalls, 1)

  const { code } = await (await fetch(`${base}/api/device-pair`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${enrolled.token}` },
    body: '{}',
  })).json()
  const paired = await fetch(`${base}/api/device-connect`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${code}` },
    body: JSON.stringify({ name: 'Phone' }),
  })
  assert.equal(paired.status, 200)
  const reused = await fetch(`${base}/api/device-connect`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${code}` },
    body: JSON.stringify({ name: 'Phone 2' }),
  })
  assert.equal(reused.status, 401)
})

test('createTools evicts oldest resting desks beyond maxDesks without dropping active ones', async (t) => {
  const tools = createTools({ maxDesks: 2 })
  t.after(() => tools.close())
  const desk = { list: [], call: async () => 'ok' }
  const first = await tools.open('c1|a', desk)
  const second = await tools.open('c2|a', desk)
  first.close()
  const third = await tools.open('c3|a', desk)
  const ping = (url) => fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  })
  assert.equal((await ping(first.url)).status, 404)
  assert.equal((await ping(second.url)).status, 200)
  assert.equal((await ping(third.url)).status, 200)
  third.close()
  const again = await tools.open('c1|a', desk)
  assert.notEqual(again.url, first.url)
  assert.equal((await ping(again.url)).status, 200)
})

test('createTools drops the address of a task when it ends, so tasks do not push out chats', async (t) => {
  const tools = createTools({ maxDesks: 2 })
  t.after(() => tools.close())
  const desk = () => ({ list: [], call: async () => 'ok' })
  const status = async ({ url }) => (await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) })).status
  const chat = await tools.open('chat|a', desk())
  chat.close()
  for (let i = 0; i < 5; i++) {
    const task = await tools.open(`task-${i}|a`, desk(), { once: true })
    assert.equal(await status(task), 200)
    task.close()
    assert.equal(await status(task), 404)
  }
  assert.equal(await status(chat), 200)
  assert.equal((await tools.open('chat|a', desk())).url, chat.url)

  const early = await tools.open('shared|a', desk(), { once: true })
  const late = await tools.open('shared|a', desk(), { once: true })
  early.close()
  assert.equal(await status(late), 200)
})

test('a device revoked while it sends a request gets nothing, not even a pairing code', { timeout: 10_000 }, async (t) => {
  const devices = createDevices(memoryStore())
  const { hub } = setup()
  const server = createServer(toMiddleware(guard(createApi({ hub, chat: { status: () => ({}) }, devices }), { password: 'master-password', devices }))).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    hub.close()
    server.closeAllConnections()
    server.close()
  })
  const kept = devices.enroll('Laptop')
  const lost = devices.enroll('Phone')
  const authenticate = t.mock.method(devices, 'authenticate')
  const pair = t.mock.method(devices, 'pair')
  const req = request({
    host: '127.0.0.1', port: server.address().port, method: 'POST', path: '/api/device-pair',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${lost.token}` },
  })
  req.write('{')
  while (authenticate.mock.callCount() === 0) await new Promise((resolve) => setTimeout(resolve, 5))
  devices.revoke(kept.id, lost.id)
  req.end('}')
  const [response] = await once(req, 'response')
  response.resume()
  assert.equal(response.statusCode, 401)
  assert.equal(pair.mock.callCount(), 0)
})
