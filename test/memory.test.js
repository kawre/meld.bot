import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createFiles, MEMORY_FILE } from '../core/files.js'
import { createHub } from '../core/hub.js'
import { createMemory, normalizeMemory } from '../core/memory.js'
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

function stage(t, { summarize, reply = () => 'Done.', limits = { delay: 10 }, onSecretToken } = {}) {
  const folder = temporary()
  const vault = lockedVault()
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
    summarize: () => '## Preferences\n- Prefers TypeScript',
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
  assert.equal(summaryCalls[0].request.profile, 'byte-memory')
  assert.match(summaryCalls[0].request.messages[0].text, /Always use TypeScript/)
  await pause()
  assert.deepEqual(fileEvents.at(-1), { meldbot: [] })
  assert.deepEqual(hub.snapshot().files.byte, [])
})

test('merges subsequent turns incrementally using only messages after the cursor', async (t) => {
  const { hub, summaryCalls, readMemory } = stage(t, {
    reply: (_req, _sig, n) => (n === 1 ? 'Noted dark mode.' : 'Noted PostgreSQL.'),
    summarize: (_req, _sig, n) =>
      n === 1 ? '## UI\n- Prefers dark mode' : '## UI\n- Prefers dark mode\n\n## Stack\n- Uses PostgreSQL',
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
  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'Hello!' } })
  await until(() => summaryCalls.length === 1 && store.readDoc('memory')?.c1, 'cursor advanced')
  assert.equal(readMemory('meldbot'), null)

  hub.send({ chat: 'c1', agent: 'meldbot', message: { id: 'm2', text: 'Thanks!' } })
  await until(() => summaryCalls.length === 2, 'second summary')
  const secondConversation = summaryCalls[1].request.messages[0].text.match(/<conversation-[0-9a-f]+>([\s\S]*?)<\/conversation-[0-9a-f]+>/)[1]
  assert.doesNotMatch(secondConversation, /Hello!/)
  assert.match(secondConversation, /Thanks!/)
  assert.equal(readMemory('meldbot'), null)
})

test('normalizeMemory unwraps code fences and enforces maxChars on line boundaries, and chat.complete hides secrets', async (t) => {
  assert.equal(normalizeMemory('```markdown\n## Facts\n- Uses Linux\n```', 100), '## Facts\n- Uses Linux')
  assert.equal(normalizeMemory('NO_CHANGE', 100), null)
  assert.equal(normalizeMemory('   ', 100), null)
  const capped = normalizeMemory(`${'a'.repeat(40)}\n${'b'.repeat(40)}\n${'c'.repeat(40)}`, 90)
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
    summarize: () => ['Progress note', { step: true }, `## Notes\n- Token was ${secret}`],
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
    summarize: () => '## Facts\n- Combined',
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
    summarize: () => '## Should not write',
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

test('serializes concurrent chats for the same agent and skips writes if agent was removed', async (t) => {
  const seenExisting = []
  let releaseFirst
  const firstGate = new Promise((resolve) => (releaseFirst = resolve))
  let calls = 0
  const { chat, files, hub, memory, summaryCalls, readMemory } = stage(t, {
    limits: { delay: 10 },
    reply: () => 'Acknowledged.',
    summarize: async (request) => {
      const idx = ++calls
      seenExisting.push(request.messages[0].text)
      if (idx === 1) await firstGate
      if (idx === 1) return '## Facts\n- Fact A'
      if (idx === 2) return '## Facts\n- Fact A\n- Fact B'
      await removedGate
      return '## Facts\n- Orphaned'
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

  // Custom agent removed mid-summarization must not get .memory.md written.
  chat.assign({ 'agent-temp123': { provider: 'a', model: '', custom: { name: 'Temp', role: 'Helper', shape: 'cloud', color: '#73B7FF' } } })
  let releaseRemoved
  const removedGate = new Promise((resolve) => (releaseRemoved = resolve))
  memory.note({
    id: 'c3',
    agent: 'agent-temp123',
    title: 'Temp chat',
    messages: [
      { id: 'u1', role: 'user', text: 'Hi' },
      { id: 'a1', role: 'assistant', text: 'Hello' },
    ],
  })
  await until(() => summaryCalls.length === 3, 'third summary started')
  chat.assign({ 'agent-temp123': null })
  releaseRemoved()
  await memory.idle()
  assert.equal(readMemory('agent-temp123'), null)
  assert.equal(files.holds('agent-temp123'), false)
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
      return '## Should not save'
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
      return '## Facts\n- From the summary'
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
