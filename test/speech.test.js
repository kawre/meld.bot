import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { describeSettings } from '../core/catalog.js'
import { SPEECH } from '../core/dictation.js'
import { createApi } from '../server/api.js'
import { openDictation } from '../server/dictation.js'
import { openSpeech } from '../server/speech.js'
import { createReader, passages, speakable } from '../src/lib/speech.ts'

const docs = () => {
  const saved = new Map()
  return { saved, readDoc: (name) => saved.get(name) && JSON.parse(saved.get(name)), writeDoc: (name, data) => void saved.set(name, JSON.stringify(data)) }
}
const sealed = { kind: 'system', seal: (text) => Buffer.from(text).toString('base64'), open: (text) => Buffer.from(text, 'base64').toString() }
const sound = (res) => res.writeHead(200, { 'content-type': 'audio/mpeg' }).end('mp3!')

async function service(t, answer = sound) {
  const seen = []
  const server = createServer(async (req, res) => {
    const pieces = []
    for await (const piece of req) pieces.push(piece)
    seen.push({ url: req.url, key: req.headers.authorization, body: JSON.parse(Buffer.concat(pieces)) })
    answer(res)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return { seen, url: `http://127.0.0.1:${server.address().port}/v1` }
}

function open(options = {}) {
  const store = docs()
  const dictation = openDictation({ store, vault: sealed })
  return { store, dictation, speech: openSpeech({ store, vault: sealed, dictation, ...options }) }
}

test('a dictation service in a private network also reads aloud, without any settings', async (t) => {
  const { seen, url } = await service(t)
  const { dictation, speech } = open()
  assert.equal(speech.ready(), false)
  assert.deepEqual(await speech.speak({ text: 'Hi' }), {})
  dictation.save({ url, key: 'sk-voice' })
  assert.equal(speech.ready(), true)
  assert.deepEqual(await speech.speak({ text: ' Hi ' }), { data: Buffer.from('mp3!').toString('base64'), type: 'audio/mpeg' })
  assert.deepEqual(seen, [{ url: '/v1/audio/speech', key: 'Bearer sk-voice', body: { input: 'Hi', response_format: 'mp3' } }])
})

test('replies do not go to a public dictation service until the user decides', async () => {
  let asked = 0
  const { dictation, speech } = open({ request: async () => { asked++; return new Response('x', { headers: { 'content-type': 'audio/mpeg' } }) } })
  dictation.save({ url: 'https://api.openai.com/v1' })
  assert.equal(speech.ready(), false)
  assert.deepEqual(await speech.speak({ text: 'Hi' }), {})
  assert.equal(asked, 0)
  assert.equal(speech.save({ url: '', model: 'tts-1', voice: 'alloy' }).on, true)
  await speech.speak({ text: 'Hi' })
  assert.equal(asked, 1)
})

test('a dictation service that cannot speak leaves reading to the device', async (t) => {
  const { seen, url } = await service(t, (res) => res.writeHead(404).end())
  const { dictation, speech } = open()
  dictation.save({ url })
  assert.deepEqual(await speech.speak({ text: 'Hi' }), {})
  assert.equal(speech.ready(), false)
  await speech.speak({ text: 'Hi' })
  assert.equal(seen.length, 1)
})

test('a passing failure leaves this message to the device, and the next one tries again', async (t) => {
  const { url } = await service(t, (res) => res.writeHead(503).end())
  const { dictation, speech } = open()
  dictation.save({ url })
  assert.deepEqual(await speech.speak({ text: 'Hi' }), {})
  assert.equal(speech.ready(), true)
})

test('a chosen service gets the model and the voice, and its errors are shown', async (t) => {
  let status = 200
  const { seen, url } = await service(t, (res) => (status === 200 ? sound(res) : res.writeHead(status).end()))
  const { speech, store } = open()
  const shown = speech.save({ url, key: 'sk-read', model: 'tts-1', voice: 'ola' })
  assert.deepEqual(shown, { on: true, shared: '', url: `${url}/audio/speech`, model: 'tts-1', voice: 'ola', key: true })
  assert.doesNotMatch(store.saved.get('speech'), /sk-read/)
  await speech.speak({ text: 'Hi' })
  assert.deepEqual(seen[0], { url: '/v1/audio/speech', key: 'Bearer sk-read', body: { input: 'Hi', response_format: 'mp3', model: 'tts-1', voice: 'ola' } })
  for (const [code, says] of [[401, /refused access/], [404, /Nothing reads aloud/], [429, /busy/], [500, /error 500/]]) {
    status = code
    await assert.rejects(speech.speak({ text: 'Hi' }), says)
  }
  assert.equal(speech.ready(), true)
})

test('a page instead of sound, silence and wrong text are refused', async (t) => {
  const { url } = await service(t, (res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<p>'))
  const { speech } = open({ patience: 200 })
  speech.save({ url })
  await assert.rejects(speech.speak({ text: 'Hi' }), /does not understand/)
  const slow = await service(t, () => {})
  speech.save({ url: slow.url })
  await assert.rejects(speech.speak({ text: 'Hi' }), /not responding/)
  for (const text of ['', '  ', undefined, 5, 'a'.repeat(SPEECH.text + 1)]) await assert.rejects(speech.speak({ text }), /Invalid data/)
  assert.throws(() => speech.save({ url: '' }), /whole address/)
  assert.throws(() => speech.save({ url: 'http://example.com/v1' }), /Without HTTPS/)
})

test('a key stays with the address it was given for', async () => {
  const keys = []
  const { dictation, speech } = open({ request: async (_url, { headers }) => { keys.push(headers.authorization); return new Response('x', { headers: { 'content-type': 'audio/mpeg' } }) } })
  dictation.save({ url: 'https://one.example.com/v1', key: 'sk-hear' })
  speech.save({ url: '', key: 'sk-read' })
  await speech.speak({ text: 'Hi' })
  dictation.save({ url: 'https://two.example.com/v1' })
  await speech.speak({ text: 'Hi' })
  speech.save({ url: 'https://three.example.com/v1' })
  await speech.speak({ text: 'Hi' })
  assert.deepEqual(keys, ['Bearer sk-read', undefined, undefined])
})

test('the voice of the device can be chosen despite the service', async (t) => {
  const { url } = await service(t)
  const { dictation, speech } = open()
  dictation.save({ url })
  assert.equal(speech.remove().on, false)
  assert.deepEqual(await speech.speak({ text: 'Hi' }), {})
  assert.equal(speech.save({ url: '' }).on, true)
})

test('voices and speech models come from the lists of the service', async () => {
  const asked = []
  const answers = {
    '/v1/audio/voices': { voices: ['ola', 'mikolai', { id: 'af_sky', name: 'Sky' }, { voice_id: 'v1', name: 'Rachel' }, 'ola', ' bad', '', 7, null, 'x'.repeat(SPEECH.voice + 1)] },
    '/v1/models': { data: [{ id: 'piper', task: 'text-to-speech' }, { id: 'tinyasr', task: 'automatic-speech-recognition' }, { id: 'tts-1' }, { id: 'gpt-6' }, { id: 'whisper-1' }] },
  }
  const { dictation, speech } = open({ request: async (url, { headers }) => { asked.push([url, headers.authorization]); return Response.json(answers[new URL(url).pathname]) } })
  const expected = {
    voices: [{ id: 'ola', name: 'ola' }, { id: 'mikolai', name: 'mikolai' }, { id: 'af_sky', name: 'Sky' }, { id: 'v1', name: 'Rachel' }],
    models: ['piper', 'tts-1'],
  }
  await assert.rejects(speech.voices({ url: '' }), /whole address/)
  dictation.save({ url: 'https://one.example.com/v1', key: 'sk-hear' })
  assert.deepEqual(await speech.voices({ url: '' }), expected)
  assert.deepEqual(await speech.voices({ url: 'https://two.example.com/v1' }), expected)
  assert.deepEqual(await speech.voices({ url: 'https://two.example.com/v1/audio/speech', key: 'sk-new' }), expected)
  assert.deepEqual(await speech.voices({ url: 'https://two.example.com/say' }), { voices: [], models: [] })
  assert.deepEqual(asked, [
    ['https://one.example.com/v1/audio/voices', 'Bearer sk-hear'], ['https://one.example.com/v1/models', 'Bearer sk-hear'],
    ['https://two.example.com/v1/audio/voices', undefined], ['https://two.example.com/v1/models', undefined],
    ['https://two.example.com/v1/audio/voices', 'Bearer sk-new'], ['https://two.example.com/v1/models', 'Bearer sk-new'],
  ])
})

test('a list of voices that does not load says why, and one that is not there is empty', async () => {
  let answer
  const { speech } = open({ listPatience: 20, request: async (url, options) => (url.endsWith('/models') ? new Response('', { status: 500 }) : answer(options)) })
  const url = 'https://a.example.com/v1'
  for (const [status, says] of [[401, /refused access \(401\)/], [429, /busy/], [500, /did not give its list of voices \(500\)/]]) {
    answer = () => new Response('', { status })
    await assert.rejects(speech.voices({ url }), says)
  }
  answer = () => { throw new TypeError('fetch failed') }
  await assert.rejects(speech.voices({ url }), /not responding/)
  const alive = setTimeout(() => {}, 5000)
  answer = ({ signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  await assert.rejects(speech.voices({ url }), /not responding/)
  clearTimeout(alive)
  for (const quiet of [() => new Response('', { status: 404 }), () => new Response('<p>'), () => Response.json({})]) {
    answer = quiet
    assert.deepEqual(await speech.voices({ url }), { voices: [], models: [] })
  }
  answer = () => Response.json(['ola'])
  assert.deepEqual(await speech.voices({ url }), { voices: [{ id: 'ola', name: 'ola' }], models: [] })
})

test('a sample uses the settings on the screen and leaves the saved ones alone', async (t) => {
  const { seen, url } = await service(t)
  const { speech } = open()
  speech.save({ url, key: 'sk-read', voice: 'wilga' })
  assert.deepEqual(await speech.sample({ text: 'Hi', url, voice: 'mikolai', model: '' }), { data: Buffer.from('mp3!').toString('base64'), type: 'audio/mpeg' })
  assert.equal(speech.show().voice, 'wilga')
  await speech.speak({ text: 'Hi' })
  assert.deepEqual(seen.map(({ key, body }) => [key, body.voice]), [['Bearer sk-read', 'mikolai'], ['Bearer sk-read', 'wilga']])
  const other = await service(t, (res) => res.writeHead(503).end())
  await assert.rejects(speech.sample({ text: 'Hi', url: other.url }), /busy/)
  assert.equal(other.seen[0].key, undefined, 'a key is not sent to another address')
  await assert.rejects(speech.sample({ text: ' ', url }), /Invalid data/)
})

test('voices and samples are commands of the server, and a new key needs a safe network', async (t) => {
  const { url } = await service(t)
  const { speech } = open()
  const api = createApi({ hub: { refresh() {} }, chat: { status: () => ({}) }, speech })
  const post = async (name, body, door) => (await api(new Request(`http://localhost/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), door)).json()
  assert.equal((await post('speech-sample', { text: 'Hi', url, voice: 'ola' })).type, 'audio/mpeg')
  assert.deepEqual(await post('speech-voices', { url: `${url}/say` }), { voices: [], models: [] })
  for (const name of ['speech-voices', 'speech-sample']) assert.equal((await post(name, { text: 'Hi', url, key: 'k' }, { safe: false })).code, 'forbidden')
})

test('agents hear only whether a speech service is set', () => {
  const [found] = describeSettings({ status: { agents: {}, providers: [], shared: { skills: [] } }, facts: { speech: true }, accounts: {} }).filter(({ name }) => name === 'Reading aloud')
  assert.equal(found.value, 'service: set')
})

test('a message sounds like prose, without its marks', () => {
  for (const [given, expected] of [
    ['## Plan **for today**', 'Plan for today.'],
    ['Use `npm run dev` and *then* __wait__, ~~never~~.', 'Use npm run dev and then wait, never.'],
    ['See [the docs](https://example.com/a_(b)) or https://www.github.com/kawre/x?y=1.', 'See the docs or github.com.'],
    ['![A cat](https://x.y/z.png)', 'A cat'],
    ['- one\n- [x] two!\n3. three', 'one.\ntwo!\n3. three.'],
    ['> quoted\n\n---\n\nend', 'quoted\nend'],
    ['Run:\n```sh\nrm **x**\n```\nDone 🎉', 'Run:\nDone'],
    ['```js\nlet a = 1\n```', 'let a = 1'],
    ['| Name | Price |\n|---|:-:|\n| Tea | 5 |', 'Name, Price.\nTea, 5.'],
    ['snake_case_name and 2 * 3 * 4', 'snake_case_name and 2 * 3 * 4'],
    ['a<br>b &amp; c \\*d\\*[^1]', 'a b & c *d*'],
    ['***both*** 👨‍👩‍👧 🇵🇱', 'both'],
    ['```\nunclosed', 'unclosed'],
    ['🎉', ''],
  ]) assert.equal(speakable(given), expected, given)
})

test('a long reply is cut between sentences and loses nothing', () => {
  const text = `${'First sentence here. '.repeat(30).trim()}\nSecond line.`
  const parts = passages(text, 100)
  assert.ok(parts.every((part) => part.length <= 100 && /\.$/.test(part)))
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' '))
  assert.deepEqual(passages('a'.repeat(250), 100).map(({ length }) => length), [100, 100, 50])
  assert.ok(passages('🎉'.repeat(120), 99).every((part) => part.isWellFormed()))
  assert.deepEqual(passages(''), [])
})

const tick = () => new Promise((resolve) => setTimeout(resolve, 5))
function fakePlayer() {
  const log = []
  let end
  const run = (kind) => (what, signal, onStart) => new Promise((resolve) => {
    log.push([kind, what.data ?? what])
    end = resolve
    signal.addEventListener('abort', () => { log.push(['stopped']); resolve() }, { once: true })
    onStart()
  })
  return { log, end: () => end(), play: run('play'), say: run('say') }
}

test('only one message is read at a time', async () => {
  const reader = createReader()
  const player = fakePlayer()
  void reader.start('a', 'One', player)
  assert.deepEqual(player.log, [['say', 'One']], 'a voice starts inside the tap')
  void reader.start('b', 'Two', player)
  await tick()
  assert.deepEqual(player.log, [['say', 'One'], ['stopped'], ['say', 'Two']])
  assert.deepEqual(reader.read(), { id: 'b', state: 'playing' })
  player.end()
  await tick()
  assert.equal(reader.read(), null)
})

test('stopping while the sound is on its way plays nothing', async () => {
  const reader = createReader()
  const player = fakePlayer()
  let bring
  void reader.start('a', 'One', player, () => new Promise((resolve) => { bring = resolve }))
  assert.equal(reader.read().state, 'loading')
  reader.stop()
  bring({ data: 'x', type: 'audio/mpeg' })
  await tick()
  assert.deepEqual(player.log, [])
  assert.equal(reader.read(), null)
})

test('the next piece is loaded while the first one plays, and without a service the device goes on', async () => {
  const reader = createReader()
  const player = fakePlayer()
  const text = `${'a'.repeat(300)}.\n${'b'.repeat(300)}.`
  const asked = []
  void reader.start('a', text, player, async (part) => { asked.push(part[0]); return part[0] === 'a' ? { data: 'A', type: 'audio/mpeg' } : null })
  await tick()
  assert.deepEqual(asked, ['a', 'b'])
  player.end()
  await tick()
  assert.deepEqual(player.log.map(([kind]) => kind), ['play', 'say'])
  reader.stop()
})

test('a failure is shown with its message until the next try', async () => {
  const reader = createReader()
  const player = fakePlayer()
  await reader.start('a', 'One', player, async () => { throw new Error('Busy.') })
  assert.deepEqual(reader.read(), { id: 'a', state: 'failed', problem: 'Busy.' })
  await reader.start('a', '🎉', player)
  assert.equal(reader.read().state, 'failed')
  void reader.start('a', 'One', player)
  assert.equal(reader.read().state, 'playing')
})
