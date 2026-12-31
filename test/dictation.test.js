import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { describeSettings } from '../core/catalog.js'
import { LIMITS } from '../core/dictation.js'
import { createBackend } from '../server/backend.js'
import { createApi, guard } from '../server/api.js'
import { openDictation, readEndpoint } from '../server/dictation.js'
import { plainVault } from '../server/settings.js'
import { dictationControl, drawWaveform, nextBar, voiceLevel } from '../src/lib/dictation.ts'
import { languageChoices, speaks } from '../src/lib/spokenLanguages.ts'
import { addSpoken, RATE, toWav } from '../src/lib/wav.ts'

const docs = () => {
  const saved = new Map()
  return { saved, readDoc: (name) => saved.get(name) && JSON.parse(saved.get(name)), writeDoc: (name, data) => void saved.set(name, JSON.stringify(data)) }
}
const sealed = { kind: 'system', seal: (text) => Buffer.from(text).toString('base64'), open: (text) => Buffer.from(text, 'base64').toString() }
const wav = Buffer.from(toWav(new Float32Array(1600).fill(0.25), RATE))
const speech = { data: wav.toString('base64') }

async function service(t, answer = (res) => res.writeHead(200, { 'content-type': 'application/json' }).end('{"text":" Dzień dobry. "}')) {
  const seen = []
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') return res.writeHead(404).end()
    const pieces = []
    for await (const piece of req) pieces.push(piece)
    const form = await new Response(Buffer.concat(pieces), { headers: { 'content-type': req.headers['content-type'] } }).formData()
    const file = form.get('file')
    seen.push({ method: req.method, url: req.url, headers: req.headers, fields: [...form.keys()], model: form.get('model'), language: form.get('language'), name: file.name, type: file.type, audio: Buffer.from(await file.arrayBuffer()) })
    answer(res)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return { seen, url: `http://127.0.0.1:${server.address().port}/v1` }
}

test('an address leads to the transcription endpoint, and a full one stays as it is', () => {
  for (const [given, expected] of [
    ['https://api.openai.com/v1', 'https://api.openai.com/v1/audio/transcriptions'],
    ['https://api.cohere.com/v2/', 'https://api.cohere.com/v2/audio/transcriptions'],
    ['https://api.groq.com/openai/v1', 'https://api.groq.com/openai/v1/audio/transcriptions'],
    [' http://100.81.1.2:8178 ', 'http://100.81.1.2:8178/v1/audio/transcriptions'],
    ['https://voice.example.com/listen?mode=fast#x', 'https://voice.example.com/listen?mode=fast'],
    ['http://localhost:9000/v1/audio/transcriptions', 'http://localhost:9000/v1/audio/transcriptions'],
    ['http://[fd7a:115c:a1e0::1]:80/v1', 'http://[fd7a:115c:a1e0::1]/v1/audio/transcriptions'],
    ['http://whisper:8000/v1', 'http://whisper:8000/v1/audio/transcriptions'],
    ['http://home.tail1234.ts.net/v1', 'http://home.tail1234.ts.net/v1/audio/transcriptions'],
  ]) assert.equal(readEndpoint(given), expected)
  for (const wrong of ['', undefined, 'api.example.com', 'ftp://example.com', 'https://me:secret@example.com/v1', `https://example.com/${'a'.repeat(LIMITS.url)}`]) {
    assert.throws(() => readEndpoint(wrong), /whole address/)
  }
  for (const open of ['http://example.com/v1', 'http://8.8.8.8/v1', 'http://169.254.169.254/v1']) assert.throws(() => readEndpoint(open), /Without HTTPS/)
})

test('a recording goes to the service as a WAV file, with the key, the model and the language', async (t) => {
  const { seen, url } = await service(t)
  const dictation = openDictation({ store: docs(), vault: sealed })
  dictation.save({ url, key: ' sk-voice ', model: 'cohere-transcribe-2.0', language: 'pl' })
  assert.deepEqual(await dictation.transcribe(speech), { text: 'Dzień dobry.' })
  const [{ headers, audio, ...rest }] = seen
  assert.deepEqual(rest, { method: 'POST', url: '/v1/audio/transcriptions', fields: ['file', 'model', 'language'], model: 'cohere-transcribe-2.0', language: 'pl', name: 'dictation.wav', type: 'audio/wav' })
  assert.equal(headers.authorization, 'Bearer sk-voice')
  assert.equal(headers.origin, undefined)
  assert.deepEqual(audio, wav)
})

test('a service without a key gets only what was set', async (t) => {
  const { seen, url } = await service(t, (res) => res.writeHead(200, { 'content-type': 'text/plain' }).end('Hello\u0007\n'))
  const dictation = openDictation({ store: docs() })
  dictation.save({ url })
  assert.deepEqual(await dictation.transcribe(speech), { text: 'Hello' })
  assert.deepEqual(seen[0].fields, ['file'])
  assert.equal(seen[0].headers.authorization, undefined)
})

test('the key stays on the server and does not follow to another address', () => {
  const store = docs()
  const dictation = openDictation({ store, vault: sealed })
  assert.deepEqual(dictation.show(), { url: '', model: '', language: '', key: false })
  assert.equal(dictation.save({ url: 'https://a.example/v1', key: 'sk-voice' }).key, true)
  assert.doesNotMatch(JSON.stringify(dictation.show()) + store.saved.get('dictation'), /sk-voice/)
  assert.equal(dictation.save({ url: 'https://a.example/v2', key: '', model: 'm' }).key, true)
  assert.equal(openDictation({ store, vault: sealed }).show().model, 'm')
  assert.equal(dictation.save({ url: 'https://b.example/v1', key: '' }).key, false)
  assert.equal(dictation.remove().url, '')
  assert.equal(dictation.ready(), false)
  assert.equal(openDictation({ store, vault: sealed }).ready(), false)
})

test('wrong settings and recordings are refused', async () => {
  const dictation = openDictation({ store: docs(), vault: sealed })
  const url = 'https://a.example/v1'
  await assert.rejects(dictation.transcribe(speech), { code: 'setup' })
  assert.throws(() => dictation.save({ url, language: 'Polish please' }), /language as a code/)
  assert.throws(() => dictation.save({ url, key: 'klucz ą' }), /API key/)
  assert.throws(() => dictation.save({ url, model: 'a\nb' }), { code: 'invalid' })
  assert.throws(() => openDictation({ store: docs() }).save({ url, key: 'k' }), /no safe place/)
  dictation.save({ url, language: 'pt-BR' })
  for (const data of [undefined, '', Buffer.from('OggS and more of it').toString('base64')]) await assert.rejects(dictation.transcribe({ data }), { code: 'invalid' })
  await assert.rejects(dictation.transcribe({ data: Buffer.alloc(LIMITS.audio + 1).toString('base64') }), /too long/)
})

test('a key sealed elsewhere is asked for again', async () => {
  const store = docs()
  openDictation({ store, vault: sealed }).save({ url: 'https://a.example/v1', key: 'k' })
  await assert.rejects(openDictation({ store, vault: plainVault }).transcribe(speech), /Enter it again/)
  await assert.rejects(openDictation({ store, vault: { ...sealed, open: () => { throw new Error() } } }).transcribe(speech), /Enter it again/)
})

test('every refusal of the service says what to do, without its own words', async () => {
  const against = (request) => {
    const dictation = openDictation({ store: docs(), request })
    dictation.save({ url: 'https://a.example/v1' })
    return dictation.transcribe(speech)
  }
  for (const [status, expected] of [[401, /refused access \(401\)/], [403, /lets this server in/], [404, /no speech recognition/], [413, /too long/], [429, /busy/], [503, /busy/], [400, /error 400/], [500, /error 500/]]) {
    await assert.rejects(against(async () => new Response('sk-secret', { status })), (error) => expected.test(error.message) && !/sk-secret/.test(error.message))
  }
  await assert.rejects(against(async () => { throw new TypeError('fetch failed') }), /not responding/)
  for (const body of ['<html>', '{"result":1}', 'null']) await assert.rejects(against(async () => new Response(body, { headers: { 'content-type': 'text/html' } })), /does not understand/)
})

test('a silent service does not hold the message field forever', async () => {
  const request = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  const dictation = openDictation({ store: docs(), request, patience: 20 })
  dictation.save({ url: 'https://a.example/v1' })
  const alive = setTimeout(() => {}, 5000)
  await assert.rejects(dictation.transcribe(speech), /not responding/)
  clearTimeout(alive)
})

test('devices set dictation up, use it and hear about the change', async (t) => {
  const { url } = await service(t)
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-dictation-'))
  const backend = createBackend({ folder, vault: plainVault, env: {} })
  t.after(() => {
    backend.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const post = async (name, body, door) => (await backend.api(new Request(`http://localhost/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), door)).json()
  const get = async (name) => (await backend.api(new Request(`http://localhost/api/${name}`))).json()
  const changes = []
  backend.hub.subscribe((event) => changes.push(event?.status))
  assert.equal((await get('status')).dictation, false)
  assert.equal((await post('dictation-save', { url, key: 'k' }, { safe: false })).code, 'forbidden')
  assert.deepEqual(await post('dictation-save', { url, model: 'm' }), { url: `${url}/audio/transcriptions`, model: 'm', language: '', key: false })
  assert.equal((await get('status')).dictation, true)
  assert.equal((await get('dictation')).model, 'm')
  assert.deepEqual(await post('transcribe', speech), { text: 'Dzień dobry.' })
  assert.equal((await post('dictation-models', { url, key: 'k' }, { safe: false })).code, 'forbidden')
  assert.deepEqual(await post('dictation-live', { id: 'dictation-1', seq: 0, data: '' }), { live: false })
  await post('dictation-remove', {})
  assert.equal((await get('status')).dictation, false)
  await new Promise(setImmediate)
  assert.ok(changes.includes(true))
  const without = createApi({ hub: backend.hub, chat: { status: () => ({}) } })
  assert.equal((await without(new Request('http://localhost/api/dictation'))).status, 404)
})

const preset = { MELDBOT_DICTATION_URL: 'http://100.64.0.1:8178/v1', MELDBOT_DICTATION_MODEL: 'cohere-transcribe-2.0', MELDBOT_DICTATION_LANGUAGE: 'pl' }

test('settings from .env are the default until someone changes or removes them', () => {
  const store = docs()
  const open = (env = preset) => openDictation({ store, vault: sealed, env })
  const filled = { url: 'http://100.64.0.1:8178/v1/audio/transcriptions', model: 'cohere-transcribe-2.0', language: 'pl', key: false }
  assert.deepEqual(open().show(), filled)
  assert.equal(open().ready(), true)
  assert.equal(store.saved.size, 0)
  open().save({ ...filled, key: '', language: 'en' })
  assert.equal(open().show().language, 'en')
  open().remove()
  assert.equal(open().ready(), false)
})

test('a key from .env goes only to the address it was given with', async (t) => {
  const { seen, url } = await service(t)
  const dictation = openDictation({ store: docs(), vault: sealed, env: { MELDBOT_DICTATION_URL: url, MELDBOT_DICTATION_KEY: 'sk-env' } })
  assert.equal(dictation.show().key, true)
  dictation.save({ url, model: 'm' })
  await dictation.transcribe(speech)
  assert.equal(seen[0].headers.authorization, 'Bearer sk-env')
  assert.equal(dictation.save({ url: 'https://b.example/v1' }).key, false)
})

test('wrong settings in .env do not stop the server', (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  assert.equal(openDictation({ store: docs(), env: { MELDBOT_DICTATION_URL: 'http://example.com/v1' } }).ready(), false)
  assert.equal(warn.mock.callCount(), 1)
})

test('a newly connected device gets the default dictation', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-dictation-'))
  const backend = createBackend({ folder, vault: plainVault, env: preset })
  t.after(() => {
    backend.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const api = guard(backend.api, { password: 'example-password', devices: backend.devices })
  const ask = async (name, code, body) => (await api(new Request(`http://localhost/api/${name}`, {
    headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json' }, ...(body && { method: 'POST', body: JSON.stringify(body) }),
  }))).json()
  const { token } = await ask('device-connect', 'example-password', { name: 'Phone' })
  assert.equal((await ask('status', token)).dictation, true)
  assert.equal((await ask('dictation', token)).model, 'cohere-transcribe-2.0')
})

test('agents hear only whether dictation is set', () => {
  const [found] = describeSettings({ status: { agents: {}, providers: [], shared: { skills: [] } }, facts: { dictation: true }, accounts: {} }).filter(({ name }) => name === 'Dictation')
  assert.equal(found.value, 'service: set')
})

const listed = (data) => async () => Response.json({ object: 'list', data })
const opened = (request, model = 'tiny') => {
  const dictation = openDictation({ store: docs(), vault: sealed, request, listPatience: 20 })
  dictation.save({ url: 'https://a.example/v1', key: 'sk-voice', model, language: 'pl' })
  return dictation
}

test('models come from the list of the service, speech ones first and other kinds left out', async () => {
  const seen = []
  const dictation = opened(async (url, { headers }) => {
    seen.push([url, headers.authorization])
    return Response.json({ data: [
      { id: 'gpt-5' }, { id: 'whisper-1' }, { id: 'tinyasr', task: 'automatic-speech-recognition', streaming: true, languages: ['pl', 'en', 'pl', 'not a code', 7] },
      { id: 'piper', task: 'text-to-speech' }, { id: 'whisper-1' }, { id: 'a\nb' }, { id: '' }, { id: 7 }, null, { id: 'x'.repeat(LIMITS.model + 1) },
    ] })
  })
  assert.deepEqual(await dictation.models({ url: 'https://a.example/v1' }), { models: [
    { id: 'whisper-1', live: false }, { id: 'tinyasr', live: true, languages: ['pl', 'en'] }, { id: 'gpt-5', live: false },
  ] })
  await dictation.models({ url: 'https://a.example/v1/audio/transcriptions', key: 'sk-new' })
  await dictation.models({ url: 'https://b.example/v1' })
  assert.deepEqual(seen, [
    ['https://a.example/v1/models', 'Bearer sk-voice'],
    ['https://a.example/v1/models', 'Bearer sk-new'],
    ['https://b.example/v1/models', undefined],
  ])
})

test('languages to pick from follow the model, and a region counts as its language', () => {
  assert.deepEqual(languageChoices(['pl', 'en', 'xx']), [{ value: 'en', label: 'English (en)' }, { value: 'pl', label: 'Polski (pl)' }, { value: 'xx', label: 'xx' }])
  assert.ok(languageChoices(undefined).length > 50)
  assert.deepEqual([speaks(['pt'], 'pt-BR'), speaks(['pl'], 'de'), speaks(undefined, 'de'), speaks(['pl'], '')], [true, false, true, true])
})

test('other shapes of the list are understood, and no list is not an error', async () => {
  const url = 'https://a.example/v1'
  const ids = async (response) => (await opened(async () => response).models({ url })).models.map(({ id }) => id)
  assert.deepEqual(await ids(Response.json(['whisper-1'])), ['whisper-1'])
  assert.deepEqual(await ids(Response.json({ models: [{ name: 'transcribe-2' }] })), ['transcribe-2'])
  for (const none of [new Response('<html>'), Response.json(null), Response.json({ data: {} }), new Response('', { status: 404 }), new Response('', { status: 405 })]) assert.deepEqual(await ids(none), [])
  assert.deepEqual(await opened(() => assert.fail('asked')).models({ url: 'https://a.example/listen' }), { models: [] })
})

test('a list that fails says why', async () => {
  const url = 'https://a.example/v1'
  for (const [status, expected] of [[401, /refused access \(401\)/], [429, /busy/], [500, /did not give its list of models \(500\)/]]) {
    await assert.rejects(opened(async () => new Response('', { status })).models({ url }), expected)
  }
  await assert.rejects(opened(async () => { throw new TypeError('fetch failed') }).models({ url }), /not responding/)
  await assert.rejects(opened(listed([])).models({ url: 'http://example.com/v1' }), /Without HTTPS/)
  const alive = setTimeout(() => {}, 5000)
  await assert.rejects(opened((_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))).models({ url }), /not responding/)
  clearTimeout(alive)
})

const piece = { id: 'dictation-1', seq: 0, data: Buffer.alloc(8, 1).toString('base64') }

test('live sound reaches a model that streams, piece by piece', async () => {
  const seen = []
  let lists = 0
  const dictation = opened(async (url, options) => {
    if (url.endsWith('/models')) {
      lists++
      return Response.json({ data: [{ id: 'tiny', streaming: true }] })
    }
    seen.push([url, options.method, options.headers.authorization, options.body.length])
    return Response.json({ text: ' Dzień dobry ' })
  })
  assert.deepEqual(await dictation.live(piece), { live: true, text: 'Dzień dobry' })
  await dictation.live({ id: 'dictation-1', seq: 1, end: true })
  const live = 'https://a.example/v1/audio/transcriptions/live?id=dictation-1'
  assert.deepEqual(seen, [
    [`${live}&seq=0&model=tiny&language=pl`, 'POST', 'Bearer sk-voice', 8],
    [`${live}&seq=1&model=tiny&language=pl&end=1`, 'POST', 'Bearer sk-voice', 0],
  ])
  assert.equal(lists, 1)
})

test('without live support nothing is sent, and a failure ends only the preview', async () => {
  const quiet = (data) => async (url) => (url.endsWith('/models') ? Response.json({ data }) : assert.fail('sent'))
  assert.deepEqual(await opened(quiet([{ id: 'tiny' }])).live(piece), { live: false })
  assert.deepEqual(await opened(quiet([{ id: 'tiny', streaming: true }]), '').live(piece), { live: false })
  assert.deepEqual(await openDictation({ store: docs() }).live(piece), { live: false })
  const broken = (answer) => opened(async (url) => (url.endsWith('/models') ? Response.json({ data: [{ id: 'tiny', streaming: true }] }) : answer()))
  for (const answer of [() => new Response('', { status: 404 }), () => new Response('<html>', { headers: { 'content-type': 'text/html' } }), () => { throw new TypeError('fetch failed') }]) assert.deepEqual(await broken(answer).live(piece), { live: false })
  for (const wrong of [{ ...piece, id: '../x' }, { ...piece, seq: -1 }, { ...piece, seq: '0' }, { ...piece, data: 'AAAA' }]) await assert.rejects(opened(quiet([])).live(wrong), { code: 'invalid' })
})

test('a list that failed is asked for again with the next dictation', async () => {
  let down = true
  const dictation = opened(async (url) => {
    if (down) throw new TypeError('fetch failed')
    return url.endsWith('/models') ? Response.json({ data: [{ id: 'tiny', streaming: true }] }) : Response.json({ text: 'ok' })
  })
  assert.deepEqual(await dictation.live(piece), { live: false })
  down = false
  assert.deepEqual(await dictation.live(piece), { live: true, text: 'ok' })
})

test('sound becomes a WAV file, and words join the draft', () => {
  const file = new DataView(toWav(new Float32Array([0, 1, -1, 2]), RATE))
  assert.equal(file.byteLength, 52)
  assert.equal(file.getUint32(4, true), 44)
  assert.equal(file.getUint32(24, true), 16_000)
  assert.equal(file.getUint32(40, true), 8)
  assert.deepEqual([0, 1, 2, 3].map((index) => file.getInt16(44 + index * 2, true)), [0, 32767, -32768, 32767])
  assert.deepEqual([addSpoken('', 'a'), addSpoken('a', 'b'), addSpoken('a\n', 'b')], ['a', 'a b', 'a\nb'])
})

test('microphone levels track speech equally for browser and phone samples', () => {
  assert.equal(voiceLevel(new Float32Array()), 0)
  assert.equal(voiceLevel(new Int16Array(1024)), 0)
  const quiet = voiceLevel(new Float32Array([0.015625, -0.015625]))
  assert.ok(quiet > 0 && quiet < voiceLevel(new Float32Array([0.1, -0.1])))
  assert.equal(quiet, voiceLevel(new Int16Array([512, -512])))
  assert.equal(voiceLevel(new Int16Array([-32768])), 1)
})

test('Send stops once and submits once only after speech was recognized', () => {
  const session = dictationControl()
  let stops = 0
  session.listen(() => stops++)
  session.stop(true)
  session.stop(true)
  session.stop()
  assert.equal(stops, 1)
  assert.equal(session.complete(true), true)
  assert.equal(session.complete(true), false)
})

test('empty speech, failure and manual Stop leave the draft unsent', () => {
  const session = dictationControl()
  session.listen(() => {})
  session.stop(true)
  assert.equal(session.complete(false), false)
  session.listen(() => {})
  session.stop()
  session.stop(true)
  assert.equal(session.complete(true), false)
  session.listen(() => {})
  assert.equal(session.complete(true), false)
})

test('sound waves are redrawn on one canvas, with the newest sound at the right edge', () => {
  let shapes = []
  const context = {
    clearRect: () => { shapes = [] },
    beginPath() {},
    roundRect: (left, top, width, height) => shapes.push({ left, top, width, height }),
    fill() {},
  }
  for (let frame = 0; frame < 100; frame++) drawWaveform(context, [0.5, 0, 1], 90, 26)
  assert.equal(shapes.length, 23)
  assert.deepEqual(shapes[0], { left: 88, top: 0, width: 2, height: 26 })
  assert.deepEqual(shapes[1], { left: 84, top: 12, width: 2, height: 2 })
  assert.ok(shapes[2].height > 2 && shapes[2].height < 13)
  assert.deepEqual(shapes.at(-1), { left: 0, top: 12, width: 2, height: 2 })
})

test('sound waves glide by whole pixels and fall gently after a loud moment', () => {
  const lefts = []
  const context = { clearRect() {}, beginPath() {}, fill() {}, roundRect: (left) => lefts.push(left) }
  for (const entered of [0, 0.3, 0.6, 1]) {
    lefts.length = 0
    drawWaveform(context, [1], 40, 24, entered, 2)
    assert.equal(lefts[0], 38 + Math.round((1 - entered) * 8) / 2)
  }
  const bars = [1]
  for (let step = 0; step < 4; step++) bars.push(nextBar(bars, 0))
  assert.ok(bars.every((bar, index) => index === 0 || (bar > 0 && bar < bars[index - 1])))
  assert.equal(nextBar(bars, 0.9), 0.9)
})
