// Emoji reactions: what counts as one, two devices, what the model is told, and what happens to them when a chat changes.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { readEmoji } from '../core/emoji.js'
import { createHub } from '../core/hub.js'
import { keepReactions, looksLikeEmoji, tell, withReaction } from '../core/reactions.js'
import { createAcpProvider } from '../providers/acp.js'
import { toParts } from '../providers/transcript.js'
import { createApi } from '../server/api.js'
import { createTools } from '../server/tools.js'
import { openStore } from '../server/store.js'
import { openMirror } from '../src/lib/mirror.ts'

const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(ready, what = String(ready)) {
  for (let left = 1000; !ready(); left--) {
    assert.ok(left > 0, `timed out waiting for: ${what}`)
    await pause()
  }
}

/** A server whose replies the test dictates, with Meldbot's own tools. */
function serve(t, { tools: withTools = false } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-reactions-'))
  const open = []
  t.after(async () => {
    for (const one of open.reverse()) one.close()
    await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const use = (one) => (open.push(one), one)
  const talks = []
  const provider = {
    id: 'a', label: 'A', fields: [],
    async reply(request, _config, signal) {
      const queue = []
      let wake = () => {}
      const push = (part) => {
        queue.push(part)
        wake()
      }
      talks.push({ request, say: push, end: () => push(null) })
      signal.addEventListener('abort', () => push(null))
      const stream = (async function* () {
        for (;;) {
          while (queue.length === 0) await new Promise((resolve) => (wake = resolve))
          const part = queue.shift()
          if (part === null) return
          yield part
        }
      })()
      return { [Symbol.asyncIterator]: () => stream, steer: (message) => talks.at(-1).steered = message }
    },
  }
  const tools = withTools ? use(createTools()) : undefined
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) }, tools })
  let ids = 0
  const hub = use(createHub({ chat, store: openStore(folder), asks: createAsks(), newId: () => `s${++ids}` }))
  const api = createApi({ hub, chat })
  const real = globalThis.fetch
  const net = { down: false }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).startsWith('http://127.0.0.1:')) return real(url, init)
    if (net.down) throw new TypeError('no network')
    return api(new Request(new URL(url, 'http://localhost'), init))
  })
  async function device() {
    let cache = {}
    const mirror = use(await openMirror({ load: async () => cache, save: (next) => void (cache = next) }))
    mirror.start()
    await until(() => mirror.read().online)
    return mirror
  }
  const saved = (id = 'c') => hub.snapshot().chats.find((one) => one.id === id)
  const say = (text, id = 'c') => hub.send({ chat: id, message: { id: text.replaceAll(' ', '-'), text } })
  /** Ends the reply number `n` with a text. */
  async function answer(n, text = 'Done') {
    await until(() => talks.length > n)
    talks[n].say(text)
    talks[n].end()
    await until(() => !hub.working)
  }
  return { hub, api, talks, device, saved, say, answer, net }
}

/** One call of Meldbot's tools, the way a program makes it. */
async function rpc({ url }, method, params) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  return (await response.json()).result
}
const reactWith = async (tools, emoji) => {
  const { content, isError } = await rpc(tools, 'tools/call', { name: 'react', arguments: { emoji } })
  return isError ? `ERROR ${content[0].text}` : content[0].text
}

test('a reaction is exactly one emoji', () => {
  for (const emoji of ['👍', '👍🏽', '🇵🇱', '👨‍👩‍👧', '❤️', '1️⃣', '🏴󠁧󠁢󠁳󠁣󠁴󠁿']) {
    assert.equal(readEmoji(emoji), emoji)
    assert.ok(looksLikeEmoji(emoji), emoji)
  }
  // The invisible mark left out or added in excess.
  assert.equal(readEmoji('❤'), '❤️')
  assert.equal(readEmoji('👍\uFE0F'), '👍')
  for (const wrong of ['', 'a', '1', ':)', '👍👍', '👍 ', ' 👍', 'ok 👍', 'x'.repeat(100), null, undefined, 7, ['👍']]) assert.equal(readEmoji(wrong), null, String(wrong))
  for (const wrong of ['', 'a', '1', ':)', '👍 ']) assert.ok(!looksLikeEmoji(wrong), wrong)
})

test('setting, replacing and removing a reaction', () => {
  const message = { id: 'm' }
  const liked = withReaction(message, 'user', '👍')
  assert.deepEqual(liked.reactions, { user: '👍' })
  assert.equal(withReaction(liked, 'user', '👍'), liked)
  assert.equal(withReaction(message, 'user', null), message)
  const both = withReaction(liked, 'meldbot', '🎉')
  assert.deepEqual(withReaction(both, 'user', '❤️').reactions, { meldbot: '🎉', user: '❤️' })
  assert.deepEqual(withReaction(both, 'user', null).reactions, { meldbot: '🎉' })
  assert.ok(!('reactions' in withReaction(liked, 'user', null)))
  assert.deepEqual(keepReactions([], [liked]), [liked])
  assert.ok(!('reactions' in keepReactions([message], [liked])[0]))
})

test('the note names only new reactions, with the first words of the message', () => {
  const long = 'This is a rather long first answer that goes on and on'
  const chat = [
    { id: '1', role: 'user', text: '', files: [{ name: 'a.png' }], reactions: { user: '😮' } },
    { id: '2', role: 'assistant', text: long, reactions: { user: '👍', meldbot: '🎉' } },
    { id: '3', role: 'assistant', text: '', reactions: { user: '🙏' } },
    { id: '4', role: 'user', text: 'Next' },
  ]
  const told = tell(chat)
  assert.equal(told.at(-1).note, [
    '[The user reacted with 😮 to their own message with the file "a.png"]',
    '[The user reacted with 👍 to your message "This is a rather long first answer that…"]',
    '[The user reacted with 🙏 to your message]',
  ].join('\n'))
  assert.deepEqual(told.slice(0, 3).map(({ heard }) => heard), ['😮', '👍', '🙏'])
  assert.equal(tell(told), told)
})

test('the note is a part of what the model reads, apart from the words', () => {
  const messages = [{ role: 'user', text: 'one', files: [], note: '[earlier]' }, { role: 'assistant', text: 'two', files: [] }, { role: 'user', text: 'three', files: [], note: '[now]' }]
  const [history, note, text] = toParts(messages)
  assert.match(history.text, /User: \[earlier\] one/)
  assert.deepEqual([note.text, text.text], ['[now]', 'three'])
})

test('a reaction and the suggested next message do not remove each other', async (t) => {
  const { hub, talks, saved, say, answer } = serve(t)
  say('Question')
  await until(() => talks.length > 0)
  // Put on the question while the reply is on its way.
  hub.react({ chat: 'c', message: 'Question', emoji: '🙏' })
  await answer(0, 'Done\n<chat-title></chat-title><chat-next>Tell me more</chat-next>')
  assert.deepEqual([saved().messages[0].reactions, saved().next], [{ user: '🙏' }, 'Tell me more'])
  hub.react({ chat: 'c', message: saved().messages.at(-1).id, emoji: '👍' })
  assert.deepEqual([saved().messages.at(-1).reactions, saved().next], [{ user: '👍' }, 'Tell me more'])
})

test('two devices see a reaction at once, without the chat moving or turning unread', async (t) => {
  const { device, saved, say, answer, net, hub, api } = serve(t)
  say('Question')
  await answer(0)
  hub.read({ chat: 'c' })
  const phone = await device()
  const pc = await device()
  const reply = saved().messages.at(-1).id
  const before = saved()

  const sent = phone.react('c', reply, '👍')
  assert.equal(phone.read().chats[0].messages.at(-1).reactions.user, '👍')
  await sent
  await until(() => pc.read().chats[0].messages.at(-1).reactions?.user === '👍')
  assert.deepEqual([saved().updatedAt, saved().unread, saved().title], [before.updatedAt, undefined, before.title])

  // Another one replaces it, and a repeated request changes nothing.
  await pc.react('c', reply, '❤')
  await pc.react('c', reply, '❤️')
  await until(() => phone.read().chats[0].messages.at(-1).reactions?.user === '❤️')
  await phone.react('c', reply, null)
  await until(() => !pc.read().chats[0].messages.at(-1).reactions)

  // Two at once on one device stay on the screen together.
  await Promise.all([pc.react('c', reply, '😂'), pc.react('c', 'Question', '🙏')])
  await until(() => phone.read().chats[0].messages.every(({ reactions }) => reactions))

  // Refused: not one emoji, or no such message.
  await assert.rejects(phone.react('c', reply, 'no'), /single emoji/)
  assert.equal(phone.read().chats[0].messages.at(-1).reactions.user, '😂')
  await assert.rejects(phone.react('c', 'gone', '👍'), /moved on/)
  await phone.react('missing', reply, '👍')

  net.down = true
  const lost = pc.react('c', reply, '😢')
  assert.equal(pc.read().chats[0].messages.at(-1).reactions.user, '😢')
  await assert.rejects(lost)
  assert.equal(pc.read().chats[0].messages.at(-1).reactions.user, '😂')
  assert.equal((await api(new Request('http://localhost/api/status'))).status, 200)
})

test('the model hears of a new reaction with the next message, once, and no reply starts by itself', async (t) => {
  const { hub, talks, saved, say, answer } = serve(t)
  say('Question')
  await answer(0, 'The first answer')
  hub.react({ chat: 'c', message: saved().messages.at(-1).id, emoji: '👍' })
  await pause(20)
  assert.equal(talks.length, 1)

  say('Second')
  await answer(1)
  const note = '[The user reacted with 👍 to your message "The first answer"]'
  assert.ok(talks[1].request.messages.at(-1).note.startsWith(`${note}\n\n[From Meldbot: today's date is `))
  assert.equal(talks[1].request.messages.at(-1).text, 'Second')
  assert.equal(saved().messages[2].text, 'Second')

  say('Third')
  await answer(2)
  assert.doesNotMatch(talks[2].request.messages.at(-1).note, /reacted/)
  // The earlier note stays in the history for programs that read it anew each time.
  assert.equal(talks[2].request.messages[2].note, note)

  // Asked again, the question still carries it.
  hub.retry({ chat: 'c', after: saved().messages.at(-1).id })
  await answer(3)
  hub.react({ chat: 'c', message: 'Question', emoji: '🙏' })
  hub.retry({ chat: 'c', after: saved().messages.at(-1).id })
  await answer(4)
  assert.match(talks[4].request.messages.at(-1).note, /their own message "Question"/)
})

test('a follow-up carries the note, and a reaction made during a reply survives its end', async (t) => {
  const { hub, talks, saved, say, answer } = serve(t)
  say('Question')
  await answer(0, 'First')
  say('Second')
  await until(() => talks.length === 2)
  await until(() => hub.snapshot().turns.c?.accepted)
  const first = saved().messages[1].id
  hub.react({ chat: 'c', message: first, emoji: '👍' })
  say('Also this')
  await until(() => talks[1].steered)
  assert.match(talks[1].steered.note, /👍 to your message "First"/)
  hub.react({ chat: 'c', message: 'Second', emoji: '🎉' })
  // Messages of a reply in progress are not finished yet.
  assert.throws(() => hub.react({ chat: 'c', message: 'Also-this', emoji: '👍' }), /moved on/)

  talks[1].say({ steered: 'Also-this' })
  await answer(1)
  const [, one, two] = saved().messages
  assert.deepEqual([one.reactions.user, one.heard, two.reactions.user], ['👍', '👍', '🎉'])
  // The follow-up was taken into account, so nothing is asked again.
  assert.equal(talks.length, 2)
})

test('a follow-up the agent did not get to is asked with what is new by then', async (t) => {
  const { hub, talks, saved, say, answer } = serve(t)
  say('Question')
  await until(() => hub.snapshot().turns.c?.accepted)
  say('Later')
  hub.react({ chat: 'c', message: 'Question', emoji: '👍' })
  talks[0].say('First')
  talks[0].end()
  await answer(1)
  assert.match(talks[1].request.messages.at(-1).note, /👍/)
  assert.equal(saved().messages[0].heard, '👍')
})

test('editing and branching keep the reactions where the message stays', async (t) => {
  const { hub, saved, say, answer } = serve(t)
  say('One')
  await answer(0, 'First')
  say('Two')
  await answer(1, 'Second')
  const [, first, two] = saved().messages
  hub.react({ chat: 'c', message: first.id, emoji: '👍' })
  hub.react({ chat: 'c', message: two.id, emoji: '🎉' })

  hub.branch({ chat: 'c', after: saved().messages.at(-1).id, copy: 'd' })
  assert.deepEqual(saved('d').messages.map(({ reactions }) => reactions?.user), [undefined, '👍', '🎉', undefined])

  hub.edit({ chat: 'c', message: two.id, next: { id: 'two', text: 'Two, but better' } })
  await answer(2)
  const messages = saved().messages
  assert.equal(messages[1].reactions.user, '👍')
  assert.equal(messages[2].reactions, undefined)
  assert.equal(messages[2].heard, undefined)
  assert.match(messages[2].note, /👍/)
})

test("the agent reacts to the user's latest message while it replies, and only the agent talked to", async (t) => {
  const { hub, talks, saved, say, answer } = serve(t, { tools: true })
  say('I passed the exam')
  await until(() => talks.length === 1 && hub.snapshot().turns.c?.accepted)
  const { tools } = talks[0].request
  const { tools: list } = await rpc(tools, 'tools/list')
  assert.match(list.find(({ name }) => name === 'react').description, /Most other messages get none/)
  assert.match(await reactWith(tools, 'yay'), /^ERROR .*exactly one emoji/)
  await reactWith(tools, '🎉')
  assert.deepEqual(saved().messages[0].reactions, { meldbot: '🎉' })
  assert.ok(hub.working)

  say('And the second one')
  await until(() => talks[0].steered)
  talks[0].say({ steered: 'And-the-second-one' })
  await until(() => hub.snapshot().turns.c.tail.at(-1)?.delivery === 'received')
  await reactWith(tools, '👏')
  await until(() => hub.snapshot().turns.c.tail.at(-1).reactions?.meldbot === '👏')
  await answer(0, 'Congratulations')
  assert.deepEqual(saved().messages.filter(({ role }) => role === 'user').map(({ reactions }) => reactions.meldbot), ['🎉', '👏'])

  hub.send({ chat: 'd', agent: 'meldbot', message: { id: 'q', text: 'Ask Luna' } })
  await until(() => talks.length === 2)
  const asking = rpc(talks[1].request.tools, 'tools/call', { name: 'message_agent', arguments: { agent: 'meldbot', message: 'Hi' } })
  await until(() => talks.length === 3)
  const helper = talks[2].request.tools
  assert.ok(!(await rpc(helper, 'tools/list')).tools.some(({ name }) => name === 'react'))
  assert.match(await reactWith(helper, '👍'), /^ERROR .*Only the agent/)
  talks[2].say('Hello')
  talks[2].end()
  await asking
  talks[1].say('Done')
  talks[1].end()
})

test('chats handed over by a device keep their reactions, and only well-formed ones', (t) => {
  const { hub, saved } = serve(t)
  hub.adopt({ chats: [{ id: 'old', title: 'Old', messages: [{ id: 'm', role: 'assistant', text: 'x', reactions: { user: '👍', meldbot: 'no', 'bad id': '👍' }, heard: '👍', note: 'n' }] }] })
  const [message] = saved('old').messages
  assert.deepEqual([message.reactions, message.heard, message.note], [{ user: '👍' }, '👍', 'n'])
})

test('a kept session goes on after reactions and hears about them', async (t) => {
  const AGENT = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
let count = 0
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'session/new') send({ id, result: { sessionId: 's' + ++count } })
  else if (method === 'session/prompt') {
    const text = JSON.stringify([params.sessionId, ...params.prompt.map((block) => block.text)])
    send({ method: 'session/update', params: { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text } } } })
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-reactions-acp-'))
  const provider = createAcpProvider({ id: 'x', label: 'Agent', command: () => process.execPath, args: ['-e', AGENT], folder, ask: () => assert.fail(), via: 'agent', login: 'x', install: 'https://example.com' })
  t.after(() => {
    provider.stop()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const ask = async (messages) => {
    let text = ''
    for await (const part of await provider.reply({ chat: 'c', messages, think: false, instructions: 'x' }, {}, new AbortController().signal)) text += part
    return JSON.parse(text)
  }
  const first = [{ role: 'user', text: 'one', files: [] }]
  const reply = { role: 'assistant', text: JSON.stringify(await ask(first)), files: [] }
  const second = tell([...first, withReaction(reply, 'user', '👍'), { role: 'user', text: 'two', files: [] }])
  const answered = await ask(second)
  assert.equal(answered[0], 's1')
  assert.match(answered[1], /reacted with 👍/)
  assert.equal(answered[2], 'two')
  const third = await ask([...second, { role: 'assistant', text: JSON.stringify(answered), files: [] }, { role: 'user', text: 'three', files: [] }])
  assert.deepEqual(third, ['s1', 'three'])
})
