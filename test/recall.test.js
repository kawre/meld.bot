import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createRecall, RECALL_LIMITS } from '../core/recall.js'
import { createSettings, plainVault } from '../server/settings.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'

const LIMITS = { keep: 400, exchanges: 2, step: 800, most: 2_400, part: 1_000, message: 300, notes: 600 }

async function until(ready) {
  for (let left = 1000; !ready(); left--) {
    assert.ok(left > 0, `timed out waiting for: ${ready}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

function temp(t) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-recall-'))
  const open = []
  t.after(async () => {
    for (const one of open.reverse()) one.close()
    await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  return { folder, use: (one) => (open.push(one), one) }
}

function serve({ folder, use }, { answer = () => 'Fine.', sum = () => '- noted', limits = LIMITS, clock } = {}) {
  const store = openStore(folder)
  const tools = use(createTools())
  const asked = []
  const summed = []
  const provider = {
    id: 'a', label: 'A', fields: [],
    async reply(request) {
      if (request.profile.endsWith('-recap')) {
        summed.push(request)
        const notes = await sum(request.messages[0].text, summed.length)
        return (async function* () { yield notes })()
      }
      asked.push(request)
      const call = async (method, params) => {
        const response = await fetch(request.tools.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
        return (await response.json()).result
      }
      return (async function* () { yield await answer(request, call) })()
    },
  }
  const chat = createChat({ providers: [provider], tools, recall: { open: (id) => recall.open(id) }, settings: createSettings({ store, providers: [provider], vault: plainVault }) })
  const recall = createRecall({ store, chat: () => chat, read: (id) => hub.look(id), limits, ...(clock && { now: clock }) })
  const hub = use(createHub({ chat, store, asks: createAsks(), recall }))
  const working = () => hub.titles().some(({ id, working }) => id === 'c' && working)
  async function say(text, more = {}) {
    const before = asked.length
    hub.send({ chat: 'c', message: { id: `m${before}-${crypto.randomUUID().slice(0, 8)}`, text, ...more } })
    await until(() => asked.length > before && !working())
    await recall.idle()
  }
  return { store, hub, recall, asked, summed, say }
}
const sizeOf = ({ messages }) => messages.reduce((sum, { text, files }) => sum + text.length + files.reduce((all, { data }) => all + data.length, 0), 0)
const wordy = (index) => `Message ${index}: ${'chatter '.repeat(20)}`

test('a long chat costs about the same with every message, and its old facts stay in the notes', async (t) => {
  const { hub, asked, summed, say } = serve(temp(t), {
    sum: (text) => ['- The dog is called Fig', ...(text.includes('Message 30') ? ['- Message 30 was said'] : [])].join('\n'),
  })
  await say('My dog is called Fig.')
  for (let index = 1; index <= 60; index++) await say(wordy(index))

  assert.equal(hub.look('c').messages.length, 122, 'every word stays in the chat')
  const sizes = asked.map(sizeOf)
  assert.ok(Math.max(...sizes) < 2_600, `at most ${Math.max(...sizes)}`)
  const last = asked.at(-1).messages
  assert.match(last[0].text, /your memory of the older part of this chat/)
  assert.match(last[0].text, /The dog is called Fig/)
  assert.equal(last.at(-1).text, wordy(60))
  assert.equal(last.some(({ text }) => text === wordy(10)), false)
  assert.ok(summed.length < 20, `one summary for several messages, not ${summed.length}`)
  assert.equal(summed[0].quiet, true)
  assert.equal(summed[0].tools, undefined)
  assert.match(summed[0].messages[0].text, /User: My dog is called Fig\./)
  assert.match(summed[1].messages[0].text, /<notes-\w+>\n- The dog is called Fig/, 'the next notes build on the last ones')
})

test('an ordinary chat stays whole for dozens of exchanges, and one summary then makes room for as many more', async (t) => {
  const { asked, summed, say } = serve(temp(t), { answer: () => 'a'.repeat(2_700), limits: RECALL_LIMITS })
  const after = []
  for (let index = 1; index <= 110; index++) {
    const before = summed.length
    await say(`Question ${index} ${'q'.repeat(480)}`)
    if (summed.length > before) after.push(index)
  }
  assert.equal(after.length, 2)
  assert.ok(after[0] >= 50, `the first summary came after ${after[0]} exchanges`)
  assert.ok(after[1] - after[0] >= 35, `the next one came ${after[1] - after[0]} exchanges later`)
  assert.equal(summed.length, 2, 'one summary takes in everything that waits')
  assert.match(asked[after[0] - 1].messages[0].text, /^Question 1 /)
  assert.match(summed[0].instructions, /strictly under 16,000/)
  assert.equal(RECALL_LIMITS.notes, 16_000)
})

test('between summaries the model sees the same beginning, so kept sessions and caches still fit', async (t) => {
  const { asked, summed, say } = serve(temp(t))
  let same = 0
  let changed = 0
  for (let index = 1; index <= 40; index++) {
    await say(wordy(index))
    const [before, after] = asked.slice(-2).map(({ messages }) => messages.map(({ text }) => text))
    if (!after) continue
    if (JSON.stringify(after.slice(0, before.length)) === JSON.stringify(before)) same++
    else changed++
  }
  assert.ok(changed <= summed.length, 'only a summary changes it')
  assert.ok(same > changed * 2)
})

test('a chat shows how close it is to its next notes and starts over once they are written', async (t) => {
  const { hub, summed, say } = serve(temp(t))
  const seen = []
  hub.subscribe((event) => seen.push(...(event?.chats ?? []).map(({ filled }) => filled)))
  let before = 0
  for (let index = 1; index <= 40; index++) {
    const notes = summed.length
    await say(wordy(index))
    const { filled } = hub.look('c')
    if (summed.length > notes) assert.ok(filled < 60, `${filled}% right after the notes`)
    else assert.ok(filled >= before && filled < 100, `${filled}% after ${before}%`)
    before = filled
  }
  assert.ok(summed.length > 2)
  assert.equal(seen.filter((filled, index) => filled === 100 && seen[index - 1] !== 100).length, summed.length, 'the notes begin exactly at 100%')

  const { messages } = hub.look('c')
  hub.branch({ chat: 'c', after: messages.at(-1).id, copy: 'late' })
  assert.equal(hub.look('late').filled, hub.look('c').filled)
})

test('messages left out for lack of notes are not counted as summed up', () => {
  const history = Array.from({ length: 40 }, (_, index) => ({ id: `m${index}`, role: index % 2 ? 'assistant' : 'user', text: 'x'.repeat(200) }))
  const recall = createRecall({ store: { readRecap: () => undefined }, chat: () => null, read: () => null, limits: LIMITS })
  const { messages, compacted } = recall.view('c', history)
  assert.ok(messages.length < 40)
  assert.equal(compacted, undefined)
})

test('a short chat goes to the model as it is, without notes', async (t) => {
  const seen = []
  const { asked, summed, say } = serve(temp(t), {
    async answer(request, call) {
      seen.push(...(await call('tools/list')).tools.map(({ name }) => name))
      return 'Fine.'
    },
  })
  await say('Hi')
  await say('And this')
  assert.deepEqual(asked.at(-1).messages.map(({ text }) => text), ['Hi', 'Fine.', 'And this'])
  assert.equal(summed.length, 0)
  assert.ok(seen.includes('search_chat'), 'other chats can be searched from the start')
})

test('when notes cannot be written the chat still fits, nothing is lost and the model is not asked again and again', async (t) => {
  t.mock.method(console, 'error', () => {})
  let at = Date.now()
  let works = false
  const { hub, asked, summed, store, say } = serve(temp(t), { clock: () => at, sum: () => (works ? '- back again' : '') })
  for (let index = 1; index <= 40; index++) await say(wordy(index))
  assert.equal(summed.length, 1)
  assert.ok(Math.max(...asked.map(sizeOf)) < 3_600)
  assert.match(asked.at(-1).messages[0].text, /not summed up yet/)
  assert.equal(asked.at(-1).messages.at(-1).text, wordy(40))
  assert.equal(hub.look('c').messages.length, 80)

  works = true
  at += 11 * 60_000
  await say('Try now')
  await say('And again')
  assert.match(asked.at(-1).messages[0].text, /- back again/)
  assert.doesNotMatch(asked.at(-1).messages[0].text, /not summed up yet/)
  assert.ok(store.readRecap('c'))
})

test('an old chat is summed up in parts, each ending with an answer', async (t) => {
  const space = temp(t)
  const messages = Array.from({ length: 60 }, (_, index) => ({ id: `m${index}`, role: index % 2 ? 'assistant' : 'user', text: `${index % 2 ? 'Answer' : 'Question'} ${index} ${'x'.repeat(index % 2 ? 150 : 60)}`, at: 1, ...(index % 2 === 0 && { delivery: 'received' }) }))
  const store = openStore(space.folder)
  store.writeChat({ id: 'c', rev: 1, removed: null, chat: { id: 'c', title: 'C', updatedAt: 1, messages } })
  store.close()
  const { summed, say } = serve(space)
  await say('Back again')
  assert.ok(summed.length > 3)
  const parts = summed.map(({ messages: [{ text }] }) => [...text.matchAll(/(Question|Answer) (\d+)/g)].map(([, kind, number]) => [kind, Number(number)]))
  for (const part of parts) assert.deepEqual([part[0][0], part.at(-1)[0]], ['Question', 'Answer'])
  assert.deepEqual(parts.flat().map(([, number]) => number), parts.flat().map((_, index) => index), 'nothing is skipped or repeated')
})

test('a much shorter answer does not replace the notes', async (t) => {
  t.mock.method(console, 'error', () => {})
  const good = `- ${'fact '.repeat(60)}`.trim()
  const { store, summed, say } = serve(temp(t), { sum: (_, count) => (count === 1 ? good : 'I cannot help with that.') })
  for (let index = 1; index <= 30; index++) await say(wordy(index))
  assert.equal(summed.length, 2)
  assert.equal(store.readRecap('c').text, good)
})

test('an agent finds what was said long ago, whole and with the files', async (t) => {
  const found = []
  const ask = []
  const { say } = serve(temp(t), {
    async answer(_, call) {
      while (ask.length > 0) {
        const { content, isError } = await call('tools/call', { name: 'search_chat', arguments: ask.shift() })
        found.push(isError ? `ERROR ${content[0].text}` : content[0].text ?? content[0])
      }
      return 'Fine.'
    },
  })
  await say('Kupiłem rower w Łodzi za 1200 zł.')
  await say('To jest lista', { files: [{ name: 'list.txt', kind: 'text', data: `start ${'x'.repeat(9_000)} the hidden pineapple` }, { name: 'cat.png', kind: 'image', data: 'data:image/png;base64,AAAA' }] })
  for (let index = 1; index <= 20; index++) await say(wordy(index))

  ask.push({ words: 'rowerem lodz' }, { message: 1 }, { words: 'pineapple' }, { message: 3 }, { message: 3, from: 8_000 }, { message: 3, picture: 1 }, { words: 'helicopter' }, { message: 999 }, {})
  await say('Look')
  const [bike, whole, fruit, start, rest, picture, nothing, missing, empty] = found
  assert.match(bike, /#1 \([\d-]+, the user\): Kupiłem rower w Łodzi za 1200 zł\./)
  assert.match(whole, /^#1 .*1200 zł\.\n\n#2 .*, you\): Fine\./)
  assert.match(fruit, /#3 .*the hidden pineapple/)
  assert.match(start, /This message goes on\. To read more, give message 3 and from 8000/)
  assert.match(rest, /the hidden pineapple/)
  assert.equal(picture.type, 'image')
  assert.equal(picture.data, 'AAAA')
  assert.match(nothing, /Nothing in this chat matches/)
  assert.match(missing, /^ERROR There is no such message/)
  assert.match(empty, /^ERROR Give `words` or `message`/)
})

test('a large file stops travelling with every message after a few exchanges', async (t) => {
  const { asked, say } = serve(temp(t))
  await say('Read this', { files: [{ name: 'big.txt', kind: 'text', data: 'data '.repeat(1_000) }] })
  await say('What is in it?')
  assert.ok(sizeOf(asked.at(-1)) > 5_000)
  await say('Thanks')
  await say('Something else')
  await say('And one more')
  assert.ok(sizeOf(asked.at(-1)) < 2_000)
})

test('a copy of a chat remembers the older part too, and one from before the notes does not', async (t) => {
  const { hub, store, asked, say } = serve(temp(t))
  for (let index = 1; index <= 20; index++) await say(wordy(index))
  const { messages } = hub.look('c')
  hub.branch({ chat: 'c', after: messages.at(-1).id, copy: 'late' })
  hub.branch({ chat: 'c', after: messages[1].id, copy: 'early' })
  assert.deepEqual(store.readRecap('late'), store.readRecap('c'))
  assert.equal(store.readRecap('early'), undefined)

  const before = asked.length
  hub.edit({ chat: 'c', message: messages.at(-2).id, next: { id: 'again', text: 'Asked anew' }, copy: 'edited' })
  await until(() => asked.length > before)
  assert.match(asked.at(-1).messages[0].text, /- noted/)
})

test('notes survive a restart and go away together with the chat', async (t) => {
  const space = temp(t)
  const first = serve(space)
  for (let index = 1; index <= 20; index++) await first.say(wordy(index))
  const notes = first.store.readRecap('c')
  first.hub.close()

  const second = serve(space)
  assert.deepEqual(second.store.readRecap('c'), notes)
  await second.say('Still there?')
  assert.match(second.asked[0].messages[0].text, /- noted/)
  second.hub.remove({ chat: 'c' })
  assert.ok(second.store.readRecap('c'), 'the chat can still be restored')
  second.hub.close()

  const store = openStore(space.folder)
  const row = store.readChats().find(({ id }) => id === 'c')
  store.writeChat({ ...row, removed: 1 })
  store.close()
  assert.equal(serve(space).store.readRecap('c'), undefined)
})

test('a chat is saved message by message, and only what changed is written', (t) => {
  const { folder, use } = temp(t)
  const store = openStore(folder)
  const messages = Array.from({ length: 100 }, (_, index) => ({ id: `m${index}`, role: index % 2 ? 'assistant' : 'user', text: `Text ${index}` }))
  const chat = { id: 'c', title: 'C', updatedAt: 1, messages }
  store.writeChat({ id: 'c', rev: 1, removed: null, chat })
  const written = t.mock.method(JSON, 'stringify')
  const next = { ...chat, messages: [...messages.with(98, { ...messages[98], reactions: { user: '👍' } }), { id: 'm100', role: 'user', text: 'New' }] }
  store.writeChat({ id: 'c', rev: 2, removed: null, chat: next })
  assert.equal(written.mock.callCount(), 3, 'the chat itself, the reaction and the new message')
  written.mock.restore()
  const shorter = { ...next, messages: next.messages.slice(0, 99) }
  store.writeChat({ id: 'c', rev: 3, removed: null, chat: shorter })
  store.close()

  const again = use(openStore(folder))
  assert.deepEqual(again.readChats(), [{ id: 'c', rev: 3, removed: null, chat: shorter }])
  again.writeChat({ id: 'c', rev: 4, removed: 1, chat: null })
  assert.deepEqual(again.readChats(), [{ id: 'c', rev: 4, removed: 1, chat: null }])
})

test('a write that fails halfway leaves the chat as it was, and the next one saves everything', (t) => {
  const { folder, use } = temp(t)
  const store = openStore(folder)
  const chat = { id: 'c', title: 'C', updatedAt: 1, messages: [{ id: 'a', role: 'user', text: 'First' }] }
  store.writeChat({ id: 'c', rev: 1, removed: null, chat })
  const loop = { id: 'b', role: 'assistant', text: 'Bad' }
  loop.self = loop
  const good = { id: 'x', role: 'assistant', text: 'Second' }
  assert.throws(() => store.writeChat({ id: 'c', rev: 2, removed: null, chat: { ...chat, title: 'D', messages: [...chat.messages, good, loop] } }))
  assert.deepEqual(store.readChats()[0], { id: 'c', rev: 1, removed: null, chat })
  const next = { ...chat, messages: [...chat.messages, good] }
  store.writeChat({ id: 'c', rev: 3, removed: null, chat: next })
  store.close()
  assert.deepEqual(use(openStore(folder)).readChats()[0].chat, next)
})

test('a database from before keeps all its chats', (t) => {
  const { folder, use } = temp(t)
  const chats = [
    { id: 'c', title: 'Zażółć "gęślą"', updatedAt: 5, messages: Array.from({ length: 12 }, (_, index) => ({ id: `m${index}`, role: 'user', text: `Line\n${index} 🐕 "x"`, files: [{ name: 'a.txt', kind: 'text', data: '\\ \u0000' }] })) },
    { id: 'empty', title: 'Empty', updatedAt: 1, messages: [] },
  ]
  const db = new DatabaseSync(path.join(folder, 'meldbot.db'))
  db.exec(`CREATE TABLE chats (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, removed INTEGER, data TEXT) STRICT;
    CREATE TABLE docs (name TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
    CREATE TABLE papers (id TEXT PRIMARY KEY, at INTEGER NOT NULL, card TEXT NOT NULL, reading TEXT NOT NULL, data BLOB NOT NULL) STRICT;
    INSERT INTO docs VALUES ('id', '"old-id"');
    PRAGMA user_version = 1`)
  const put = db.prepare('INSERT INTO chats VALUES (?, ?, ?, ?)')
  chats.forEach((chat, index) => put.run(chat.id, index + 1, null, JSON.stringify(chat)))
  put.run('gone', 9, 3, null)
  db.close()

  const expected = [...chats.map((chat, index) => ({ id: chat.id, rev: index + 1, removed: null, chat })), { id: 'gone', rev: 9, removed: 3, chat: null }]
  const store = openStore(folder)
  assert.equal(store.id, 'old-id')
  assert.deepEqual(store.readChats(), expected)
  store.close()
  assert.deepEqual(use(openStore(folder)).readChats(), expected, 'the change happens once')
})

test('a thread is found by its name, its purpose and the name of its former agent, unless it was removed', () => {
  const said = (text) => ({ messages: [{ id: 'q', role: 'user', text, at: 1 }, { id: 'a', role: 'assistant', text: 'Fine.', at: 2 }] })
  const all = { main: said('Hello'), trips: said('We fly to Oslo.'), stocks: said('What about dividends?'), gone: said('Nothing') }
  const chats = () => [
    { id: 'main', title: 'Meld Bot', main: true }, { id: 'trips', title: 'Podróże', goal: 'Plan trips to Norway', updatedAt: 1 },
    { id: 'stocks', title: 'Giełda', former: 'Stefan', archived: true, updatedAt: 2 }, { id: 'gone', title: 'Podróże', removed: true },
  ]
  const recall = createRecall({ store: {}, chat: () => ({}), read: (id) => all[id], chats })
  const search = (words, chat = 'all') => recall.open('main').call({ chat, words })
  assert.match(search('podróż'), /^No message matches, but a thread does\.[\s\S]*Thread trips "Podróże"; for: Plan trips to Norway; its latest question is message 1$/)
  assert.doesNotMatch(search('podróż'), /gone/)
  assert.match(search('Norway'), /Thread trips/)
  assert.match(search('Stefan dividends'), /^Messages found: 1\.[\s\S]*Thread stocks "Giełda", archived, once called "Stefan"[\s\S]*What about dividends\?/)
  assert.doesNotMatch(search('dividends'), /Stefan/)
  assert.match(search('Meld Bot'), /^Nothing in any chat matches/)
  assert.match(search('podróż', 'this'), /^Nothing in this chat matches/)
})

test('another chat tells what was settled in a thread, from its notes', () => {
  const said = (...texts) => ({ messages: texts.map((text, index) => ({ id: `m${index}`, role: index % 2 ? 'assistant' : 'user', text, at: index + 1 })) })
  const all = { main: said('Hello', 'Hi'), trip: said('Where to?', 'North.', 'Cheaper?', 'Yes.'), bare: said('Hm', 'Hm') }
  const briefs = { trip: { upto: 'm1', gist: 'Norway in July, hotel chosen', text: '## Plan\n- Hotel Fjord' }, main: { upto: 'm1', gist: 'Many things', text: '- Sold the car' } }
  const chats = () => [{ id: 'main', title: 'Meld Bot', main: true }, { id: 'trip', title: 'Travel' }, { id: 'bare', title: 'Bare' }, { id: 'gone', title: 'Gone', removed: true }]
  const recall = createRecall({ store: { readBrief: (id) => briefs[id] }, chat: () => ({}), read: (id) => all[id], chats })
  const look = (input, from = 'main') => recall.open(from).call(input)
  assert.match(look({ chat: 'all', words: 'hotels in Norway' }), /Thread trip "Travel"; now: Norway in July, hotel chosen; its latest question is message 3$/)
  const read = look({ chat: 'trip' })
  assert.match(read, /Your notes on it:\n## Plan\n- Hotel Fjord[\s\S]*Messages from number 3 on are newer/)
  assert.match(read, /not a permission/)
  assert.match(look({ chat: 'main' }, 'trip'), /^The main chat main[\s\S]*Sold the car/)
  assert.doesNotMatch(look({ chat: 'main' }, 'trip'), /are newer/)
  assert.match(look({ chat: 'bare' }), /There are no notes on it yet/)
  assert.throws(() => look({ chat: 'gone' }), /no such chat/)
  assert.throws(() => look({ chat: 'this' }), /Give `words` or `message`/)
  assert.throws(() => look({ chat: 'all' }), /Give `words` or `message`/)
})

test('a chat gets a short list of the latest threads, in the order the user gave them', () => {
  const briefs = { trip: { upto: 'x', gist: 'Oslo in July,\nhotel chosen', text: '- Hotel Fjord' } }
  const threads = [
    { id: 'main', title: 'Meld Bot', main: true, updatedAt: 99 }, { id: 'stocks', title: 'Giełda', goal: 'Follow my companies', place: 1, updatedAt: 50 },
    { id: 'trip', title: 'Podróże', goal: 'Plan trips', place: 0, updatedAt: 10 }, { id: 'new', title: 'Trening', updatedAt: 60 },
    { id: 'old', title: 'Remont', archived: true, updatedAt: 90 }, { id: 'gone', title: 'Kuchnia', removed: true, updatedAt: 90 }, { id: 'agent', title: 'Stefan', former: 'Stefan', updatedAt: 90 },
  ]
  let all = threads
  const { list } = createRecall({ store: { readBrief: (id) => briefs[id] }, chat: () => ({}), read: () => null, chats: () => all })
  const [head, ...lines] = list('main').split('\n')
  assert.match(head, /not a request/)
  assert.deepEqual(lines, ['- "Podróże", for: Plan trips; now: Oslo in July, hotel chosen', '- "Giełda", for: Follow my companies', '- "Trening"]'])
  assert.doesNotMatch(list('trip'), /Podróże|Meld Bot/)

  const before = list('main')
  all = threads.map((one) => (one.id === 'trip' ? { ...one, updatedAt: 70 } : one))
  assert.equal(list('main'), before, 'a new message alone does not change it')

  all = Array.from({ length: 30 }, (_, index) => ({ id: `t${index}`, title: `Thread ${index}`, goal: 'long purpose '.repeat(40), place: index, updatedAt: index }))
  const long = list('main')
  assert.ok(long.length <= 2_400, `${long.length} characters`)
  assert.deepEqual(long.match(/Thread \d+/g), Array.from({ length: 12 }, (_, index) => `Thread ${index + 18}`))
  for (const { id } of all) briefs[id] = { upto: 'x', gist: `Stands at ${id} ${'and so on '.repeat(12)}` }
  assert.equal(list('main').match(/for: long purpose .*?…; now: Stands at t\d+/g).length, 12, 'neither the purpose nor the state pushes the other out')
  all = threads.slice(0, 1)
  assert.equal(list('main'), '')
})

test('a thread can be looked up by the name on the list, and two of the same name are told apart', () => {
  const chats = () => [
    { id: 'main', title: 'Meld Bot', main: true }, { id: 'trip', title: 'Podróże' }, { id: 'old', title: 'Podróże', archived: true },
    { id: 'a', title: 'Remont', goal: 'Kitchen' }, { id: 'b', title: 'Remont', goal: 'Bathroom' }, { id: 'gone', title: 'Trening', removed: true },
  ]
  const recall = createRecall({ store: { readBrief: (id) => ({ text: `Notes of ${id}` }) }, chat: () => ({}), read: () => ({ messages: [] }), chats })
  const look = (chat) => recall.open('main').call({ chat })
  assert.match(look('podroze'), /Notes of trip/)
  assert.throws(() => look('Remont'), /Several threads[\s\S]*Thread a [\s\S]*Kitchen[\s\S]*Thread b [\s\S]*Bathroom/)
  assert.throws(() => look('Trening'), /no such chat/)
})

test('looking into other chats stays short: a few hits from each, and a limit for one reply', () => {
  const said = (count, text) => ({ messages: Array.from({ length: count }, (_, index) => ({ id: `m${index}`, role: 'user', text, at: index })) })
  const all = { main: said(5, 'Oslo here'), trip: said(9, 'Oslo there'), long: said(3, 'word '.repeat(2_000)) }
  const chats = () => [{ id: 'main', title: 'Meld Bot', main: true }, { id: 'trip', title: 'Podróże' }, { id: 'long', title: 'Długi' }]
  const recall = createRecall({ store: {}, chat: () => ({}), read: (id) => all[id], chats })
  const everywhere = recall.open('main').call({ chat: 'all', words: 'Oslo' })
  assert.deepEqual([everywhere.match(/Chat main/g).length, everywhere.match(/Chat trip/g).length], [3, 3])
  assert.match(everywhere, /^Messages found: 14, the best 6 of them/)
  assert.equal(recall.open('trip').call({ words: 'Oslo' }).match(/^#/gm).length, 8, 'one chat alone gives all it can')

  const often = recall.open('main')
  for (let count = 0; count < 8; count++) often.call({ chat: 'trip', words: 'Oslo' })
  assert.throws(() => often.call({ chat: 'trip', words: 'Oslo' }), /No more looking into other chats/)
  assert.match(often.call({ words: 'Oslo' }), /Messages found: 5/)

  const much = recall.open('main')
  for (let count = 0; count < 3; count++) much.call({ chat: 'long', message: 1 })
  assert.throws(() => much.call({ chat: 'long', message: 1 }), /No more looking into other chats/)
})

test('the list goes beside the memory to every model, and never into the instructions', async () => {
  let list = '[The threads: "Podróże"]'
  const asked = []
  const kinds = [{ id: 'plain' }, { id: 'rereads', rereads: true }, { id: 'keeps', keeps: true }]
  for (const kind of kinds) {
    const provider = { ...kind, label: 'A', fields: [], reply: async (request) => (asked.push(request), (async function* () { yield 'Fine.' })()) }
    const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) }, recall: { open() {}, list: (id) => (id === 'c' ? list : '') } })
    const ask = async (chatId) => { for await (const _ of await chat.reply({ chat: chatId, messages: [{ role: 'user', text: 'Hi', files: [] }] }, new AbortController().signal)); return asked.at(-1) }
    list = '[The threads: "Podróże"]'
    const first = await ask('c')
    const place = { plain: first.messages.at(-1).note, rereads: first.reminder, keeps: first.opening?.join() }
    assert.match(place[kind.id], /The threads: "Podróże"/)
    assert.deepEqual(Object.keys(place).filter((id) => String(place[id]).includes('The threads')), [kind.id], 'said once')
    list = '[The threads: "Giełda"]'
    assert.equal((await ask('c')).instructions, first.instructions)
    assert.doesNotMatch(JSON.stringify(await ask('')), /The threads/)
  }
})

test('a thread kept to itself is not seen from other chats, and sees them itself', () => {
  const said = (text) => ({ messages: [{ id: 'q', role: 'user', text, at: 1 }] })
  const all = { main: said('Oslo is nice'), own: said('Oslo hurts'), trip: said('Oslo trip') }
  const chats = () => [{ id: 'main', title: 'Meld Bot', main: true, updatedAt: 1 }, { id: 'own', title: 'Zdrowie', goal: 'Oslo', local: true, updatedAt: 2 }, { id: 'trip', title: 'Podróże', updatedAt: 3 }]
  const recall = createRecall({ store: { readBrief: (id) => ({ gist: `Gist of ${id}`, text: `Notes of ${id}` }) }, chat: () => ({}), read: (id) => all[id], chats })
  assert.doesNotMatch(recall.list('main'), /Zdrowie/)
  assert.doesNotMatch(recall.open('main').call({ chat: 'all', words: 'Oslo' }), /hurts|Zdrowie/)
  for (const chat of ['own', 'Zdrowie']) assert.throws(() => recall.open('trip').call({ chat }), /no such chat/)
  assert.match(recall.open('own').call({ chat: 'all', words: 'Oslo' }), /hurts[\s\S]*trip|trip[\s\S]*hurts/)
  assert.match(recall.open('own').call({ chat: 'trip' }), /Notes of trip/)
})
