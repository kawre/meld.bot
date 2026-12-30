import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createControl, reach } from '../core/control.js'
import { EDITOR } from '../core/flow.js'
import { createHub } from '../core/hub.js'
import { createRecall } from '../core/recall.js'
import { createApi } from '../server/api.js'
import { analyzeContext } from '../src/lib/context.ts'
import { openMirror } from '../src/lib/mirror.ts'
import { jobIn } from '../src/lib/models.ts'

const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
const OWN = { provider: 'b', model: 'b2', effort: 'high' }
const fields = [{ name: 'model', type: 'select' }, { name: 'effort', type: 'select', default: 'low', options: ['low', 'medium', 'high'] }]

function serve(t, { act = () => 'Done.', saved = [], limits, flows, think = false } = {}) {
  const rows = new Map(saved.map((chat, at) => [chat.id, { id: chat.id, rev: at + 1, removed: null, chat }]))
  const recaps = new Map()
  const store = {
    id: 'base', readChats: () => structuredClone([...rows.values()]), writeChat: (row) => void rows.set(row.id, structuredClone(row)),
    readDoc() {}, writeDoc() {}, close() {}, readRecap: (id) => recaps.get(id), writeRecap: (id, recap) => void recaps.set(id, recap),
  }
  const asked = []
  const provider = (id) => ({
    id, label: id.toUpperCase(), fields,
    async reply(request, { model, effort }) {
      const seen = { by: [id, model, effort, request.think], profile: request.profile, texts: request.messages.map(({ text }) => text) }
      asked.push(seen)
      return (async function* () { yield await act(seen) })()
    },
  })
  let state = { provider: 'a', values: { a: { model: 'a1' }, b: { model: 'b1' } }, agents: { meldbot: { provider: 'a', model: 'a2', think, notes: '' } } }
  const settings = { load: () => state, save: (next) => void (state = next) }
  const chat = createChat({ providers: [provider('a'), provider('b')], settings, flows: { open() {} } })
  const recall = limits && createRecall({ store, chat: () => chat, read: (id) => hub.look(id), limits })
  let ids = 0
  const hub = createHub({ chat, store, asks: createAsks(), recall, flows, newId: () => `s${++ids}` })
  t.after(() => hub.close())
  const settled = async () => {
    do await pause()
    while (hub.working)
  }
  const say = async (id, text, more) => {
    hub.send({ chat: id, message: { id: `m-${text.split(' ')[0]}`, text }, ...more })
    await settled()
  }
  return { hub, chat, asked, settled, say, recaps, main: () => hub.snapshot().chats.find(({ main }) => main) }
}

test('a chat without a model of its own follows the settings, and one with its own keeps to it', async (t) => {
  const { hub, chat, asked, say } = serve(t, { think: true })
  await say('one', 'first')
  await say('two', 'second', { job: OWN })
  assert.deepEqual(asked.map(({ by }) => by), [['a', 'a2', 'low', true], ['b', 'b2', 'high', false]])
  assert.deepEqual([hub.look('one').job, hub.look('two').job], [undefined, OWN])

  chat.assign({ meldbot: { provider: 'b', model: 'b9' } })
  await say('one', 'third')
  await say('two', 'fourth')
  assert.deepEqual(asked.slice(2).map(({ by }) => by.slice(0, 3)), [['b', 'b9', 'low'], ['b', 'b2', 'high']])
})

test('a model changed in the middle of a chat gets the whole history, and null brings back the settings', async (t) => {
  const { hub, asked, say } = serve(t)
  await say('c', 'one')
  hub.pickModel({ chat: 'c', job: { provider: 'b', model: 'b2' } })
  await say('c', 'two')
  hub.pickModel({ chat: 'c', job: null })
  await say('c', 'three')
  assert.deepEqual(asked.map(({ by }) => by.slice(0, 3)), [['a', 'a2', 'low'], ['b', 'b2', 'low'], ['a', 'a2', 'low']])
  assert.deepEqual(asked[1].texts, ['one', 'Done.', 'two'])
  assert.equal(asked[2].texts.length, 5)
  assert.equal('job' in hub.look('c'), false)
})

test('a reply in progress keeps its model and does not undo the change', async (t) => {
  const { promise, resolve } = Promise.withResolvers()
  const { hub, asked, say, settled } = serve(t, { act: () => promise })
  hub.send({ chat: 'c', message: { id: 'm', text: 'one' } })
  await pause()
  hub.pickModel({ chat: 'c', job: OWN })
  resolve('Done.')
  await settled()
  assert.deepEqual(hub.look('c').job, OWN)
  await say('c', 'two')
  assert.deepEqual(asked.map(({ by }) => by[0]), ['a', 'b'])
})

test('copies and a main chat started afresh keep the model, and a new thread begins with the settings', async (t) => {
  const { hub, main, say } = serve(t)
  const { id } = main()
  hub.pickModel({ chat: id, job: OWN })
  await say(id, 'one')
  hub.branch({ chat: id, after: hub.look(id).messages.at(-1).id, copy: 'copy' })
  hub.fresh({ chat: id, next: 'next' })
  assert.deepEqual([hub.look('copy').job, hub.look(id).job, main().id, main().job], [OWN, OWN, 'next', OWN])
  hub.create({ chat: 'plain', title: 'Plain', origin: { chat: id } })
  hub.create({ chat: 'picked', title: 'Picked', job: OWN })
  assert.deepEqual([hub.look('plain').job, hub.look('picked').job], [undefined, OWN])
})

test('an unknown account, effort or a chat beside a board is refused', async (t) => {
  const flows = { list: [{ id: 'w', chat: 'board' }], runs: [], changes: () => ({}), close() {} }
  const board = { id: 'board', agent: EDITOR, title: 'Flow', workflow: 'w', updatedAt: 1, messages: [] }
  const { hub, main, chat, asked } = serve(t, { saved: [board], flows })
  const { id } = main()
  for (const job of [undefined, {}, { provider: 'x', model: '' }, { provider: 'b' }, { provider: 'b', model: 'x'.repeat(201) }, { provider: 'b', model: 'b1', effort: 'huge' }]) {
    assert.throws(() => hub.pickModel({ chat: id, job }), { code: 'invalid' })
  }
  assert.throws(() => hub.pickModel({ chat: 'board', job: OWN }), { code: 'invalid' })
  assert.throws(() => hub.send({ chat: 'new', message: { id: 'm', text: 'x' }, job: { provider: 'x', model: '' } }), { code: 'invalid' })
  assert.equal(hub.has('new'), false)
  for await (const _ of await chat.reply({ chat: 'c', messages: [{ role: 'user', text: 'x' }], job: { provider: 'gone', model: 'z' } }, new AbortController().signal));
  assert.deepEqual(asked[0].by.slice(0, 2), ['a', 'a2'])
})

test('the summary of a long chat and the outcome of a thread come from the account of that chat', async (t) => {
  const limits = { keep: 40, exchanges: 1, step: 60, most: 4000, part: 1000, message: 300, notes: 600 }
  const { hub, asked, say, recaps } = serve(t, { limits, act: ({ profile }) => (profile === 'meldbot-recap' ? '- noted' : 'A longer answer of the assistant.') })
  for (const text of ['one', 'two', 'three', 'four']) await say('c', `${text} ${'x'.repeat(30)}`, { job: OWN })
  for (let left = 200; !recaps.has('c'); left--) {
    assert.ok(left > 0)
    await pause()
  }
  await hub.report({ chat: 'c' })
  const background = asked.filter(({ profile }) => profile !== 'meldbot')
  assert.deepEqual(new Set(background.map(({ profile }) => profile)), new Set(['meldbot-recap', 'meldbot-report']))
  assert.ok(background.every(({ by }) => by[0] === 'b' && by[1] === 'b2'))
})

test('a device shows the picked model at once, sends it with the first message and takes it back when refused', async (t) => {
  const { hub, chat, settled } = serve(t)
  const api = createApi({ hub, chat, logos: async () => null })
  const connection = { origin: 'http://local', password: '', fetch: (url, init) => api(new Request(url, init)) }
  const mirror = await openMirror({ load: async () => ({}), save() {} }, connection)
  t.after(() => mirror.close())
  mirror.start()
  while (!mirror.read().loaded) await pause()
  assert.equal(mirror.read().status.chatModels, true)
  const job = () => mirror.read().chats.find(({ id }) => id === 'c')?.job

  mirror.send({ chat: 'c', job: OWN, think: false, message: { id: 'm', role: 'user', text: 'Hi' } })
  assert.deepEqual(job(), OWN)
  while (!hub.has('c')) await pause()
  await settled()
  assert.deepEqual([hub.look('c').job, job()], [OWN, OWN])

  const reset = mirror.pickModel('c', null)
  assert.equal(job(), undefined)
  await reset
  await assert.rejects(mirror.pickModel('c', { provider: 'x', model: 'x' }), { code: 'invalid' })
  assert.equal(job(), undefined)
  await mirror.createThread('d', { title: 'Later' }, undefined, OWN)
  assert.deepEqual(hub.look('d').job, OWN)
  await mirror.pickModel('d', null)
  assert.equal(hub.look('d').job, undefined)
})

test('the app and the agent say which model answers in the chat', async (t) => {
  const { hub, chat, say } = serve(t, { think: true })
  await say('c', 'one', { job: OWN })
  await say('d', 'two')
  const status = chat.status()
  const { job, own } = jobIn(status, OWN)
  assert.deepEqual([job.provider, job.model, job.think, job.ready, own], ['b', 'b2', false, true, OWN])
  assert.equal(jobIn(status, { provider: 'b', model: 'b2' }).job.think, true)
  assert.deepEqual(jobIn(status, { provider: 'gone', model: 'x' }), { job: status.agents.meldbot })
  assert.deepEqual([jobIn(null, OWN).job, jobIn(status).own], [undefined, undefined])

  const messages = [{ id: 'q', role: 'user', text: 'x' }, { id: 'r', role: 'assistant', text: 'y', context: { provider: 'a', model: 'a2', used: 10, limit: 100 } }]
  assert.equal(analyzeContext({ messages, job, status }).modelMismatch.model, 'a2')
  assert.equal(analyzeContext({ messages, job: jobIn(status).job, status }).modelMismatch, null)

  const control = createControl({ app: () => reach({ chat, hub, facts: async () => ({}) }), ask: async () => false })
  const read = async (id) => JSON.parse(await control.open({ chat: id, agent: 'meldbot', onAction() {} }).call('read_app', { about: 'models' }, new AbortController().signal))
  const mine = await read('c')
  assert.deepEqual([mine.now, mine.pickedForThisChat, mine.otherChats], ['B · b2', true, 'A · a2'])
  const usual = await read('d')
  assert.deepEqual([usual.now, 'pickedForThisChat' in usual], ['A · a2', false])
})
