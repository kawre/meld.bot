import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createChat } from '../core/chat.js'
import { createGrok } from '../providers/grok.js'
import { createApi, toMiddleware } from '../server/api.js'
import { createEnvSettings } from '../server/env.js'

const grok = { apiKey: 'xai-tajny', baseUrl: 'https://api.example/v1', model: 'grok-test' }
const memory = (state) => ({ state, load: () => state, save: (next) => void (state = next) })
/** Całe API na atrapie sieci; `save` tylko tam, gdzie ustawienia są edytowalne. */
function setup({ fetch, password, settings = { load: () => ({ provider: 'grok', values: { grok } }) }, more = [] } = {}) {
  return createApi({ chat: createChat({ providers: [createGrok({ fetch }), ...more], settings }), password })
}
const post = (path, body, headers = {}, host = 'localhost') =>
  new Request(`http://${host}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
const hello = { messages: [{ role: 'user', text: 'Cześć' }] }
const events = async (response) => (await response.text()).trim().split('\n\n').map((line) => JSON.parse(line.slice(5)))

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
    ['meldbot', /Meld Botem[\s\S]*byte: programowanie/], ['szef', /Meld Botem/], [undefined, /Meld Botem/], ['../byte', /Meld Botem/],
  ]) {
    await events(await api(post('/api/chat', { ...hello, agent })))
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
  const response = await api(
    post('/api/chat', {
      think: true,
      messages: [
        { role: 'user', text: 'Co to?', files: [{ name: 'a.jpg', kind: 'image', data: image }, { name: 'b.txt', kind: 'text', data: 'treść' }] },
        { role: 'assistant', text: 'Kot' },
        { role: 'user', text: 'Na pewno?' },
      ],
    }),
  )
  assert.deepEqual(await events(response), [{ type: 'text', text: 'Tak' }, { type: 'done' }])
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
    { role: 'assistant', content: 'Kot' },
    { role: 'user', content: [{ type: 'input_text', text: 'Na pewno?' }] },
  ])
})

test('Grok: urwany strumień to błąd, nie pełna odpowiedź', async () => {
  const api = setup({ fetch: async () => new Response('data: {"type":"response.output_text.delta","delta":"Ta"}\n\n') })
  const [text, end] = await events(await api(post('/api/chat', hello)))
  assert.equal(text.text, 'Ta')
  assert.equal(end.type, 'error')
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
  assert.equal((await locked(post('/api/chat', hello))).status, 401)
})

test('odrzuca żądania, które obca strona wyśle bez CORS', async () => {
  const api = setup({ fetch: () => assert.fail() })
  assert.equal((await api(post('/api/chat', hello, { 'content-type': 'text/plain' }))).status, 415)
})

test('Grok: tłumaczy błędy modelu', async () => {
  const reply = async (status, body) =>
    (await setup({ fetch: async () => Response.json(body, { status }) })(post('/api/chat', hello))).json()
  // Dokładny kształt odpowiedzi api.grok.com na zły klucz.
  assert.equal((await reply(400, { code: 'invalid-argument', error: 'Incorrect API key provided. You can obtain…' })).code, 'setup')
  assert.equal((await reply(429, {})).code, 'limit')
  assert.match((await reply(400, { error: { message: 'zły model' } })).error, /zły model/)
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
  assert.deepEqual(await events(await api(post('/api/chat', hello))), [{ type: 'text', text: 'a: Cześć' }, { type: 'done' }])
})

test('serwer czyta ustawienia ze środowiska i nie pozwala ich zmieniać', async () => {
  const providers = [createGrok()]
  const chat = createChat({ providers, settings: createEnvSettings({ XAI_API_KEY: 'k', MELDBOT_MODEL: 'm' }, providers) })
  const { ready, providers: [{ fields }] } = chat.status()
  assert.equal(ready, true)
  assert.deepEqual(fields.map(({ value }) => value), ['', 'm', 'https://api.grok.com/v1'])
  assert.equal((await createApi({ chat })(post('/api/settings', { provider: 'grok', values: { apiKey: 'x' } }))).status, 404)
  assert.equal(createChat({ providers, settings: createEnvSettings({}, providers) }).status().ready, false)
})

test('rozłączenie przeglądarki przerywa zapytanie do modelu', async () => {
  const aborted = Promise.withResolvers()
  const api = setup({
    fetch: async (_url, { signal }) => {
      signal.addEventListener('abort', aborted.resolve)
      const first = 'data: {"type":"response.output_text.delta","delta":"a"}\n\n'
      return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(first)) }))
    },
  })
  const server = createServer(toMiddleware(api)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const client = new AbortController()
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(hello),
    signal: client.signal,
  })
  await response.body.getReader().read()
  client.abort()
  await aborted.promise
  server.closeAllConnections()
  server.close()
})
