import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createChat } from '../core/chat.js'
import { ChatError } from '../core/ports.js'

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

async function run(chat, agent, stop = signal) {
  const parts = []
  for await (const part of await chat.reply({ chat: 'c', messages, agent }, stop)) parts.push(part)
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

test('each agent uses its own account and model, the rest use the default', async () => {
  const a = fake('a', () => 'z a')
  const b = fake('b', () => 'z b')
  const settings = memory({ provider: 'a', values: { a: { model: 'a1' }, b: { model: 'b1' } } })
  const chat = createChat({ providers: [a, b], settings })
  chat.assign({ byte: { provider: 'b', model: 'b2' } })
  chat.assign({ luna: { provider: 'b', model: '' } })

  assert.deepEqual(await Promise.all(['byte', 'luna', 'atlas'].map((agent) => run(chat, agent))), [['z b'], ['z b'], ['z a']])
  assert.deepEqual(b.calls.map(({ model }) => model), ['b2', 'b1'])
  assert.equal(a.calls[0].model, 'a1')
  const { agents } = chat.status()
  assert.deepEqual(agents.byte, { provider: 'b', model: 'b2', ready: true, assigned: true, think: false, notes: '', skills: [], custom: undefined, rev: 1 })
  assert.deepEqual(agents.atlas, { provider: 'a', model: 'a1', ready: true, assigned: false, think: false, notes: '', skills: [], custom: undefined, rev: 0 })

  chat.configure({ provider: 'b', values: { model: 'b3' } })
  assert.equal(chat.status().agents.byte.model, 'b2')
  assert.equal(chat.status().provider, 'a')
})

test('instructions and longer thinking reach the agent and survive a model change', async () => {
  const seen = []
  const a = { ...fake('a'), reply: async ({ think, instructions }) => (seen.push([think, instructions]), (async function* () { yield 'ok' })()) }
  const chat = createChat({ providers: [a], settings: memory() })
  chat.assign({ luna: { provider: 'a', model: 'm', think: true, notes: '  Be informal.  ' } })
  chat.assign({ luna: { provider: 'a', model: 'm2' } })
  await run(chat, 'luna')
  await run(chat, 'byte')
  assert.deepEqual(seen.map(([think]) => think), [true, false])
  assert.match(seen[0][1], /The user's instructions: Be informal\.$/)
  assert.doesNotMatch(seen[1][1], /The user's instructions/)
})

const iskra = {
  provider: 'a', model: '', notes: 'Teach Spanish.',
  custom: { name: 'Spark', role: 'Learning languages', shape: 'droplet', color: '#73B7FF' },
}

test('a custom agent replies, works for the lead and can be removed', async () => {
  const a = fake('a', ({ profile }) => (profile === 'meldbot' ? tasks('agent-abc12345') : 'ok'))
  const chat = createChat({ providers: [a], settings: memory() })
  chat.assign({ 'agent-abc12345': iskra })
  assert.equal(chat.status().agents['agent-abc12345'].custom.name, 'Spark')
  await run(chat, 'agent-abc12345')
  assert.match(a.calls[0].instructions, /Spark[\s\S]*Learning languages[\s\S]*Teach Spanish/)
  const parts = await run(chat, 'meldbot')
  assert.match(a.calls[1].instructions, /agent-abc12345 \(Spark\): Learning languages/)
  assert.equal(parts[0].team[0].agent, 'agent-abc12345')

  chat.assign({ 'agent-abc12345': null })
  assert.equal(chat.status().agents['agent-abc12345'], undefined)
  await run(chat, 'agent-abc12345')
  assert.match(a.calls.at(-1).instructions, /Meld Bot/)
})

test('a custom agent must have a safe id, a name and a look', () => {
  const chat = createChat({ providers: [fake('a')], settings: memory() })
  const { custom } = iskra
  for (const [id, look] of [
    ['../agent-abc123', custom], ['agent-abc123', { ...custom, name: ' ' }],
    ['agent-abc123', { ...custom, color: 'red' }], ['agent-abc123', undefined],
  ]) {
    assert.throws(() => chat.assign({ [id]: { ...iskra, custom: look } }), { code: 'invalid' })
  }
})

test('does not save an unknown agent or account', () => {
  const chat = createChat({ providers: [fake('a')], settings: memory() })
  for (const team of [{ foreign: { provider: 'a', model: '' } }, { byte: { provider: 'x', model: '' } }, { byte: { provider: 'a' } }, { byte: null }, 'x']) {
    assert.throws(() => chat.assign(team), { code: 'invalid' })
  }
  assert.equal(chat.status().agents.byte.assigned, false)
})

const tasks = (...ids) => `\`\`\`json\n${JSON.stringify({ tasks: ids.map((agent) => ({ agent, task: `part ${agent}` })) })}\n\`\`\``

test('Only the agent the user talks to speaks plainly and decides small things; helpers keep the details', async () => {
  const requests = []
  const provider = { id: 'a', label: 'A', fields: [], reply(request) {
    requests.push(request)
    return (async function* () {
      yield request.instructions.includes('You lead a team') ? '{"message":"Byte checks it.","tasks":[{"agent":"byte","task":"Check"}]}' : 'Done.'
    })()
  } }
  const chat = createChat({ providers: [provider], settings: memory() })
  const ask = async (more) => {
    for await (const _ of await chat.reply({ messages: [{ role: 'user', text: 'Hi' }], ...more }, new AbortController().signal)) continue
  }
  const plain = /everyday words[\s\S]*behind the scenes[\s\S]*unless the user asks for them[\s\S]*is no exception[\s\S]*not by its number[\s\S]*do not copy them[\s\S]*Always say what failed[\s\S]*done beyond the request/
  const decides = /Decide small things yourself[\s\S]*opening a pull request[\s\S]*Ask, one question at a time[\s\S]*merging[\s\S]*deleting data[\s\S]*Only the user can allow these[\s\S]*refusal by the user always stands/
  await ask({ agent: 'meldbot' })
  const [lead, helper, summary] = requests
  await ask({ agent: 'luna' })
  await ask({ agent: 'luna', task: { id: 'step' } })
  const [direct, step] = requests.slice(3)
  for (const { instructions } of [lead, summary, direct]) {
    assert.match(instructions, plain)
    assert.match(instructions, decides)
  }
  assert.match(helper.instructions, /Reply concisely, in the user's language/)
  assert.match(step.instructions, /The task decides the form and the length/)
  assert.doesNotMatch(step.instructions, /concisely/)
  for (const { instructions } of [helper, step]) {
    assert.doesNotMatch(instructions, /everyday words|Decide small things/)
  }
})

test('The lead answers a simple question alone', async () => {
  const chat = createChat({ providers: [fake('a', () => 'Hi! Use {braces}.')], settings: memory() })
  assert.deepEqual(await run(chat, 'meldbot'), ['Hi! Use {braces}.'])
})

test('an ordinary reply from the lead streams in pieces, and a plan does not reach the user', async () => {
  const say = (...parts) => {
    const boss = { ...fake('a'), reply: async () => (async function* () { yield* parts })() }
    return run(createChat({ providers: [boss], settings: memory() }), 'meldbot')
  }
  assert.deepEqual(await say(' ', 'Hello', ', how are you?'), [' Hello', ', how are you?'])
  assert.deepEqual(await say('{"a"', ':1}'), ['{"a":1}'])
  const [first] = await say('{"tasks":[{"agent":"byte",', '"task":"x"}]}')
  assert.equal(first.team[0].agent, 'byte')
})

test('The lead hands out work in parallel on different accounts and combines the result', async () => {
  const both = Promise.withResolvers()
  let started = 0
  const boss = fake('a', ({ profile }) => (profile === 'meldbot' ? tasks('byte', 'luna', 'meldbot', 'foreign') : 'The whole thing'))
  const crew = fake('b', async ({ profile }) => {
    if (++started === 2) both.resolve()
    await both.promise
    return `result ${profile}`
  })
  const chat = createChat({ providers: [boss, crew], settings: memory() })
  chat.assign({ byte: { provider: 'b', model: '' }, luna: { provider: 'b', model: '' } })

  const parts = await run(chat, 'meldbot')
  assert.equal(parts.at(-1), 'The whole thing')
  assert.deepEqual(parts[0].team.map(({ agent, label, state }) => [agent, label, state]), [['byte', 'B', 'working'], ['luna', 'B', 'working']])
  assert.deepEqual(parts.at(-2).team.map(({ state, text }) => [state, text]), [['done', 'result byte'], ['done', 'result luna']])
  assert.match(crew.calls[0].text, /Make a page[\s\S]*part byte/)
  assert.match(crew.calls[0].instructions, /Byte/)
  assert.match(boss.calls[1].text, /result byte[\s\S]*result luna/)
})

test('the lead copes without one member, and reports an error without the whole team', async () => {
  const boss = fake('a', ({ profile }) => (profile === 'meldbot' ? tasks('byte', 'luna') : 'Part'))
  const crew = fake('b', ({ profile }) => {
    if (profile === 'byte' || boss.broken) throw new ChatError('limit', 'out of limit')
    return 'ok'
  })
  const chat = createChat({ providers: [boss, crew], settings: memory() })
  chat.assign({ byte: { provider: 'b', model: '' }, luna: { provider: 'b', model: '' } })
  const parts = await run(chat, 'meldbot')
  assert.deepEqual(parts.at(-2).team.map(({ state }) => state), ['failed', 'done'])
  assert.match(boss.calls[1].text, /Failed: out of limit/)
  boss.broken = true
  await assert.rejects(run(chat, 'meldbot'), { code: 'limit' })
})

test("an abort ends the lead's work without a summary", async () => {
  const stop = new AbortController()
  const boss = fake('a', ({ profile }) => {
    if (profile === 'byte') stop.abort()
    return profile === 'meldbot' ? tasks('byte') : 'should not appear'
  })
  const chat = createChat({ providers: [boss], settings: memory() })
  assert.equal((await run(chat, 'meldbot', stop.signal)).filter((part) => typeof part === 'string').length, 0)
  assert.equal(boss.calls.length, 2)
})
