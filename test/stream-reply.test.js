import assert from 'node:assert/strict'
import { test } from 'node:test'
import { streamReply } from '../src/lib/api.ts'

const ask = (signal, accepted) =>
  streamReply('chat', 'luna', [{ role: 'user', text: 'Hej', delivery: 'received' }], false, signal, accepted)
const sse = (body) => new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })

test('potwierdzenie pojawia się po otwarciu strumienia, przed pierwszym słowem', async (t) => {
  const request = Promise.withResolvers()
  const accepted = Promise.withResolvers()
  const encoder = new TextEncoder()
  let stream
  let confirmations = 0
  t.mock.method(globalThis, 'fetch', (_, init) => {
    const { agent, messages } = JSON.parse(init.body)
    assert.equal(agent, 'luna')
    assert.deepEqual(messages, [{ role: 'user', text: 'Hej' }])
    return request.promise
  })
  const reply = ask(new AbortController().signal, () => {
    confirmations++
    accepted.resolve()
  })
  const first = reply.next()
  assert.equal(confirmations, 0)
  request.resolve(sse(new ReadableStream({ start(controller) { stream = controller } })))
  await accepted.promise
  assert.equal(confirmations, 1)
  stream.enqueue(encoder.encode('data: {"type":"te'))
  stream.enqueue(encoder.encode('xt","text":"Cześć"}\n\ndata: {"type":"done"}\n\n'))
  assert.deepEqual(await first, { done: false, value: { type: 'text', text: 'Cześć' } })
  assert.equal((await reply.next()).done, true)
  assert.equal(confirmations, 1)
})

test('błąd HTTP, nieprawidłowa odpowiedź i anulowanie przed odbiorem nie potwierdzają doręczenia', async (t) => {
  let response
  t.mock.method(globalThis, 'fetch', async () => response)
  const controller = new AbortController()
  const next = () => ask(controller.signal, () => assert.fail('Nieoczekiwane potwierdzenie')).next()
  response = Response.json({ code: 'limit', error: 'Limit' }, { status: 429 })
  await assert.rejects(next(), { code: 'limit' })
  response = new Response('<html></html>')
  await assert.rejects(next(), { code: 'network' })
  response = sse('data: {"type":"done"}\n\n')
  controller.abort()
  assert.equal((await next()).done, true)
})
