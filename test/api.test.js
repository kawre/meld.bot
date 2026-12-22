import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createApi, toMiddleware } from '../server/api.js'

const config = { apiKey: 'xai-tajny', baseUrl: 'https://api.example/v1', model: 'grok-test' }
const post = (path, body, headers = {}, host = 'localhost') =>
  new Request(`http://${host}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
const hello = { messages: [{ role: 'user', text: 'Cześć' }] }

test('wybiera profil agenta i używa Meldbota dla starszych rozmów lub nieznanej roli', async () => {
  let instructions
  const api = createApi({
    getConfig: () => config,
    fetch: async (_, init) => {
      instructions = JSON.parse(init.body).instructions
      return new Response('ok')
    },
  })
  for (const [agent, expected] of [
    ['byte', /Byte.*programować/], ['luna', /Luna.*redagować/], ['atlas', /Atlas.*planować/],
    ['meldbot', /Meldbotem/], [undefined, /Meldbotem/], ['constructor', /Meldbotem/],
  ]) {
    const response = await api(post('/api/chat', { ...hello, agent }))
    assert.equal(await response.text(), 'ok')
    assert.match(instructions, expected)
  }
})

test('przekazuje rozmowę do modelu i strumień z powrotem', async () => {
  let sent
  const api = createApi({
    getConfig: () => config,
    fetch: async (url, init) => {
      sent = { url, headers: init.headers, body: JSON.parse(init.body) }
      return new Response('data: {"type":"response.completed"}\n\n')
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
  assert.equal(await response.text(), 'data: {"type":"response.completed"}\n\n')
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

test('bez hasła działa tylko na localhost, z hasłem wymaga go wszędzie', async () => {
  const status = (host, headers) => new Request(`http://${host}/api/status`, { headers })
  const open = createApi({ getConfig: () => config })
  assert.equal((await open(status('localhost'))).status, 200)
  assert.equal((await open(status('czat.example.com'))).status, 403)

  const locked = createApi({ getConfig: () => config, password: 'zażółć gęślą jaźń' })
  assert.equal((await locked(status('localhost'))).status, 401)
  assert.equal((await locked(status('localhost', { authorization: 'Bearer zle' }))).status, 401)
  const good = { authorization: `Bearer ${encodeURIComponent('zażółć gęślą jaźń')}` }
  assert.equal((await locked(status('czat.example.com', good))).status, 200)
  assert.equal((await locked(post('/api/chat', hello))).status, 401)
})

test('odrzuca żądania, które obca strona wyśle bez CORS', async () => {
  const api = createApi({ getConfig: () => config, fetch: () => assert.fail() })
  assert.equal((await api(post('/api/chat', hello, { 'content-type': 'text/plain' }))).status, 415)
})

test('tłumaczy błędy modelu', async () => {
  const reply = async (status, body) => {
    const api = createApi({ getConfig: () => config, fetch: async () => Response.json(body, { status }) })
    return (await api(post('/api/chat', hello))).json()
  }
  // Dokładny kształt odpowiedzi api.grok.com na zły klucz.
  assert.equal((await reply(400, { code: 'invalid-argument', error: 'Incorrect API key provided. You can obtain…' })).code, 'setup')
  assert.equal((await reply(429, {})).code, 'limit')
  assert.match((await reply(400, { error: { message: 'zły model' } })).error, /zły model/)
})

test('ustawienia nie zwracają klucza ani nie wysyłają go do innego dostawcy', async () => {
  let current = config
  const api = createApi({ getConfig: () => current, saveConfig: (next) => (current = next) })
  const moved = await api(post('/api/settings', { baseUrl: 'https://inny.example/v1', model: 'x' }))
  assert.equal(moved.status, 400)
  assert.equal((await api(post('/api/settings', { apiKey: 'k', baseUrl: 'http://inny.example/v1' }))).status, 400)

  const kept = await api(post('/api/settings', { baseUrl: 'https://api.example/v1/', model: 'nowy' }))
  assert.ok(!(await kept.text()).includes('xai-tajny'))
  assert.deepEqual(current, { ...config, model: 'nowy' })
})

test('serwer nie pozwala zmieniać ustawień', async () => {
  const api = createApi({ getConfig: () => config })
  assert.equal((await api(post('/api/settings', { apiKey: 'k' }))).status, 404)
})

test('rozłączenie przeglądarki przerywa zapytanie do modelu', async () => {
  const aborted = Promise.withResolvers()
  const api = createApi({
    getConfig: () => config,
    fetch: async (_url, { signal }) => {
      signal.addEventListener('abort', aborted.resolve)
      return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('data: {}\n\n')) }))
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
