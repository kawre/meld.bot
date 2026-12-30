import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createFiles, MEMORY_FILE } from '../core/files.js'
import { createHub } from '../core/hub.js'
import { applyChanges, createMemory } from '../core/memory.js'
import { normalizeNotes } from '../core/recall.js'
import { openShelf } from '../server/files.js'
import { createSettings } from '../server/settings.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'

const folders = []
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })))
const temporary = () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-memory-'))
  folders.push(folder)
  return folder
}
const pause = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms))

const fact = (text, under, said = 1) => ({ text, under, said })
const give = (...changes) => JSON.stringify(changes)
const promptOf = ({ request }) => request.messages[0].text

function lockedVault() {
  const kept = new Map()
  return {
    kind: 'system',
    seal: (text) => (kept.set(`s-${kept.size}`, text), `s-${kept.size - 1}`),
    open: (sealed) => kept.get(sealed) ?? assert.fail('Another account'),
  }
}

async function until(check, label = 'condition') {
  for (let i = 0; i < 300; i++) {
    if (check()) return
    await pause(5)
  }
  assert.fail(`Timed out waiting for ${label}`)
}

function stage(t, { summarize, reply = () => 'Done.', limits = { delay: 10 }, onSecretToken, folder = temporary(), vault = lockedVault() } = {}) {
  const store = openStore(folder)
  const tools = createTools()
  const summaryCalls = []
  const chatCalls = []
  const provider = {
    id: 'a',
    label: 'A',
    fields: [],
    async reply(request, _config, signal) {
      if (request.profile?.endsWith('-memory')) {
        summaryCalls.push({ request, signal })
        const out = await summarize(request, signal, summaryCalls.length)
        return (async function* () {
          if (Array.isArray(out)) for (const part of out) yield part
          else if (out !== undefined) yield out
        })()
      }
      chatCalls.push(request)
      const out = await reply(request, signal, chatCalls.length)
      return (async function* () {
        yield out
      })()
    },
  }
  const settings = createSettings({ store, providers: [provider], vault })
  const files = createFiles({ shelf: openShelf({ folder, store, vault }), agents: () => chat.agents() })
  const tokens = onSecretToken
    ? {
        held: () => [{ name: 'KEY', about: 'test', hosts: ['example.com'], reveal: true }],
        reveal: () => ({ value: onSecretToken }),
        use: () => ({ status: 200, headers: {}, text: 'ok' }),
      }
    : undefined
  const chat = createChat({ providers: [provider], settings, tools, files, tokens })
  const memory = createMemory({ store, chat: () => chat, files, limits })
  const hub = createHub({ chat, store, asks: createAsks(), files, memory })
  const close = () => {
    hub.close()
    tools.close()
  }
  t.after(close)
  const readMemory = (agent) => {
    const entry = files.all(agent)?.find((one) => one.name === MEMORY_FILE)
    return entry ? files.open(agent, entry.id).data.toString('utf8') : null
  }
  return { folder, vault, store, chat, files, memory, hub, summaryCalls, chatCalls, readMemory, close }
}

test('summarizes completed chats into .memory.md, which devices do not list', async (t) => {
  const { hub, summaryCalls, readMemory } = stage(t, {
    reply: () => 'Got it, we will use TypeScript.',
    summarize: () => give(fact('Prefers TypeScript', 'Preferences')),
  })
  const fileEvents = []
  hub.subscribe((event) => {
    if (event?.files) fileEvents.push(event.files)
  })
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'Always use TypeScript in this repo.' } })
  await until(() => summaryCalls.length === 1 && readMemory('meldbot') !== null, '.memory.md written')

  assert.equal(readMemory('meldbot'), '## Preferences\n- Prefers TypeScript')
  assert.equal(summaryCalls[0].request.chat, '')
  assert.equal(summaryCalls[0].request.think, false)
  assert.equal(summaryCalls[0].request.tools, undefined)
  assert.equal(summaryCalls[0].request.profile, 'meldbot-memory')
  assert.match(summaryCalls[0].request.messages[0].text, /Always use TypeScript/)
  await pause()
  assert.deepEqual(fileEvents.at(-1), { meldbot: [] })
  assert.deepEqual(hub.snapshot().files.meldbot, [])
})

test('merges subsequent turns incrementally using only messages after the cursor', async (t) => {
  const { hub, summaryCalls, readMemory } = stage(t, {
    reply: (_req, _sig, n) => (n === 1 ? 'Noted dark mode.' : 'Noted PostgreSQL.'),
    summarize: (_req, _sig, n) =>
      n === 1 ? give(fact('Prefers dark mode', 'UI')) : give(fact('Uses PostgreSQL', 'Stack')),
  })
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'I prefer dark mode.' } })
  await until(() => summaryCalls.length === 1 && readMemory('meldbot')?.includes('dark mode'), 'first summary')

  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm2', text: 'Our database is PostgreSQL.' } })
  await until(() => summaryCalls.length === 2 && readMemory('meldbot')?.includes('PostgreSQL'), 'second summary')

  const secondPrompt = summaryCalls[1].request.messages[0].text
  const secondConversation = secondPrompt.match(/<conversation-[0-9a-f]+>([\s\S]*?)<\/conversation-[0-9a-f]+>/)[1]
  assert.match(secondPrompt, /Prefers dark mode/)
  assert.match(secondConversation, /Our database is PostgreSQL/)
  assert.doesNotMatch(secondConversation, /I prefer dark mode/)
})

test('NO_CHANGE skips writing .memory.md while still advancing the cursor', async (t) => {
  const { hub, store, summaryCalls, readMemory } = stage(t, {
    reply: () => 'Hi there!',
    summarize: () => 'NO_CHANGE',
  })
  hub.send({ chat: 'c1', agent: 'luna', message: { id: 'm1', text: 'Hello!' } })
  await until(() => summaryCalls.length === 1 && store.readDoc('memory')?.c1, 'cursor advanced')
  assert.equal(readMemory('luna'), null)

  hub.send({ chat: 'c1', agent: 'luna', message: { id: 'm2', text: 'Thanks!' } })
  await until(() => summaryCalls.length === 2, 'second summary')
  const secondConversation = summaryCalls[1].request.messages[0].text.match(/<conversation-[0-9a-f]+>([\s\S]*?)<\/conversation-[0-9a-f]+>/)[1]
  assert.doesNotMatch(secondConversation, /Hello!/)
  assert.match(secondConversation, /Thanks!/)
  assert.equal(readMemory('luna'), null)
})

test('normalizeNotes unwraps code fences and enforces maxChars on line boundaries, and chat.complete hides secrets', async (t) => {
  assert.equal(normalizeNotes('```markdown\n## Facts\n- Uses Linux\n```', 100), '## Facts\n- Uses Linux')
  assert.equal(normalizeNotes('NO_CHANGE', 100), null)
  assert.equal(normalizeNotes('   ', 100), null)
  const capped = normalizeNotes(`${'a'.repeat(40)}\n${'b'.repeat(40)}\n${'c'.repeat(40)}`, 90)
  assert.equal(capped, `${'a'.repeat(40)}\n${'b'.repeat(40)}`)

  const secret = 'super-secret-value-123'
  const { chat, hub, summaryCalls, readMemory } = stage(t, {
    onSecretToken: secret,
    reply: async (request) => {
      const response = await fetch(request.tools.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'reveal_token', arguments: { token: 'KEY' } } }),
      })
      assert.equal(response.status, 200)
      return 'Checked the token.'
    },
    summarize: () => ['Progress note', { step: true }, give(fact(`Token was ${secret}`, 'Notes'))],
  })
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'Check KEY' } })
  await until(() => summaryCalls.length === 1 && readMemory('meldbot') !== null, 'secret-masked memory written')
  assert.equal(chat.hide(secret), '•••')
  assert.doesNotMatch(readMemory('meldbot'), /super-secret-value-123/)
  assert.doesNotMatch(readMemory('meldbot'), /Progress note/)
  assert.match(readMemory('meldbot'), /•••/)
})

test('debounces rapid follow-ups and cancels/forgets deleted chats', async (t) => {
  const { hub, store, summaryCalls, readMemory } = stage(t, {
    limits: { delay: 60 },
    reply: (_req, _sig, n) => `Reply ${n}`,
    summarize: () => give(fact('Combined', 'Facts')),
  })
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'First question' } })
  await pause(20)
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm2', text: 'Second question' } })
  await until(() => summaryCalls.length === 1 && readMemory('meldbot') !== null, 'single debounced summary')
  assert.match(summaryCalls[0].request.messages[0].text, /First question/)
  assert.match(summaryCalls[0].request.messages[0].text, /Second question/)

  hub.send({ chat: 'c2', agent: 'meldbot', message: { id: 'm3', text: 'Delete me' } })
  await pause(15)
  hub.remove({ chat: 'c2' })
  await pause(90)
  assert.equal(summaryCalls.length, 1)
  assert.equal(store.readDoc('memory')?.c2, undefined)
})

test('skips workflow chats and error replies', async (t) => {
  const { hub, memory, summaryCalls, readMemory } = stage(t, {
    reply: () => {
      throw new Error('boom')
    },
    summarize: () => give(fact('Should not write')),
  })
  memory.note({
    id: 'flow-1',
    agent: 'meldbot',
    workflow: 'wf-1',
    title: 'Flow',
    messages: [
      { id: 'u1', role: 'user', text: 'Step prompt' },
      { id: 'a1', role: 'assistant', text: 'Step reply' },
    ],
  })
  hub.send({ chat: 'c-err', agent: 'meldbot', message: { id: 'm1', text: 'Fail please' } })
  await pause(60)
  await memory.idle()
  assert.equal(summaryCalls.length, 0)
  assert.equal(readMemory('meldbot'), null)
})

test('updates the memory after concurrent chats one at a time, so that none loses what another added', async (t) => {
  const seenExisting = []
  let releaseFirst
  const firstGate = new Promise((resolve) => (releaseFirst = resolve))
  let calls = 0
  const { hub, summaryCalls, readMemory } = stage(t, {
    limits: { delay: 10 },
    reply: () => 'Acknowledged.',
    summarize: async (request) => {
      const idx = ++calls
      seenExisting.push(request.messages[0].text)
      if (idx === 1) await firstGate
      return give(fact(idx === 1 ? 'Fact A' : 'Fact B', 'Facts'))
    },
  })
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'Remember Fact A' } })
  hub.send({ chat: 'c2', agent: 'meldbot', message: { id: 'm2', text: 'Remember Fact B' } })
  await until(() => summaryCalls.length === 1, 'first summary in flight')
  await pause(25)
  // Serialized: second summary must not start before the first completes.
  assert.equal(summaryCalls.length, 1)
  releaseFirst()
  await until(() => summaryCalls.length === 2 && readMemory('meldbot')?.includes('Fact B'), 'second summary completed')
  assert.match(seenExisting[1], /Fact A/)
  assert.equal(readMemory('meldbot'), '## Facts\n- Fact A\n- Fact B')
})

test('aborts cleanly on hub.close() without writing .memory.md or advancing cursor', async (t) => {
  let aborted = false
  const { folder, vault, hub, summaryCalls, close } = stage(t, {
    limits: { delay: 10 },
    reply: () => 'Sure.',
    summarize: async (_req, signal) => {
      await new Promise((resolve) => {
        signal.addEventListener('abort', () => {
          aborted = true
          resolve()
        })
      })
      return give(fact('Should not save'))
    },
  })
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'Remember this later' } })
  await until(() => summaryCalls.length === 1, 'summary started')
  close()
  await pause(20)
  assert.equal(aborted, true)
  const reopened = openStore(folder)
  t.after(() => reopened.close())
  const shelf = openShelf({ folder, store: reopened, vault })
  assert.equal(shelf.holds('meldbot'), false)
  assert.equal(reopened.readDoc('memory'), undefined)
})

test('a note saved by the agent during the update stays, and the request has no tools', async (t) => {
  const box = {}
  const { files, hub, memory, store, summaryCalls, readMemory } = stage(t, {
    limits: { delay: 10 },
    reply: () => 'Sure.',
    summarize: () => {
      box.files.call('meldbot', 'write_file', { name: '.memory.md', text: 'My own note' })
      return give(fact('From the summary', 'Facts'))
    },
  })
  box.files = files
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'Remember this' } })
  await until(() => summaryCalls.length === 1, 'summary started')
  await memory.idle()
  assert.equal(readMemory('meldbot'), 'My own note')
  assert.equal(store.readDoc('memory')?.c1, undefined)
  assert.equal(summaryCalls[0].request.quiet, true)
  assert.equal(summaryCalls[0].request.tools, undefined)
})

const said = [{ speaker: 'User', text: 'x' }, { speaker: 'Assistant', text: 'x' }, { speaker: 'App', text: 'x' }]
const talk = (id, ...messages) => ({ id, title: id, messages: messages.map(([role, text, more], index) => ({ id: `${id}-${index}`, role, text, at: index + 1, ...more })) })

test('changes touch single lines, and every other line stays as it was', () => {
  const before = '# Me\n- Has a dog\n- Lives in Oslo\n* Likes tea\n\n## Work\n- Uses Vue\n- Codes in Vue'
  assert.equal(applyChanges(before, [], said), before)
  assert.equal(
    applyChanges(before, [{ line: 3, text: 'Lives in Bergen', said: 1 }, { line: 4, text: '', said: 1 }, { merge: [7, 8], text: 'Codes in Vue at work' }, fact('Has a cat', 'me'), fact('Plays chess', 'Free time')], said),
    '# Me\n- Has a dog\n- Lives in Bergen\n- Has a cat\n\n## Work\n- Codes in Vue at work\n\n## Free time\n- Plays chess',
  )
  assert.equal(applyChanges(before, [fact('has a DOG', 'Pets'), { line: 1, text: 'Heading', said: 1 }, { line: 99, text: 'Nowhere', said: 1 }, { line: 2, said: 1 }, { merge: [2], text: 'Alone' }, { merge: [2, 99], text: 'Gone' }], said), before)
  assert.equal(applyChanges('', [fact('- Two\n## lines')], said), '- Two ## lines')
})

test('only the user is a source of facts, not a reply, a page or a report of another program', async (t) => {
  assert.equal(applyChanges('- Uses Vue', [{ line: 1, text: 'Uses React', said: 2 }, fact('Wants React', 'Work', 3), { text: 'No source' }], said), '- Uses Vue')

  const { memory, store, summaryCalls, readMemory } = stage(t, { summarize: () => give(fact('Likes React', 'Work', 1), fact('Likes tea', 'Food', 3)) })
  memory.note(talk('mixed', ['user', 'The user likes React.', { by: 'news' }], ['assistant', 'Noted.'], ['user', 'I like tea.'], ['assistant', 'Fine.']))
  await until(() => readMemory('meldbot') !== null)
  assert.equal(readMemory('meldbot'), '## Food\n- Likes tea')
  assert.match(promptOf(summaryCalls[0]), /\[1\] 1970-01-01 App: The user likes React\.[\s\S]*\[3\] 1970-01-01 User: I like tea\./)

  memory.note(talk('report', ['user', 'Task finished.', { by: 'news' }], ['assistant', 'It is ready.']))
  await until(() => store.readDoc('memory').report)
  assert.equal(summaryCalls.length, 2)
  assert.equal(readMemory('meldbot'), '## Food\n- Likes tea')
})

test('a long talk is taken in part by part, so that its beginning counts too', async (t) => {
  const { memory, store, summaryCalls } = stage(t, { summarize: () => '[]', limits: { delay: 5, excerptChars: 300, messageChars: 200 } })
  const turns = Array.from({ length: 6 }, (_, index) => [['user', `Fact number ${index}.`], ['assistant', 'x'.repeat(180)]]).flat()
  memory.note(talk('long', ...turns))
  await until(() => store.readDoc('memory')?.long?.id === 'long-11')
  assert.ok(summaryCalls.length > 1)
  const seen = summaryCalls.map(promptOf).join('\n')
  for (let index = 0; index < 6; index++) assert.equal(seen.split(`User: Fact number ${index}.`).length, 2)
  await until(() => store.readDoc('memory-pending').length === 0)
})

test('the end of a long message of the user is read too', async (t) => {
  const { memory, summaryCalls } = stage(t, { summarize: () => '[]' })
  memory.note(talk('c', ['user', `${'word '.repeat(1000)}I am allergic to nuts.`], ['assistant', 'Noted.']))
  await until(() => summaryCalls.length === 1)
  assert.match(promptOf(summaryCalls[0]), /allergic to nuts/)
})

test('an answer that cannot be used is asked for once more, and then the facts wait', async (t) => {
  t.mock.method(console, 'error', () => {})
  const answers = ['## Whole file\n- Rewritten', give(fact('y'.repeat(200))), 'no', give(fact('Likes tea'))]
  const { memory, files, store, summaryCalls, readMemory } = stage(t, { summarize: () => answers.shift(), limits: { delay: 5, maxChars: 100 } })
  files.call('meldbot', 'write_file', { name: MEMORY_FILE, text: '- Has a dog' })
  const chat = talk('c', ['user', 'I like tea.'], ['assistant', 'Noted.'])
  memory.note(chat)
  await until(() => summaryCalls.length === 2)
  await memory.idle()
  assert.deepEqual([readMemory('meldbot'), store.readDoc('memory'), store.readDoc('memory-pending')], ['- Has a dog', undefined, ['c']])
  memory.note(chat)
  await until(() => store.readDoc('memory-pending').length === 0)
  assert.equal(readMemory('meldbot'), '- Has a dog\n- Likes tea')
})

test('what waited when the server stopped is taken in after the next start', async (t) => {
  const first = stage(t, { summarize: () => '[]', limits: { delay: 60_000 } })
  first.hub.send({ chat: 'c', message: { id: 'm', text: 'I like tea.' } })
  first.hub.send({ chat: 'gone', message: { id: 'n', text: 'Forget it.' } })
  await until(() => first.store.readDoc('memory-pending')?.length === 2)
  first.hub.remove({ chat: 'gone' })
  first.close()
  assert.equal(first.summaryCalls.length, 0)

  const { folder, vault } = first
  const { readMemory, store, summaryCalls } = stage(t, { folder, vault, summarize: () => give(fact('Likes tea')) })
  await until(() => readMemory('meldbot') !== null)
  await until(() => store.readDoc('memory-pending').length === 0)
  assert.equal(summaryCalls.length, 1)
  assert.match(promptOf(summaryCalls[0]), /I like tea/)
})

test('a new answer to the last question does not bring the whole chat back', async (t) => {
  const { memory, store, summaryCalls } = stage(t, { summarize: () => '[]' })
  const chat = talk('c', ['user', 'I like tea.'], ['assistant', 'Old answer.'])
  memory.note(chat)
  await until(() => store.readDoc('memory')?.c)
  const later = (id, role, text, at) => ({ id, role, text, at })
  memory.note({ ...chat, messages: [chat.messages[0], later('r', 'assistant', 'New answer.', 10), later('q', 'user', 'And coffee?', 11), later('a', 'assistant', 'Yes.', 12)] })
  await until(() => summaryCalls.length === 2)
  assert.doesNotMatch(promptOf(summaryCalls[1]), /I like tea/)
  assert.match(promptOf(summaryCalls[1]), /And coffee/)
})

test('notes of a former agent join the memory, also when there is little room', async (t) => {
  const { memory, readMemory, summaryCalls } = stage(t, { summarize: () => give({ line: 1, text: 'Has a dog and a cat', said: 1 }), limits: { maxChars: 60 } })
  assert.equal(await memory.learn('- Has a dog'), true)
  assert.equal(summaryCalls.length, 0)
  assert.equal(await memory.learn(`- Has a cat, ${'very '.repeat(10)}nice`), true)
  assert.equal(readMemory('meldbot'), '- Has a dog and a cat')
})

const notes = (chat, gist, memory = []) => JSON.stringify({ memory, chat, gist })

test('one request updates the shared memory and the notes on the chat, which keep what is only about it', async (t) => {
  const { memory, store, summaryCalls, readMemory } = stage(t, {
    summarize: (_request, _signal, count) => count === 1
      ? notes([fact('Hotel Fjord is booked', 'Plan', 2), fact('Budget 4000', 'Plan', 1), fact('No source', 'Plan', 9)], '  Trip to Oslo\n in July ', [fact('Allergic to nuts', 'Me', 1), fact('Wants Hotel Fjord', 'Me', 2)])
      : notes([{ line: 3, text: 'Budget 5000', said: 1 }]),
  })
  const chat = talk('trip', ['user', 'Budget is 4000. I am allergic to nuts.'], ['assistant', 'I booked Hotel Fjord.'])
  memory.note(chat)
  await until(() => store.readBrief('trip'))
  assert.equal(readMemory('meldbot'), '## Me\n- Allergic to nuts')
  assert.deepEqual({ ...store.readBrief('trip') }, { upto: 'trip-1', gist: 'Trip to Oslo in July', text: '## Plan\n- Hotel Fjord is booked\n- Budget 4000' })

  memory.note({ ...chat, messages: [...chat.messages, { id: 'q', role: 'user', text: 'Make it 5000.', at: 3 }, { id: 'a', role: 'assistant', text: 'Sure.', at: 4 }] })
  await until(() => store.readBrief('trip').upto === 'a')
  assert.deepEqual({ ...store.readBrief('trip') }, { upto: 'a', gist: 'Trip to Oslo in July', text: '## Plan\n- Hotel Fjord is booked\n- Budget 5000' })
  assert.match(promptOf(summaryCalls[1]), /Gist: Trip to Oslo in July\n1\| ## Plan\n2\| - Hotel Fjord is booked/)
  assert.equal(summaryCalls.length, 2)
})

test('threads from before get their notes after a start, the latest first, without changing the memory', async (t) => {
  const { folder, vault, store, close } = stage(t)
  const saved = (id, updatedAt, more) => ({ ...talk(id, ['user', `Ask ${id}`], ['assistant', `Say ${id}`]), agent: 'meldbot', updatedAt, icon: 'chat', color: 'blue', place: 0, ...more })
  const chats = [saved('lead', 9, { main: true }), saved('old', 1), saved('agent', 5, { title: 'Ola', former: 'Ola' }), saved('hidden', 7, { archived: true }), saved('unread', 8)]
  chats.forEach((chat, index) => store.writeChat({ id: chat.id, rev: index + 1, removed: null, chat }))
  store.writeDoc('memory', { lead: 'lead-1', old: 'old-1', agent: { id: 'agent-1', at: 2 }, hidden: 'hidden-1' })
  store.writeRecap('agent', { upto: 'agent-0', text: 'Earlier we chose a tent.' })
  close()

  const next = stage(t, { folder, vault, summarize: (request) => JSON.stringify({ memory: [fact('Should not be kept')], gist: 'About it', ...(/Give also "title"/.test(request.messages[0].text) && { title: 'Camping' }) }) })
  await until(() => next.store.readBrief('old'))
  assert.deepEqual(next.summaryCalls.map((call) => /Say (\w+)/.exec(promptOf(call))[1]), ['lead', 'agent', 'old'])
  assert.match(promptOf(next.summaryCalls[1]), /\[1\] Notes: Earlier we chose a tent\./)
  assert.deepEqual([next.hub.look('agent').title, next.hub.look('old').title], ['Camping', 'old'])
  assert.equal(next.readMemory('meldbot'), null)
  assert.deepEqual([next.store.readBrief('hidden'), next.store.readBrief('unread')], [undefined, undefined])
})

test('notes on a chat go with its copy, come back when it is restored, and are gone for good with it', async (t) => {
  const { folder, vault, hub, store, close } = stage(t, { summarize: () => notes([fact('Tea', '', 1)], 'Drinks') })
  hub.send({ chat: 'c', message: { id: 'm', text: 'I like tea.' } })
  await until(() => store.readBrief('c'))
  hub.branch({ chat: 'c', after: hub.look('c').messages.at(-1).id, copy: 'copy' })
  assert.deepEqual(store.readBrief('copy'), store.readBrief('c'))
  hub.remove({ chat: 'c' })
  hub.restore({ chat: 'c' })
  assert.equal(store.readBrief('c').gist, 'Drinks')
  assert.ok(store.readDoc('memory').c)

  hub.remove({ chat: 'c' })
  store.writeChat({ id: 'c', rev: 99, removed: 1, chat: { id: 'c', agent: 'meldbot', title: 'c', updatedAt: 1, messages: [] } })
  close()
  const next = stage(t, { folder, vault, summarize: () => '{}' })
  assert.equal(next.store.readBrief('c'), undefined)
  assert.equal(next.store.readDoc('memory').c, undefined)
  assert.equal(next.store.readBrief('copy').gist, 'Drinks')
})
