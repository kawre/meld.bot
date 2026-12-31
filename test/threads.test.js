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
import { above } from '../core/tree.js'
import { below, besides, hasOutcome, lastLine, mainOf, moved, nameOf, orderWith, passedFrom, pathTo, placesFor, rowsOf, threadsOf, treeOf } from '../src/lib/threads.ts'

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

  const tree = () => shape(treeOf(mirror.read().chats))
  const nested = mirror.nest('b', 'a')
  assert.equal(tree(), 'c a(b)', 'seen before the server answers')
  await nested
  await mirror.nest('c', 'b')
  await until(() => hub.look('c').parent === 'b' && tree() === 'a(b(c))')
  await assert.rejects(mirror.nest('a', 'c'), /not under one of its own/)
  assert.equal(tree(), 'a(b(c))')
  const gone = mirror.remove('b')
  assert.equal(tree(), 'a(c)', 'what hung under it moves up at once')
  await gone
  await until(() => !mirror.read().chats.some(({ id }) => id === 'b'))
  await mirror.restore({ ...talk('b'), parent: 'a' })
  await until(() => tree() === 'a(b(c))')
  await mirror.nest('c')
  await mirror.nest('b')
  await mirror.arrange(['c', 'a', 'b'])
  await until(() => tree() === 'c a b')

  api = null
  await assert.rejects(mirror.nest('b', 'a'))
  await assert.rejects(mirror.remove('a'))
  assert.equal(tree(), 'c a b')
  await assert.rejects(mirror.arrange(['b', 'a', 'c']))
  assert.deepEqual(ids(), ['c', 'a', 'b'])
})

/** The tree in short, e.g. `a(b(c) d) e`. */
const shape = (tree) => tree.map(({ chat, children }) => `${chat.id}${children.length > 0 ? `(${shape(children)})` : ''}`).join(' ')
const shapeOf = (hub, archived) => shape(treeOf(hub.snapshot().chats, archived))

test('threads hang under one another as deep as needed, and nothing gets lost', () => {
  const at = (id, parent, more) => talk(id, { ...(parent && { parent }), ...more })
  const list = (...all) => all.map((chat, place) => ({ place, ...chat }))
  const chats = list(at('a'), at('b', 'a'), at('c', 'b'), at('d', 'a'), at('e'), talk('m', { main: true }), at('f', 'm'), at('g', 'gone'))
  assert.equal(shape(treeOf(chats)), 'a(b(c) d) e f g')
  assert.deepEqual(rowsOf(treeOf(chats)).map(({ chat, depth, under, lines }) => [chat.id, depth, under?.id, lines]), [
    ['a', 0, undefined, []], ['b', 1, 'a', [true]], ['c', 2, 'b', [true, false]], ['d', 1, 'a', [false]], ['e', 0, undefined, []], ['f', 0, undefined, []], ['g', 0, undefined, []],
  ])
  assert.deepEqual(rowsOf(treeOf(chats), ['b', 'e']).map(({ chat }) => chat.id), ['a', 'b', 'd', 'e', 'f', 'g'])
  assert.deepEqual(rowsOf(treeOf(chats), ['a']).map(({ chat }) => chat.id), ['a', 'e', 'f', 'g'])
  assert.deepEqual(below(treeOf(chats)[0]).map(({ id }) => id), ['b', 'c', 'd'])
  assert.deepEqual([pathTo(chats, 'c'), pathTo(chats, 'a')], [['b', 'a'], []])

  const archived = chats.map((chat) => (['b', 'e'].includes(chat.id) ? { ...chat, archived: true } : chat))
  assert.equal(shape(treeOf(archived)), 'a(c d) f g', 'what hung under an archived one stays in sight, a level higher')
  assert.equal(shape(treeOf(archived, true)), 'b e')

  const long = list(...Array.from({ length: 1500 }, (_, index) => at(`n${index}`, index > 0 && `n${index - 1}`)))
  assert.equal(rowsOf(treeOf(long)).at(-1).depth, 1499)
})

test('a circle in damaged data is cut open instead of hiding threads', () => {
  const chats = [talk('a', { parent: 'c' }), talk('b', { parent: 'a' }), talk('c', { parent: 'b' }), talk('d', { parent: 'b' }), talk('self', { parent: 'self' })].map((chat, place) => ({ ...chat, place }))
  assert.deepEqual(new Set(rowsOf(treeOf(chats)).map(({ chat }) => chat.id)), new Set(['a', 'b', 'c', 'd', 'self']))
  assert.equal(rowsOf(treeOf(chats)).length, 5)
  assert.deepEqual(above('d', (id) => chats.find((chat) => chat.id === id)), ['b', 'a', 'c'])
})

test('threads change places among those beside them, and move only where no circle closes', () => {
  const chats = ['a', 'b', 'c', 'd', 'e'].map((id, place) => talk(id, { place, parent: { b: 'a', c: 'a', d: 'c' }[id] }))
  const tree = treeOf(chats)
  assert.deepEqual([besides(tree, 'b'), besides(tree, 'e'), besides(tree, 'none')], [['b', 'c'], ['a', 'e'], []])
  assert.deepEqual(orderWith(tree, moved(['b', 'c'], 'c', 0)), ['a', 'c', 'd', 'b', 'e'])
  assert.deepEqual(orderWith(tree, ['e', 'a']), ['e', 'a', 'b', 'c', 'd'])
  assert.equal(shape(tree), 'a(b c(d)) e', 'the tree itself stays as it was')
  assert.deepEqual(placesFor(chats, 'c').map(({ chat }) => chat.id), ['a', 'b', 'e'])
  assert.deepEqual(placesFor(chats, 'a').map(({ chat }) => chat.id), ['e'])
})

test('a thread opened from a thread hangs under it, and one opened from the main chat does not', async (t) => {
  const { hub, main, say, settled, start } = serve(t)
  hub.create({ chat: 'trips', title: 'Trips', origin: { chat: main().id } })
  hub.create({ chat: 'oslo', title: 'Oslo', origin: { chat: 'trips' } })
  say('hotel', 'Find a hotel', { origin: { chat: 'oslo', text: 'By the sea' } })
  hub.create({ chat: 'top', title: 'Top', origin: { chat: 'oslo' }, parent: null })
  hub.create({ chat: 'placed', title: 'Placed', parent: 'trips' })
  hub.create({ chat: 'lost', title: 'Lost', origin: { chat: 'nowhere' } })
  await settled()
  assert.equal(shapeOf(hub), 'trips(oslo(hotel) placed) top lost')
  hub.branch({ chat: 'hotel', after: hub.look('hotel').messages.at(-1).id, copy: 'copy' })
  assert.equal(hub.look('copy').parent, 'oslo', 'a copy stands beside the original')
  hub.close()
  assert.equal(shapeOf(start().hub), 'trips(oslo(hotel copy) placed) top lost')
})

test('a thread moves with everything under it, but never into a circle', (t) => {
  const { hub, main } = serve(t)
  for (const [chat, parent] of [['a'], ['b', 'a'], ['c', 'b'], ['d']]) hub.create({ chat, title: chat, parent })
  hub.change({ chat: 'b', parent: 'd' })
  assert.equal(shapeOf(hub), 'a d(b(c))')
  for (const parent of ['b', 'c', 'none', main().id]) assert.throws(() => hub.change({ chat: 'b', parent }), { code: 'conflict' })
  hub.change({ chat: 'b', icon: 'pet' })
  assert.equal(hub.look('b').parent, 'd', 'another change leaves its place alone')
  hub.change({ chat: 'b', parent: null })
  assert.equal(shapeOf(hub), 'a b(c) d')
  assert.throws(() => hub.change({ chat: main().id, parent: 'a' }), { code: 'invalid' })
})

test('threads under a deleted one move a level up and come back with it, and an archived one keeps them', (t) => {
  const { hub, start } = serve(t)
  for (const [chat, parent] of [['a'], ['b', 'a'], ['c', 'b'], ['d', 'b'], ['e']]) hub.create({ chat, title: chat, parent })
  hub.archive({ chat: 'b', archived: true })
  assert.deepEqual([shapeOf(hub), shapeOf(hub, true)], ['a(c d) e', 'b'])
  hub.archive({ chat: 'b', archived: false })
  assert.equal(shapeOf(hub), 'a(b(c d)) e')

  hub.remove({ chat: 'b' })
  assert.equal(shapeOf(hub), 'a(c d) e')
  hub.change({ chat: 'd', parent: 'e' })
  hub.remove({ chat: 'a' })
  assert.equal(shapeOf(hub), 'c e(d)')
  hub.restore({ chat: 'a' })
  hub.restore({ chat: 'b' })
  assert.equal(shapeOf(hub), 'a(b(c)) e(d)', 'one the user moved meanwhile stays there')
  assert.equal(hub.look('b').heirs, undefined)

  hub.remove({ chat: 'b' })
  hub.close()
  const { hub: again } = start()
  assert.equal(shapeOf(again), 'a(c) e(d)')
  again.restore({ chat: 'b' })
  assert.equal(shapeOf(again), 'a(b(c)) e(d)')
})

test('threads opened from other threads before there was a tree find their place in it, once', (t) => {
  const opened = (id, origin, note, more) => talk(id, { origin, messages: [{ id: `q-${id}`, role: 'user', text: 'x', note }, { id: `r-${id}`, role: 'assistant', text: 'y' }], ...more })
  const by = '[From Meldbot: the user opened this thread from'
  const saved = [
    talk('m', { main: true }), talk('a', { place: 0 }),
    opened('b', { chat: 'a', text: 'z' }, `${by} the chat "About a". This went along`, { place: 1 }),
    opened('c', { chat: 'b', text: 'z' }, '[From Meldbot: you opened this thread yourself from the chat "About b", because', { place: 2 }),
    opened('once-main', { chat: 'a', text: 'z' }, `${by} the main chat. This went along`, { place: 3 }),
    opened('copy', { chat: 'a', message: 'r-a' }, `${by} the chat "About a". This went along`, { place: 4 }),
  ]
  const { hub, start } = serve(t, { saved })
  assert.equal(shapeOf(hub), 'a(b(c)) once-main copy')
  hub.change({ chat: 'b', parent: null })
  hub.close()
  assert.equal(shapeOf(start().hub), 'a b(c) once-main copy')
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

test('work passed on to a thread says where it came from', () => {
  assert.deepEqual([passedFrom({ main: true, title: 'x' }), passedFrom(talk('a')), passedFrom()], ['Passed on from the main chat', 'Passed on from: About a', 'Passed on from another chat'])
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

  title = 'Dostęp do poczty'
  say('stocks', 'Can you read my mail')
  await settled()
  assert.equal(hub.look('stocks').title, 'Giełda', 'a passing question does not replace a name taken from the purpose')
  title = 'Stefan'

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
