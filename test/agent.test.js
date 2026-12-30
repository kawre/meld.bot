import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createChat } from '../core/chat.js'

const memory = (state = { values: {} }) => ({ load: () => state, save: (next) => void (state = next) })
const signal = new AbortController().signal
const messages = [{ role: 'user', text: 'Make a page' }]

/** A provider whose reply the test computes. */
const fake = (id, answer, calls = []) => ({
  id,
  label: id.toUpperCase(),
  fields: [{ name: 'model', label: 'Model', type: 'select' }],
  calls,
  reply: async (request, config) => {
    calls.push({ profile: request.profile, model: config.model, text: request.messages.at(-1).text, instructions: request.instructions })
    return (async function* () {
      yield await answer(request)
    })()
  },
})

async function run(chat, agent) {
  const parts = []
  for await (const part of await chat.reply({ chat: 'c', messages, agent }, signal)) parts.push(part)
  return parts
}

test('a setting with a fixed list is saved alone and takes no other value', () => {
  const effort = { name: 'effort', label: 'Effort', type: 'select', default: 'low', options: ['low', 'high'] }
  const a = { ...fake('a'), fields: [...fake('a').fields, effort] }
  const chat = createChat({ providers: [a], settings: memory({ values: { a: { model: 'a1' } } }) })
  const shown = () => Object.fromEntries(chat.status().providers[0].fields.map(({ name, value }) => [name, value]))

  assert.deepEqual(shown(), { model: 'a1', effort: 'low' })
  chat.configure({ provider: 'a', values: { effort: 'high' } })
  assert.deepEqual(shown(), { model: 'a1', effort: 'high' })
  assert.throws(() => chat.configure({ provider: 'a', values: { effort: 'huge' } }), { code: 'invalid' })
  assert.deepEqual(chat.status().providers[0].fields[1].options, ['low', 'high'])
})

test('the agent and the workflow editor have an account and a model of their own, and otherwise use the default', async () => {
  const a = fake('a', () => 'z a')
  const b = fake('b', () => 'z b')
  const settings = memory({ provider: 'a', values: { a: { model: 'a1' }, b: { model: 'b1' } } })
  const chat = createChat({ providers: [a, b], settings, flows: { open: () => undefined } })
  assert.deepEqual(await run(chat), ['z a'])
  assert.deepEqual(chat.status().agents, { meldbot: { provider: 'a', model: 'a1', ready: true, assigned: false, think: false, notes: '', rev: 0 } })
  assert.equal(chat.status().editor.model, 'a1')

  chat.assign({ meldbot: { provider: 'b', model: 'b2' } })
  assert.deepEqual(await run(chat), ['z b'])
  assert.deepEqual(chat.status().agents.meldbot, { provider: 'b', model: 'b2', ready: true, assigned: true, think: false, notes: '', rev: 1 })
  assert.equal(chat.status().editor.model, 'b2', 'the editor follows the agent until it is given its own')
  chat.assign({ editor: { provider: 'a', model: '' } })
  assert.deepEqual([chat.status().editor.model, chat.status().agents.meldbot.model], ['a1', 'b2'])

  chat.configure({ provider: 'b', values: { model: 'b3' } })
  assert.equal(chat.status().agents.meldbot.model, 'b2')
  assert.equal(chat.status().provider, 'a')
})

test('instructions and longer thinking reach the agent and survive a model change', async () => {
  const seen = []
  const a = { ...fake('a'), reply: async ({ think, instructions }) => (seen.push([think, instructions]), (async function* () { yield 'ok' })()) }
  const chat = createChat({ providers: [a], settings: memory() })
  await run(chat)
  chat.share({ notes: '  Be informal.  ' })
  chat.assign({ meldbot: { provider: 'a', model: 'm', think: true } })
  chat.assign({ meldbot: { provider: 'a', model: 'm2' } })
  await run(chat)
  assert.deepEqual(seen.map(([think]) => think), [false, true])
  assert.doesNotMatch(seen[0][1], /The user's instructions/)
  assert.match(seen[1][1], /The user's instructions: Be informal\.$/)
})

test('a chat that still names a former agent is answered by the only one', async () => {
  const a = fake('a', () => 'ok')
  const chat = createChat({ providers: [a], settings: memory({ values: {}, agents: { byte: { provider: 'a', model: 'old', notes: 'Use tabs.' } } }) })
  await run(chat, 'byte')
  await run(chat, 'agent-gone')
  for (const { profile, model, instructions } of a.calls) {
    assert.deepEqual([profile, model], ['meldbot', ''])
    assert.doesNotMatch(instructions, /Use tabs|Byte/)
  }
})

test('a step of a workflow is done by Meld Bot with its memory and instructions, on the account picked for the step', async () => {
  const seen = []
  const watched = (id) => ({ ...fake(id), rereads: true, reply: async (request, { model }) => {
    seen.push([id, model, request.profile, request.instructions, request.reminder])
    return (async function* () { yield 'ok' })()
  } })
  const files = { state: () => 'on', text: () => 'Likes tea.', tools: [] }
  const agents = { meldbot: { provider: 'a', model: 'a1' }, byte: { provider: 'b', model: 'old', notes: 'Use tabs.' } }
  const chat = createChat({ providers: [watched('a'), watched('b')], files, settings: memory({ values: {}, shared: { notes: 'Be brief.' }, agents }) })
  const step = async (more) => {
    for await (const _ of await chat.reply({ messages, task: { id: 'step' }, ...more }, signal)) continue
  }
  await step({ agent: 'byte' })
  await step({ job: { provider: 'b', model: 'b2' } })
  assert.deepEqual(seen.map((one) => one.slice(0, 3)), [['a', 'a1', 'meldbot'], ['b', 'b2', 'meldbot']])
  for (const [, , , instructions, reminder] of seen) {
    assert.match(instructions, /You are Meld Bot[\s\S]*Be brief\./)
    assert.doesNotMatch(instructions, /Use tabs|Byte/)
    assert.match(reminder, /Likes tea\./)
  }
})

test('does not save an unknown agent or account', () => {
  const chat = createChat({ providers: [fake('a')], settings: memory() })
  for (const team of [{ meldbot: { provider: 'x', model: '' } }, { meldbot: { provider: 'a' } }, { meldbot: null }]) {
    assert.throws(() => chat.assign(team), { code: 'invalid' })
  }
  for (const id of ['foreign', 'byte']) assert.throws(() => chat.assign({ [id]: { provider: 'a', model: '' } }), { code: 'not-found' })
  assert.equal(chat.status().agents.meldbot.assigned, false)
})

test('the agent speaks plainly and decides small things, and a step of a workflow keeps the details', async () => {
  const a = fake('a', () => 'Done.')
  const chat = createChat({ providers: [a], settings: memory() })
  await run(chat)
  for await (const _ of await chat.reply({ messages, task: { id: 'step' } }, signal)) continue
  const [direct, step] = a.calls
  assert.match(direct.instructions, /everyday words[\s\S]*behind the scenes[\s\S]*unless the user asks for them[\s\S]*is no exception[\s\S]*not by its number[\s\S]*do not copy them[\s\S]*Always say what failed[\s\S]*done beyond the request/)
  assert.match(direct.instructions, /Decide small things yourself[\s\S]*opening a pull request[\s\S]*Ask, one question at a time[\s\S]*merging[\s\S]*deleting data[\s\S]*Only the user can allow these[\s\S]*refusal by the user always stands/)
  assert.match(step.instructions, /The task decides the form and the length/)
  assert.doesNotMatch(step.instructions, /everyday words|Decide small things|concisely/)
})

test('a reply streams in pieces as it is, also when it looks like a plan from the time of several agents', async () => {
  const say = (...parts) => run(createChat({ providers: [{ ...fake('a'), reply: async () => (async function* () { yield* parts })() }], settings: memory() }))
  assert.deepEqual(await say('Hello', ', how are you?'), ['Hello', ', how are you?'])
  assert.deepEqual(await say('{"tasks":[{"agent":"byte",', '"task":"x"}]}'), ['{"tasks":[{"agent":"byte",', '"task":"x"}]}'])
})

test('changing the main avatar leaves model assignment, shared instructions and former agents alone', () => {
  const settings = memory({ values: {}, shared: { notes: 'Be brief.' }, agents: { byte: { model: 'old' } } })
  const start = () => createChat({ providers: [fake('a')], settings })
  const chat = start()
  const before = chat.status()
  const change = (appearance) => chat.assign({ meldbot: { appearance } })
  assert.deepEqual(before.appearance, { style: 'plush', shape: 'ghost', color: '#B49AFF', rev: 0 })
  const look = { style: 'jelly', shape: 'cloud', color: '#58DFBD', rev: 0 }
  for (const bad of [{ style: 'a b' }, { style: null }, { shape: 'a b' }, { color: 'blue' }, { color: ['#ffffff'] }]) {
    assert.throws(() => change({ ...look, ...bad }), { code: 'invalid' })
  }
  change(look)
  assert.deepEqual(start().status(), { ...before, appearance: { ...look, rev: 1 } })
  assert.throws(() => change(look), { code: 'conflict' })
  chat.assign({ meldbot: { provider: 'a', model: 'new', think: true, rev: 0 } })
  assert.deepEqual(chat.appearance(), { ...look, rev: 1 })
  change({ ...before.appearance, rev: 1 })
  change({ shape: 'circle', color: '#73B7FF', rev: 2 })
  assert.deepEqual(chat.appearance(), { style: 'plush', shape: 'circle', color: '#73B7FF', rev: 3 })
  assert.equal(chat.status().agents.meldbot.model, 'new')
  assert.equal(chat.status().agents.meldbot.think, true)
  assert.deepEqual(settings.load().agents.byte, { model: 'old' })
})
