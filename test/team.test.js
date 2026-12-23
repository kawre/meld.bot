import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createChat } from '../core/chat.js'
import { ChatError } from '../core/ports.js'

const memory = (state = { values: {} }) => ({ load: () => state, save: (next) => void (state = next) })
const signal = new AbortController().signal
const messages = [{ role: 'user', text: 'Zrób stronę' }]

/** Dostawca, którego odpowiedź wylicza test. */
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

test('każdy agent korzysta ze swojego konta i modelu, reszta z domyślnego', async () => {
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
  assert.deepEqual(agents.byte, { provider: 'b', model: 'b2', ready: true, assigned: true, think: false, notes: '', custom: undefined, rev: 1 })
  assert.deepEqual(agents.atlas, { provider: 'a', model: 'a1', ready: true, assigned: false, think: false, notes: '', custom: undefined, rev: 0 })

  chat.configure({ provider: 'b', values: { model: 'b3' } })
  assert.equal(chat.status().agents.byte.model, 'b2')
  assert.equal(chat.status().provider, 'a')
})

test('wskazówki i dłuższe myślenie trafiają do agenta i przetrwają zmianę modelu', async () => {
  const seen = []
  const a = { ...fake('a'), reply: async ({ think, instructions }) => (seen.push([think, instructions]), (async function* () { yield 'ok' })()) }
  const chat = createChat({ providers: [a], settings: memory() })
  chat.assign({ luna: { provider: 'a', model: 'm', think: true, notes: '  Pisz na Ty.  ' } })
  chat.assign({ luna: { provider: 'a', model: 'm2' } })
  await run(chat, 'luna')
  await run(chat, 'byte')
  assert.deepEqual(seen.map(([think]) => think), [true, false])
  assert.match(seen[0][1], /Wskazówki użytkownika: Pisz na Ty\.$/)
  assert.doesNotMatch(seen[1][1], /Wskazówki użytkownika/)
})

const iskra = {
  provider: 'a', model: '', notes: 'Ucz hiszpańskiego.',
  custom: { name: 'Iskra', role: 'Nauka języków', shape: 'droplet', color: '#73B7FF' },
}

test('własny agent odpowiada, pracuje dla szefa i daje się usunąć', async () => {
  const a = fake('a', ({ profile }) => (profile === 'meldbot' ? tasks('agent-abc12345') : 'ok'))
  const chat = createChat({ providers: [a], settings: memory() })
  chat.assign({ 'agent-abc12345': iskra })
  assert.equal(chat.status().agents['agent-abc12345'].custom.name, 'Iskra')
  await run(chat, 'agent-abc12345')
  assert.match(a.calls[0].instructions, /Iskra[\s\S]*Nauka języków[\s\S]*Ucz hiszpańskiego/)
  const parts = await run(chat, 'meldbot')
  assert.match(a.calls[1].instructions, /agent-abc12345 \(Iskra\): Nauka języków/)
  assert.equal(parts[0].team[0].agent, 'agent-abc12345')

  chat.assign({ 'agent-abc12345': null })
  assert.equal(chat.status().agents['agent-abc12345'], undefined)
  await run(chat, 'agent-abc12345')
  assert.match(a.calls.at(-1).instructions, /Meld Botem/)
})

test('własny agent musi mieć bezpieczny identyfikator, imię i wygląd', () => {
  const chat = createChat({ providers: [fake('a')], settings: memory() })
  const { custom } = iskra
  for (const [id, look] of [
    ['../agent-abc123', custom], ['agent-abc123', { ...custom, name: ' ' }],
    ['agent-abc123', { ...custom, color: 'red' }], ['agent-abc123', undefined],
  ]) {
    assert.throws(() => chat.assign({ [id]: { ...iskra, custom: look } }), { code: 'invalid' })
  }
})

test('nie zapisuje nieznanego agenta ani konta', () => {
  const chat = createChat({ providers: [fake('a')], settings: memory() })
  for (const team of [{ obcy: { provider: 'a', model: '' } }, { byte: { provider: 'x', model: '' } }, { byte: { provider: 'a' } }, { byte: null }, 'x']) {
    assert.throws(() => chat.assign(team), { code: 'invalid' })
  }
  assert.equal(chat.status().agents.byte.assigned, false)
})

const tasks = (...ids) => `\`\`\`json\n${JSON.stringify({ zadania: ids.map((agent) => ({ agent, zadanie: `część ${agent}` })) })}\n\`\`\``

test('Szef na proste pytanie odpowiada sam', async () => {
  const chat = createChat({ providers: [fake('a', () => 'Cześć! Użyj {klamr}.')], settings: memory() })
  assert.deepEqual(await run(chat, 'meldbot'), ['Cześć! Użyj {klamr}.'])
})

test('zwykła odpowiedź szefa płynie fragmentami, a plan nie trafia do użytkownika', async () => {
  const say = (...parts) => {
    const boss = { ...fake('a'), reply: async () => (async function* () { yield* parts })() }
    return run(createChat({ providers: [boss], settings: memory() }), 'meldbot')
  }
  assert.deepEqual(await say(' ', 'Cześć', ', co słychać?'), [' Cześć', ', co słychać?'])
  assert.deepEqual(await say('{"a"', ':1}'), ['{"a":1}'])
  const [first] = await say('{"zadania":[{"agent":"byte",', '"zadanie":"x"}]}')
  assert.equal(first.team[0].agent, 'byte')
})

test('Szef zleca pracę równolegle na różnych kontach i składa wynik', async () => {
  const both = Promise.withResolvers()
  let started = 0
  const boss = fake('a', ({ profile }) => (profile === 'meldbot' ? tasks('byte', 'luna', 'meldbot', 'obcy') : 'Całość'))
  const crew = fake('b', async ({ profile }) => {
    if (++started === 2) both.resolve()
    await both.promise
    return `wynik ${profile}`
  })
  const chat = createChat({ providers: [boss, crew], settings: memory() })
  chat.assign({ byte: { provider: 'b', model: '' }, luna: { provider: 'b', model: '' } })

  const parts = await run(chat, 'meldbot')
  assert.equal(parts.at(-1), 'Całość')
  assert.deepEqual(parts[0].team.map(({ agent, label, state }) => [agent, label, state]), [['byte', 'B', 'working'], ['luna', 'B', 'working']])
  assert.deepEqual(parts.at(-2).team.map(({ state, text }) => [state, text]), [['done', 'wynik byte'], ['done', 'wynik luna']])
  assert.match(crew.calls[0].text, /Zrób stronę[\s\S]*część byte/)
  assert.match(crew.calls[0].instructions, /Byte/)
  assert.match(boss.calls[1].text, /wynik byte[\s\S]*wynik luna/)
})

test('szef radzi sobie bez jednej osoby, a bez całego zespołu zgłasza błąd', async () => {
  const boss = fake('a', ({ profile }) => (profile === 'meldbot' ? tasks('byte', 'luna') : 'Część'))
  const crew = fake('b', ({ profile }) => {
    if (profile === 'byte' || boss.broken) throw new ChatError('limit', 'koniec limitu')
    return 'ok'
  })
  const chat = createChat({ providers: [boss, crew], settings: memory() })
  chat.assign({ byte: { provider: 'b', model: '' }, luna: { provider: 'b', model: '' } })
  const parts = await run(chat, 'meldbot')
  assert.deepEqual(parts.at(-2).team.map(({ state }) => state), ['failed', 'done'])
  assert.match(boss.calls[1].text, /Nie udało się: koniec limitu/)
  boss.broken = true
  await assert.rejects(run(chat, 'meldbot'), { code: 'limit' })
})

test('przerwanie kończy pracę szefa bez podsumowania', async () => {
  const stop = new AbortController()
  const boss = fake('a', ({ profile }) => {
    if (profile === 'byte') stop.abort()
    return profile === 'meldbot' ? tasks('byte') : 'nie powinno się pojawić'
  })
  const chat = createChat({ providers: [boss], settings: memory() })
  assert.equal((await run(chat, 'meldbot', stop.signal)).filter((part) => typeof part === 'string').length, 0)
  assert.equal(boss.calls.length, 2)
})
