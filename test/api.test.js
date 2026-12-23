import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createGrok } from '../providers/grok.js'
import { createApi, guard, isPrivate, toMiddleware } from '../server/api.js'
import { createSettings, plainVault } from '../server/settings.js'

const grok = { apiKey: 'xai-tajny', baseUrl: 'https://api.example/v1', model: 'grok-test' }
const memory = (state) => ({ state, load: () => state, save: (next) => void (state = next) })
/** Całe API na atrapie sieci; `save` tylko tam, gdzie ustawienia są edytowalne. */
function setup({ fetch, password, settings = memory({ provider: 'grok', values: { grok } }), more = [], asks = createAsks() } = {}) {
  const chat = createChat({ providers: [createGrok({ fetch }), ...more], settings })
  const hub = createHub({ chat, store: memoryStore(), asks })
  return Object.assign(guard(createApi({ hub, chat }), { password }), { hub })
}
/** Baza w pamięci. */
function memoryStore(docs = new Map()) {
  const rows = new Map()
  return {
    id: 'baza', rows, readChats: () => [...rows.values()], writeChat: (row) => void rows.set(row.id, row),
    readDoc: (name) => docs.get(name), writeDoc: (name, data) => void docs.set(name, data), close() {},
  }
}
const post = (path, body, headers = {}, host = 'localhost') =>
  new Request(`http://${host}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
let count = 0
const message = (text = 'Cześć') => ({ id: `m${++count}`, text })
/** Wysyła wiadomość i czeka na koniec odpowiedzi. Oddaje ostatnią wiadomość rozmowy. */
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

test('profil wybiera instrukcję, nieznane i starsze rozmowy używają Meld Bota', async () => {
  let instructions
  const api = setup({
    fetch: async (_, init) => {
      instructions = JSON.parse(init.body).instructions
      return new Response('data: {"type":"response.completed"}\n\n')
    },
  })
  for (const [agent, expected] of [
    ['byte', /Byte.*programować/], ['luna', /Luna.*redagować/], ['atlas', /Atlas.*planować/],
    ['meldbot', /Meld Botem[\s\S]*byte: programowanie/], ['szef', /Meld Botem/], [undefined, /Meld Botem/],
  ]) {
    await talk(api, { agent })
    assert.match(instructions, expected)
  }
})

test('Grok: przekazuje rozmowę do modelu i tekst z powrotem', async () => {
  let sent
  const api = setup({
    fetch: async (url, init) => {
      sent = { url, headers: init.headers, body: JSON.parse(init.body) }
      return new Response('data: {"type":"response.output_text.delta","delta":"Tak"}\n\ndata: {"type":"response.completed"}\n\n')
    },
  })
  const image = 'data:image/jpeg;base64,AAAA'
  const files = [{ name: 'a.jpg', kind: 'image', data: image }, { name: 'b.txt', kind: 'text', data: 'treść' }]
  assert.equal((await talk(api, { chat: 'k', message: { id: 'p1', text: 'Co to?', files } })).text, 'Tak')
  await talk(api, { chat: 'k', think: true, message: { id: 'p2', text: 'Na pewno?' } })
  assert.equal(sent.url, 'https://api.example/v1/responses')
  assert.equal(sent.headers.authorization, 'Bearer xai-tajny')
  assert.equal(sent.body.store, false)
  assert.equal(sent.body.reasoning.effort, 'high')
  assert.deepEqual(sent.body.input, [
    {
      role: 'user',
      content: [
        { type: 'input_image', image_url: image, detail: 'auto' },
        { type: 'input_text', text: 'Plik „b.txt”:\n\ntreść' },
        { type: 'input_text', text: 'Co to?' },
      ],
    },
    { role: 'assistant', content: 'Tak' },
    { role: 'user', content: [{ type: 'input_text', text: 'Na pewno?' }] },
  ])
})

test('Grok: urwany strumień to błąd, nie pełna odpowiedź', async () => {
  const api = setup({ fetch: async () => new Response('data: {"type":"response.output_text.delta","delta":"Ta"}\n\n') })
  const { text, error } = await talk(api)
  assert.equal(text, 'Ta')
  assert.match(error, /przerwan/)
})

test('bez hasła działa tylko na localhost, z hasłem wymaga go wszędzie', async () => {
  const status = (host, headers) => new Request(`http://${host}/api/status`, { headers })
  const open = setup()
  assert.equal((await open(status('localhost'))).status, 200)
  assert.equal((await open(status('czat.example.com'))).status, 403)

  const locked = setup({ password: 'zażółć gęślą jaźń' })
  assert.equal((await locked(status('localhost'))).status, 401)
  assert.equal((await locked(status('localhost', { authorization: 'Bearer zle' }))).status, 401)
  const good = { authorization: `Bearer ${encodeURIComponent('zażółć gęślą jaźń')}` }
  assert.equal((await locked(status('czat.example.com', good))).status, 200)
  assert.equal((await locked(post('/api/send', {}))).status, 401)
  assert.equal((await (await locked(new Request('http://czat.example.com/api/info'))).json()).app, 'meldbot')
})

test('odrzuca żądania, które obca strona wyśle bez CORS', async () => {
  const api = setup({ fetch: () => assert.fail() })
  assert.equal((await api(post('/api/send', { chat: 'c', message: message() }, { 'content-type': 'text/plain' }))).status, 415)
})

test('Grok: tłumaczy błędy modelu', async () => {
  const reply = async (status, body) =>
    (await talk(setup({ fetch: async () => Response.json(body, { status }) }))).error
  // Dokładny kształt odpowiedzi api.grok.com na zły klucz.
  assert.match(await reply(400, { code: 'invalid-argument', error: 'Incorrect API key provided. You can obtain…' }), /klucz/i)
  assert.match(await reply(429, {}), /limit/i)
  assert.match(await reply(400, { error: { message: 'zły model' } }), /zły model/)
})

test('ustawienia nie zwracają klucza ani nie wysyłają go do innego dostawcy', async () => {
  const settings = memory({ provider: 'grok', values: { grok } })
  const api = setup({ settings })
  const save = (values) => api(post('/api/settings', { provider: 'grok', values }))
  assert.equal((await save({ baseUrl: 'https://inny.example/v1', model: 'x' })).status, 400)
  assert.equal((await save({ apiKey: 'k', baseUrl: 'http://inny.example/v1' })).status, 400)
  assert.deepEqual(settings.load().values.grok, grok)

  const kept = await save({ apiKey: '', baseUrl: 'https://api.example/v1/', model: 'nowy' })
  assert.ok(!(await kept.text()).includes('xai-tajny'))
  assert.deepEqual(settings.load().values.grok, { ...grok, model: 'nowy' })
})

test('nowy dostawca działa po dopisaniu do listy, a dane poprzedniego zostają', async () => {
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
  assert.equal((await talk(api)).text, 'a: Cześć')
})

test('ustawienia: środowisko uzupełnia braki, a klucze trafiają do bazy tylko przez sejf', () => {
  const providers = [createGrok()]
  const open = (options) => createSettings({ providers, ...options })
  const env = { XAI_API_KEY: 'ze-srodowiska', MELDBOT_MODEL: 'm' }
  const docs = new Map()
  const store = memoryStore(docs)
  const fromEnv = open({ store, env, vault: plainVault })
  assert.deepEqual(fromEnv.load().values.grok, { apiKey: 'ze-srodowiska', model: 'm', baseUrl: '' })

  // Zmiana agentów nie przepisuje klucza ze środowiska do bazy.
  fromEnv.save({ ...fromEnv.load(), agents: { byte: {} } })
  assert.equal(JSON.stringify([...docs]).includes('ze-srodowiska'), false)

  const locked = { kind: 'okno', seal: (text) => Buffer.from(text).toString('base64'), open: (text) => Buffer.from(text, 'base64').toString() }
  const window = open({ store, vault: locked })
  window.save({ ...window.load(), values: { ...window.load().values, grok } })
  assert.equal(JSON.stringify([...docs]).includes('xai-tajny'), false)
  assert.deepEqual(open({ store, vault: locked }).load().values.grok, grok)

  // Serwer bez sejfu nie widzi klucza, ale też go nie niszczy.
  const blind = open({ store })
  assert.notEqual(blind.load().values.grok.apiKey, 'xai-tajny')
  assert.throws(() => blind.save({ ...blind.load(), values: { grok } }), { code: 'invalid' })
  blind.save({ ...blind.load(), agents: {} })
  assert.deepEqual(open({ store, vault: locked }).load().values.grok, grok)
})

test('zapis na starej wersji agenta albo konta jest odrzucany, zamiast nadpisać cudzą zmianę', async () => {
  const api = setup()
  const save = async (body) => {
    const response = await api(post('/api/settings', body))
    return [response.status, await response.json()]
  }
  const job = { provider: 'grok', model: '' }
  const [, first] = await save({ agents: { byte: { ...job, notes: 'komputer', rev: 0 } } })
  assert.equal(first.agents.byte.rev, 1)
  const [status, { code }] = await save({ agents: { byte: { ...job, notes: 'telefon', rev: 0 } } })
  assert.deepEqual([status, code], [409, 'conflict'])
  // Inny agent to osobna wersja.
  assert.equal((await save({ agents: { luna: { ...job, rev: 0 } } }))[0], 200)

  const custom = { name: 'Iskra', role: 'Nauka', shape: 'ghost', color: '#ffffff' }
  await save({ agents: { 'agent-iskra1': { ...job, custom, rev: 0 } } })
  await save({ agents: { 'agent-iskra1': null } })
  assert.equal((await save({ agents: { 'agent-iskra1': { ...job, custom, rev: 1 } } }))[0], 409, 'zapis nie przywraca usuniętego agenta')

  assert.equal((await save({ provider: 'grok', values: { model: 'x' }, rev: 0 }))[0], 200)
  assert.equal((await save({ provider: 'grok', values: { model: 'y' }, rev: 0 }))[0], 409)
})

test('na polecenie można się zgodzić tylko przez bezpieczne połączenie, odmówić zawsze', async () => {
  const asks = createAsks({ newId: () => 'z' })
  const api = setup({ asks })
  const { signal } = new AbortController()
  const answer = (answer, safe) => api(post('/api/answer', { id: 'z', answer }), { safe })
  const first = asks.ask({ title: 'Claude', detail: 'rm' }, signal)
  assert.equal((await answer('once', false)).status, 403)
  assert.equal(asks.list.length, 1)
  assert.equal((await answer('once', true)).status, 200)
  assert.equal(await first, 'once')
  assert.equal((await answer(false, false)).status, 409, 'druga odpowiedź niczego nie zmienia')
  const second = asks.ask({ title: 'Claude', detail: 'rm' }, signal)
  await answer(false, false)
  assert.equal(await second, false)

  for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '100.101.2.3', 'fd7a:115c:a1e0::1']) assert.ok(isPrivate(address), address)
  for (const address of ['192.168.1.5', '100.20.1.1', '10.0.0.1', '0.0.0.0', undefined]) assert.ok(!isPrivate(address), address)
})

test('rozłączenie urządzenia nie przerywa odpowiedzi', { timeout: 10_000 }, async () => {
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
  await fetch(`${base}/api/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat: 'c', message: { id: 'a', text: 'Hej' } }) })
  while (!stream) await new Promise((resolve) => setTimeout(resolve, 5))
  client.abort()
  await new Promise((resolve) => setTimeout(resolve, 50))
  stream.enqueue(new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":"Jestem"}\n\ndata: {"type":"response.completed"}\n\n'))
  while (api.hub.working) await new Promise((resolve) => setTimeout(resolve, 5))
  const [chat] = api.hub.snapshot().chats
  assert.equal(chat.messages.at(-1).text, 'Jestem')
  assert.equal(chat.unread, true)
  server.closeAllConnections()
  server.close()
})
