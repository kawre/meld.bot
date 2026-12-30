// The main chat and the threads beside it, from the hub to a device.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createControl, reach } from '../core/control.js'
import { createHub } from '../core/hub.js'
import { topicOf } from '../core/title.js'
import { createApi } from '../server/api.js'
import { createTools } from '../server/tools.js'
import { openMirror } from '../src/lib/mirror.ts'
import { hasOutcome, lastLine, mainOf, moved, nameOf, openedBy, passedFrom, threadsOf } from '../src/lib/threads.ts'

const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
const talk = (id, more = {}) => ({ id, agent: 'meldbot', title: `About ${id}`, updatedAt: 1, messages: [{ id: `q-${id}`, role: 'user', text: `Ask ${id}` }, { id: `r-${id}`, role: 'assistant', text: `Say ${id}` }], ...more })

/** `saved` are chats already in the database, as rows or as chats. */
function serve(t, { saved = [], agents, act = () => 'Done.', tools } = {}) {
  const rows = new Map(saved.map((one, at) => (one.chat ? one : { id: one.id, rev: at + 1, chat: one })).map((row) => [row.id, structuredClone(row)]))
  const docs = new Map()
  const store = { id: 'base', readChats: () => structuredClone([...rows.values()]), writeChat: (row) => void rows.set(row.id, structuredClone(row)), readDoc: (name) => structuredClone(docs.get(name)), writeDoc: (name, value) => void docs.set(name, structuredClone(value)), close() {} }
  const asked = []
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async (request) => {
      asked.push(request)
      return (async function* () { yield await act(request) })()
    },
  }
  let now = 1000
  const start = () => {
    let ids = 0
    const chat = createChat({ providers: [provider], tools, settings: { load: () => ({ values: {}, agents }) } })
    const hub = createHub({ chat, store, asks: createAsks(), newId: () => `s${rows.size}-${++ids}`, now: () => ++now })
    t.after(() => hub.close())
    return { hub, chat }
  }
  const { hub, chat } = start()
  const settled = async (one = hub) => {
    do await pause()
    while (one.working)
  }
  const list = (one = hub, archived = false) => threadsOf(one.snapshot().chats, archived).map(({ id }) => id)
  const main = (one = hub) => mainOf(one.snapshot().chats)
  const say = (id, text, more) => hub.send({ chat: id, message: { id: `m-${text.replaceAll(' ', '-')}`, text }, ...more })
  return { hub, chat, start, asked, rows, settled, list, main, say }
}

test('there is always exactly one main chat, which cannot be renamed, archived, dressed or removed', async (t) => {
  const { hub, main } = serve(t)
  const { id } = main()
  assert.deepEqual([main().title, main().messages, main().icon, hub.snapshot().chats.length], ['Meld Bot', [], undefined, 1])
  assert.throws(() => hub.rename({ chat: id, title: 'Mine' }), { code: 'invalid' })
  assert.throws(() => hub.change({ chat: id, icon: 'pet' }), { code: 'invalid' })
  assert.throws(() => hub.archive({ chat: id, archived: true }), { code: 'invalid' })
  assert.throws(() => hub.remove({ chat: id }), /always stays/)
  await assert.rejects(hub.report({ chat: id }), { code: 'invalid' })
})

test('a thread is made for a purpose, which the model hears with every message, and the main chat does not', async (t) => {
  const { hub, main, say, settled, asked } = serve(t)
  const goal = 'Follow the companies I ask about.'
  hub.create({ chat: 'stocks', title: 'Stock market', goal })
  hub.create({ chat: 'stocks', title: 'Another' })
  const { title, icon, color, named, messages } = hub.look('stocks')
  assert.deepEqual([title, icon, color, named, messages, hub.look('stocks').goal], ['Stock market', 'chart', 'blue', true, [], goal])
  for (const text of ['First', 'Second']) {
    say('stocks', text)
    await settled()
  }
  say(main().id, 'Hello')
  await settled()
  assert.deepEqual(asked.map(({ instructions }) => instructions.includes(goal)), [true, true, false])

  hub.change({ chat: 'stocks', goal: '' })
  say('stocks', 'Third')
  await settled()
  assert.doesNotMatch(asked.at(-1).instructions, /made this thread for one purpose/)
  for (const wrong of [{ chat: 'x' }, { chat: 'x', title: ' ' }, { chat: 'x', title: 'X', icon: 'nope' }, { chat: '?', title: 'X' }]) assert.throws(() => hub.create(wrong), { code: 'invalid' })
})

test('the order of threads is the one the user gave, whatever happens in them, also after a restart', async (t) => {
  const { hub, say, settled, list, start } = serve(t)
  for (const id of ['a', 'b', 'c']) hub.create({ chat: id, title: `Thread ${id}` })
  assert.deepEqual(list(), ['a', 'b', 'c'])
  hub.arrange({ order: ['c', 'a', 'b'] })
  say('b', 'News')
  await settled()
  hub.change({ chat: 'a', title: 'New name', icon: 'pet', color: 'red' })
  assert.deepEqual(list(), ['c', 'a', 'b'])
  hub.create({ chat: 'd', title: 'Late' })
  hub.arrange({ order: ['b'] })
  assert.deepEqual(list(), ['b', 'c', 'a', 'd'], 'those not named keep their order')
  hub.archive({ chat: 'c', archived: true })
  hub.archive({ chat: 'c', archived: false })
  assert.deepEqual(list(), ['b', 'c', 'a', 'd'], 'one brought back has its place')
  for (const order of [undefined, 'a', ['a b']]) assert.throws(() => hub.arrange({ order }), { code: 'invalid' })
  hub.close()
  assert.deepEqual(list(start().hub), ['b', 'c', 'a', 'd'])
})

test('a thread started by its first message gets its name from the model and an icon that suits it, unless one was chosen', async (t) => {
  const { hub, say, settled } = serve(t, { act: () => 'Sure.\n<chat-title>Trip to Rome</chat-title><chat-next></chat-next>' })
  say('one', 'Help me')
  say('two', 'Help me too', { thread: { icon: 'pet', color: 'red', goal: 'Walks' } })
  say('three', 'Help me three', { thread: { title: 'Mine' } })
  await settled()
  const look = (id) => (({ title, icon, goal }) => [title, icon, goal])(hub.look(id))
  assert.deepEqual([look('one'), look('two'), look('three')], [['Trip to Rome', 'travel', undefined], ['Trip to Rome', 'pet', 'Walks'], ['Mine', 'chat', undefined]])
})

test('a thread takes along only what it was opened about, and brings back its outcome', async (t) => {
  const { hub, main, say, settled, asked } = serve(t, { act: ({ profile }) => (profile === 'meldbot-report' ? 'We chose the blue one.' : 'Fine.') })
  const { id } = main()
  say(id, 'A very private matter')
  await settled()
  say('side', 'Which one', { origin: { chat: id, message: main().messages.at(-1).id, text: 'The two colours' } })
  await settled()
  const heard = JSON.stringify(asked.at(-1).messages)
  assert.match(heard, /opened this thread from the main chat[\s\S]*The two colours/)
  assert.doesNotMatch(heard, /private matter/)
  assert.deepEqual(await hub.report({ chat: 'side' }), { chat: id })
  await settled()
  const [from, told] = main().messages.slice(-2)
  assert.deepEqual([from.by, from.thread, told.text], ['thread', 'side', 'We chose the blue one.'])
  await assert.rejects(hub.report({ chat: 'none' }), { code: 'not-found' })
})

test('starting the main chat afresh keeps the old one as a thread, once', async (t) => {
  const { hub, main, say, settled, list } = serve(t)
  const { id } = main()
  hub.fresh({ chat: id, next: 'empty' })
  assert.equal(main().id, id, 'an empty one stays')
  say(id, 'Plan my garden')
  await settled()
  hub.fresh({ chat: id, next: 'new' })
  hub.fresh({ chat: id, next: 'new' })
  assert.deepEqual([main().id, main().messages, list()], ['new', [], [id]])
  assert.deepEqual([hub.look(id).title, hub.look(id).messages.length], ['Plan my garden', 2])
  assert.throws(() => hub.fresh({ chat: id, next: 'other' }), { code: 'conflict' })
})

test('chats from the time of several agents all stay: the latest of each on the side, older ones in the archive', (t) => {
  const agents = { 'agent-spark': { provider: 'a', model: '', custom: { name: 'Spark', role: 'Learning Spanish', shape: 'ghost', color: '#ffffff' } } }
  const saved = [
    talk('lead-old', { updatedAt: 1 }), talk('lead-named', { updatedAt: 2, named: true }), talk('lead', { updatedAt: 9 }),
    talk('byte-old', { agent: 'byte', updatedAt: 3 }), talk('byte', { agent: 'byte', updatedAt: 5 }),
    talk('spark-old', { agent: 'agent-spark', updatedAt: 4 }), talk('spark', { agent: 'agent-spark', updatedAt: 6 }),
    { id: 'bin', rev: 9, removed: 900, chat: talk('bin', { agent: 'byte', updatedAt: 8 }) },
  ]
  const { hub, main, list, start } = serve(t, { saved, agents })
  const check = (one) => {
    assert.equal(main(one).id, 'lead')
    assert.deepEqual(new Set(list(one)), new Set(['byte', 'spark', 'lead-named']))
    assert.deepEqual(new Set(list(one, true)), new Set(['lead-old', 'byte-old', 'spark-old']))
    const { title, goal, agent, former } = one.look('spark')
    assert.deepEqual([title, goal, agent, former], ['Learning Spanish', 'Learning Spanish', 'meldbot', 'Spark'])
    assert.deepEqual([one.look('byte').title, one.look('byte').goal], ['About byte', undefined])
    for (const { id, messages } of one.snapshot().chats) assert.deepEqual(messages.map(({ text }) => text), [`Ask ${id}`, `Say ${id}`])
  }
  check(hub)
  hub.restore({ chat: 'bin' })
  assert.equal(hub.look('bin').agent, 'meldbot')
  hub.remove({ chat: 'bin' })
  const order = list()
  hub.close()
  const { hub: again } = start()
  check(again)
  assert.deepEqual(list(again), order)
})

test('a device makes, changes and orders threads at once, and takes back what the server refuses', async (t) => {
  const { hub, chat } = serve(t)
  let api = createApi({ hub, chat })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!api) throw new TypeError('no network')
    return api(new Request(new URL(url, 'http://localhost'), init))
  })
  const mirror = await openMirror({ load: async () => ({}), save() {} })
  t.after(() => mirror.close())
  mirror.start()
  const until = async (ready) => {
    for (let left = 600; !ready(); left--) {
      assert.ok(left > 0, `timed out: ${ready}`)
      await pause()
    }
  }
  const ids = () => threadsOf(mirror.read().chats).map(({ id }) => id)
  for (const id of ['a', 'b', 'c']) await mirror.createThread(id, { title: `Thread ${id}`, goal: 'Help' })
  await until(() => ids().length === 3)
  const done = mirror.arrange(moved(ids(), 'c', 0))
  assert.deepEqual(ids(), ['c', 'a', 'b'], 'seen before the server answers')
  await done
  assert.deepEqual(threadsOf(hub.snapshot().chats).map(({ id }) => id), ['c', 'a', 'b'])
  await mirror.changeThread('a', { icon: 'pet', color: 'red' })
  await until(() => mirror.read().chats.find(({ id }) => id === 'a').icon === 'pet')

  api = null
  await assert.rejects(mirror.arrange(['b', 'a', 'c']))
  assert.deepEqual(ids(), ['c', 'a', 'b'])
})

test('work waiting for a busy thread survives a restart as something to try again, and goes away with the thread', async (t) => {
  const { hub, main, say, start, settled } = serve(t, { act: ({ messages }) => (messages.at(-1).text === 'Hold' ? new Promise(() => {}) : 'Done.') })
  for (const chat of ['slow', 'gone']) {
    hub.create({ chat, title: chat })
    say(chat, 'Hold', { message: { id: `hold-${chat}`, text: 'Hold' } })
  }
  await pause(20)
  for (const chat of ['slow', 'gone']) for (const task of ['One', 'Two']) hub.pass({ chat, from: main().id, task })
  hub.remove({ chat: 'gone' })
  hub.restore({ chat: 'gone' })
  for (const wrong of [{ chat: main().id, from: 'slow', task: 'x' }, { chat: 'slow', from: 'slow', task: 'x' }, { chat: 'slow', from: 'gone', task: '' }]) assert.throws(() => hub.pass(wrong), { code: 'invalid' })
  await pause(20)
  assert.equal(hub.look('gone').messages.some(({ by }) => by), false)
  hub.close()

  const { hub: again } = start()
  const left = again.look('slow').messages
  assert.deepEqual(left.filter(({ by }) => by).map(({ text, thread, delivery }) => [text, thread, delivery]), [['One', main(again).id, 'failed'], ['Two', main(again).id, 'failed']])
  again.retry({ chat: 'slow', after: left.at(-1).id })
  await settled(again)
  assert.equal(again.look('slow').messages.at(-1).text, 'Done.')
  assert.equal(again.look('gone').messages.some(({ by }) => by), false)
})

test('a thread that was given work is linked once, and the work says where it came from', () => {
  const chats = { a: talk('a'), b: talk('b', { messages: [], goal: 'Trips' }) }
  const deed = (kind, thread) => ({ id: `${kind}-${thread}`, kind, thread })
  const found = openedBy([deed('open_thread', 'a'), deed('command'), deed('message_thread', 'a'), deed('open_thread', 'b')], ({ thread }) => (thread ? { chat: chats[thread] } : undefined))
  assert.deepEqual(found.map(({ chat, note }) => [chat.id, note]), [['a', 'Passed on here · Say a'], ['b', 'Trips']])
  assert.deepEqual([passedFrom({ main: true, title: 'x' }), passedFrom(chats.a), passedFrom()], ['Passed on from the main chat', 'Passed on from: About a', 'Passed on from another chat'])
})

test('threads are listed by their place, and one that has none yet comes last', () => {
  const chats = [talk('b', { place: 1, updatedAt: 9 }), talk('new', { updatedAt: 1 }), talk('m', { main: true }), talk('a', { place: 0 }), talk('w', { workflow: 'x' }), talk('old', { place: 2, archived: true })]
  assert.deepEqual(threadsOf(chats).map(({ id }) => id), ['a', 'b', 'new'])
  assert.deepEqual(threadsOf(chats, true).map(({ id }) => id), ['old'])
  assert.deepEqual([moved(['a', 'b', 'c'], 'a', 2), moved(['a', 'b', 'c'], 'c', 0), moved(['a', 'b'], 'a', 0)], [['b', 'c', 'a'], ['c', 'a', 'b'], ['a', 'b']])
  assert.deepEqual(chats.slice(0, 3).map(nameOf), ['About b', 'About new', 'Meld Bot'])
  assert.deepEqual([hasOutcome(chats[0]), hasOutcome(chats[2]), hasOutcome({ ...chats[0], messages: [] })], [true, false, false])
  assert.equal(lastLine({ messages: [{ text: '**Bold** [link](https://a.b)\nmore' }, { text: 'step', step: 1 }] }), 'Bold link more')
})

test('a thread still called by its former agent is renamed by its topic, once, and the name stays only when the user wants it', async (t) => {
  let title = 'Stefan'
  const agents = { 'agent-stefan': { provider: 'a', model: '', custom: { name: 'Stefan', role: 'x' } }, 'agent-ola': { provider: 'a', model: '', custom: { name: 'Ola', role: 'x' } } }
  const old = (id, former, goal, more) => talk(id, { former, goal, title: former, named: true, icon: 'chat', color: 'blue', place: 0, ...more })
  const saved = [
    talk('lead', { main: true }), old('stocks', 'Stefan', 'giełda, spółki i dywidendy'), old('vague', 'Ola', 'Pomaga mi we wszystkich sprawach po kolei'),
    old('own', 'Stefan', 'Travel', { title: 'Stefan i ja' }),
  ]
  const { hub, start, settled, say, asked } = serve(t, { saved, agents, act: () => `Sure.\n<chat-title>${title}</chat-title><chat-next></chat-next>` })
  const look = (id, one = hub) => [one.look(id).title, one.look(id).named, one.look(id).former]
  assert.deepEqual([look('stocks'), hub.look('stocks').icon], [['Giełda', undefined, 'Stefan'], 'chart'])
  assert.deepEqual(look('vague'), ['Ola', undefined, 'Ola'])
  assert.deepEqual(look('own'), ['Stefan i ja', true, 'Stefan'])
  assert.deepEqual(['stocks', 'vague', 'own'].map((id) => hub.look(id).renamed?.from), ['Stefan', undefined, undefined])

  say('vague', 'Plan my week')
  await settled()
  assert.equal(hub.look('vague').title, 'Ola', 'the name of an agent is not a topic')
  title = 'Plan tygodnia'
  say('vague', 'And the next one')
  await settled()
  assert.equal(hub.look('vague').title, 'Plan tygodnia')
  title = 'Else'
  say('vague', 'Thanks')
  await settled()
  assert.equal(hub.look('vague').title, 'Plan tygodnia')
  assert.match(asked[0].instructions, /one to three words[\s\S]*Never just the name of a person or an agent/)

  hub.rename({ chat: 'stocks', title: 'Stefan' })
  hub.close()
  const { hub: again } = start()
  assert.deepEqual([look('stocks', again).slice(0, 2), look('vague', again)[0]], [['Stefan', true], 'Plan tygodnia'])
})

test('a purpose gives a name only when it begins with one', () => {
  assert.deepEqual(['giełda, spółki', 'Health and training', 'Zdrowie: dieta', 'Follow the companies I ask about.', '', undefined, 'x'.repeat(40)].map(topicOf), ['Giełda', 'Health and training', 'Zdrowie', undefined, undefined, undefined, undefined])
})

test('a name changed by the agent can be taken back, and the notice is gone once the user has moved on', async (t) => {
  const tools = createTools()
  t.after(() => tools.close())
  const { hub, say, settled } = serve(t, {
    tools, saved: [talk('main', { main: true }), talk('trip', { title: 'Oslo', icon: 'travel', color: 'blue', place: 0 }), talk('first', { title: 'Ask first', icon: 'chat', color: 'red', place: 1 })],
    act: async ({ tools, messages }) => {
      const title = /^Call it (.+)$/.exec(messages.at(-1).text)?.[1]
      if (title) await fetch(tools.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'rename_chat', arguments: { title } } }) })
      return 'Done.'
    },
  })
  const names = (id) => [hub.look(id).title, hub.look(id).renamed?.from]
  const ask = async (id, text) => {
    say(id, text)
    await settled()
    return names(id)
  }
  assert.deepEqual(await ask('trip', 'Call it Travel'), ['Travel', 'Oslo'])
  assert.deepEqual(await ask('trip', 'Thanks'), ['Travel', undefined])
  await ask('trip', 'Call it Norway')
  hub.keepName({ chat: 'trip' })
  assert.deepEqual(names('trip'), ['Norway', undefined])
  await ask('trip', 'Call it Trips')
  hub.rename({ chat: 'trip', title: 'Norway' })
  assert.deepEqual(names('trip'), ['Norway', undefined])
  assert.deepEqual(await ask('trip', 'Call it Other'), ['Norway', undefined], 'a name the user brought back stays')
  assert.deepEqual(await ask('first', 'Call it Garden'), ['Garden', undefined], 'the first real name replaces only a piece of the question')
})
