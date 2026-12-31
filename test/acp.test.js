import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createApps } from '../core/apps.js'
import { createChat } from '../core/chat.js'
import { createAcpProvider } from '../providers/acp.js'
import { createAntigravity } from '../providers/antigravity.js'
import { createTools } from '../server/tools.js'

/** A fake ACP agent: echoes what it received, so the test sees all the traffic. */
const AGENT = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const options = [
  { id: 'mode', category: 'mode', currentValue: 'auto', options: [{ value: 'default' }, { value: 'auto' }] },
  { id: 'm', category: 'model', currentValue: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] },
  { id: 't', category: 'thought_level', currentValue: 'high', options: [{ value: 'low' }, { value: 'medium' }, { value: 'high' }] },
]
let count = 0, turn, servers
const rules = {}
const say = (sessionId, text, messageId = '1') =>
  send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text } } } })
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  if (method === 'initialize') send({ id, result: { agentCapabilities: { _meta: { antigravity: { systemPrompt: { append: process.argv.includes('system') } } } } } })
  else if (method === 'session/new') {
    if (process.argv.includes('signed-out')) send({ id, error: { code: -32000, message: 'Authentication required' } })
    else send({ id, result: { sessionId: 's' + ++count, configOptions: options, plan: 'Pro' } })
    servers = params.mcpServers
    rules['s' + count] = params._meta?.antigravity.systemPrompt.append
  } else if (method === 'session/set_config_option') {
    options.find((o) => o.id === params.configId).currentValue = params.value
    send({ id, result: { configOptions: options } })
  } else if (method === 'session/prompt') {
    const text = params.prompt.at(-1).text
    turn = { id, sessionId: params.sessionId }
    if (text.includes('ended without a word')) {
      if (!process.argv.includes('mute')) say(params.sessionId, text, '3')
      return send({ id, result: { stopReason: 'end_turn' } })
    }
    if (text === 'crash') process.exit(1)
    if (text === 'context') send({ method: 'session/update', params: { sessionId: params.sessionId, update: { sessionUpdate: 'usage_update', used: 407000, size: 1048576 } } })
    if (text === 'wait') return say(params.sessionId, 'holding')
    if (text.startsWith('tool')) { turn.quiet = text.endsWith(\'quietly\'); turn.choice = text.includes('choice'); return send({ id: 'p', method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { title: 'rm' }, options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }] } }) }
    say(params.sessionId, JSON.stringify({ session: params.sessionId, blocks: params.prompt.map((b) => b.type), set: options.map((o) => o.currentValue), rules: rules[params.sessionId] }))
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (method === 'session/cancel') send({ id: turn.id, result: { stopReason: 'cancelled' } })
  else if (id === 'p' && turn.choice) {
    send({ id: 'p', method: 'session/request_permission', params: { sessionId: turn.sessionId, toolCall: { name: 'call_mcp_tool', rawInput: { ServerName: servers.at(-1).name, ToolName: 'show_choice' } }, options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }] } })
    turn.choice = false
  }
  else if (id === 'p') { if (!turn.quiet) { say(turn.sessionId, 'step'); say(turn.sessionId, result.outcome.optionId, '2') } send({ id: turn.id, result: { stopReason: 'end_turn' } }) }
  else if (id !== undefined) send({ id, result: {} })
})`

function start(t, { ask = () => assert.fail(), extra = [], computer, command = () => process.execPath } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-acp-'))
  const provider = createAcpProvider({
    id: 'x',
    label: 'Agent',
    command,
    args: ['-e', AGENT, '--', ...extra],
    folder,
    ask,
    computer,
    via: 'agent',
    login: 'agent login',
    install: 'https://example.com',
    planOf: ({ plan }) => plan,
  })
  t.after(() => {
    provider.stop()
    // Windows releases the working folder only after the process ends.
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const signal = new AbortController().signal
  const ask1 = async (messages, options = {}) => {
    let text = ''
    const request = { chat: 'c', messages, think: options.think ?? false, tools: options.tools, opening: options.opening, profile: options.profile, instructions: options.profile ?? 'Be nice.' }
    for await (const part of await provider.reply(request, { model: options.model ?? 'b', effort: options.effort }, options.signal ?? signal)) text += typeof part === 'string' ? part : '|'
    return text
  }
  return { provider, reply: ask1, folder }
}
const user = (text, files = []) => ({ role: 'user', text, files })
const bot = (text) => ({ role: 'assistant', text, files: [] })

test('ACP: continues the session, and after the history changes starts a new one with the full context', async (t) => {
  const { reply } = start(t)
  const image = { name: 'a.png', kind: 'image', data: 'data:image/png;base64,AAAA' }
  const first = await reply([user('one', [image])])
  // The model from the settings and a mode that asks for permission, although the agent started in "auto".
  assert.deepEqual(JSON.parse(first), { session: 's1', blocks: ['image', 'text'], set: ['default', 'b', 'low'] })

  const second = await reply([user('one', [image]), bot(first), user('two')])
  assert.deepEqual(JSON.parse(second).session + JSON.parse(second).blocks, 's1text')

  const edited = JSON.parse(await reply([user('one', [image]), bot('another reply'), user('two')]))
  assert.deepEqual([edited.session, edited.blocks], ['s2', ['text', 'image', 'text']])
})

test('the context is measured against where the program compacts it, not against the whole window of the model', async (t) => {
  const measure = async (provider, model) => {
    const seen = []
    const request = { chat: model, messages: [user('context')], think: false, instructions: 'Be nice.', onContext: (...values) => seen.push(values) }
    for await (const _ of await provider.reply(request, { model }, new AbortController().signal));
    return seen
  }
  assert.deepEqual(await measure(start(t).provider, 'b'), [[407000, 1048576, undefined, 1048576]])

  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-agy-'))
  const agent = AGENT.replace("{ value: 'b', name: 'B' }", "{ value: 'b', name: 'Gemini 4 Neon (High)' }, { value: 'c', name: 'Gemini 3 Flash' }")
  const provider = createAntigravity({ folder, ask: () => assert.fail(), command: () => process.execPath, args: ['-e', agent, '--'], pictures: () => folder })
  t.after(() => {
    provider.stop()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  assert.deepEqual(await measure(provider, 'b'), [[407000, 512000, undefined, 1048576]])
  assert.deepEqual(await measure(provider, 'c'), [[407000, 1048576, undefined, 1048576]])
})

test('ACP: a kept session hears the memory and the list of threads again only when they change, each on its own', async (t) => {
  const { reply } = start(t)
  const said = []
  const ask = async (opening) => {
    said.push(user(`question ${said.length}`))
    const text = await reply(said, { opening })
    said.push(bot(text))
    const { session, blocks } = JSON.parse(text)
    return [session, blocks.length]
  }
  assert.deepEqual(await ask(['memory', 'threads']), ['s1', 3])
  assert.deepEqual(await ask(['memory', 'threads']), ['s1', 1])
  assert.deepEqual(await ask(['memory', 'other threads']), ['s1', 2])
  assert.deepEqual(await ask(['new memory', 'other threads']), ['s1', 2])
  assert.deepEqual(await ask([]), ['s1', 1])
})

test('ACP: pictures the agent has shown, with or without a caption, do not start a new session', async (t) => {
  const { reply } = start(t)
  const shown = (text) => ({ role: 'assistant', text, files: [{ name: 'a.png', kind: 'shown', data: '' }] })
  const first = await reply([user('one')])
  const chat = [user('one'), shown('Two screenshots'), shown(''), bot(first), user('two')]
  const second = await reply(chat)
  assert.deepEqual([JSON.parse(second).session, JSON.parse(second).blocks], ['s1', ['text']])
  assert.equal(JSON.parse(await reply([...chat, bot(second), shown('One more'), user('three')])).session, 's1')
})

test('ACP: a kept session goes back to the default model of the account once no other is picked', async (t) => {
  const { reply } = start(t)
  const said = []
  const models = []
  for (const model of ['b', '']) {
    said.push(user(`with "${model}"`))
    const text = await reply(said, { model })
    said.push(bot(text))
    const { session, set } = JSON.parse(text)
    models.push([session, set[1]])
  }
  assert.deepEqual(models, [['s1', 'b'], ['s1', 'a']])
})

test('ACP: the chosen effort reaches the agent, also in a kept session, and longer thinking raises it', async (t) => {
  const { provider, reply } = start(t)
  assert.deepEqual(provider.fields.find(({ name }) => name === 'effort')?.options, ['low', 'medium', 'high'])
  const messages = [user('one')]
  const seen = []
  for (const options of [{ effort: 'medium' }, { effort: 'medium', think: true }, { effort: 'low' }]) {
    const text = await reply(messages, options)
    const { session, set } = JSON.parse(text)
    seen.push([session, set.at(-1)])
    messages.push(bot(text), user('next'))
  }
  assert.deepEqual(seen, [['s1', 'medium'], ['s1', 'high'], ['s1', 'low']])
})

test('ACP: asks for permission and passes on a refusal', async (t) => {
  const asked = []
  const { reply } = start(t, { ask: async ({ title }) => void asked.push(title) })
  assert.equal(await reply([user('tool')]), 'step|no')
  const told = await reply([user('tool quietly')])
  assert.match(told, /did not allow it.*in the language of the user's last message/)
  assert.doesNotMatch(told, /blocked/)
  assert.deepEqual(asked, ['Agent: rm', 'Agent: rm'])
})

test('ACP: after a refusal an agent that stays silent ends with an error the app can translate', async (t) => {
  const { reply } = start(t, { ask: async () => false, extra: ['mute'] })
  await assert.rejects(reply([user('tool quietly')]), { code: 'model', message: 'I did not do it, because I was not given permission.' })
})

test('ACP: a tool blocked by Meldbot is not taken for a refusal by the user', async (t) => {
  const computer = 'http://127.0.0.1:1/mcp'
  const told = await start(t, { computer }).reply([user('tool quietly')])
  assert.match(told, /The user was not asked.*in the language of the user's last message/)
  assert.doesNotMatch(told, /did not allow it/)
  assert.equal(await start(t, { computer, extra: ['mute'] }).reply([user('tool quietly')]), '')
})

test('ACP: an agent that shows a choice after a refusal is not told to say more', async (t) => {
  const { reply } = start(t, { ask: async () => false })
  assert.equal(await reply([user('tool choice quietly')], { tools: { url: 'http://127.0.0.1:1/team' } }), '')
})

test('ACP: an abort stops the agent', { timeout: 10_000 }, async (t) => {
  const { provider } = start(t)
  const stop = new AbortController()
  const request = { chat: 'c', messages: [user('wait')], think: false, instructions: '' }
  const iterator = (await provider.reply(request, {}, stop.signal))[Symbol.asyncIterator]()
  assert.equal((await iterator.next()).value, 'holding')
  stop.abort()
  // Finishes only once the agent confirms session/cancel.
  await assert.rejects(iterator.next())
})

test('ACP: reports an error after a crash and starts the agent again', async (t) => {
  const { reply } = start(t)
  await assert.rejects(reply([user('crash')]), /stopped working/)
  assert.equal(JSON.parse(await reply([user('one')])).session, 's1')
})

test('ACP: model list, not signed in and no program', async (t) => {
  assert.deepEqual(await start(t).provider.describe(), {
    plan: 'Pro',
    fields: { model: { value: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] } },
  })
  await assert.rejects(start(t, { extra: ['signed-out'] }).provider.describe(), { code: 'setup', message: /agent login/ })
  await assert.rejects(start(t, { command: () => null }).provider.describe(), { code: 'missing' })
})

test('Gemini: each session has its own instructions, and no file shows them to the next agent', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-agy-'))
  const provider = createAntigravity({ folder, ask: () => assert.fail(), command: () => process.execPath, args: ['-e', AGENT, '--', 'system'] })
  t.after(() => {
    provider.stop()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const files = ['byte', 'luna'].map((id) => path.join(folder, `profile-${id}`, 'AGENTS.md'))
  // Left by an older version.
  mkdirSync(path.dirname(files[0]), { recursive: true })
  writeFileSync(files[0], 'old')
  const ask = async (chat, profile, messages, instructions = profile) => {
    let text = ''
    for await (const part of await provider.reply({ chat, messages, think: false, profile, instructions }, { model: 'b' }, new AbortController().signal)) text += part
    return text
  }
  const rulesOf = (reply) => JSON.parse(reply).rules.split('\n')[0]
  const first = await ask('c', 'byte', [user('one')])
  assert.equal(rulesOf(first), 'byte')
  assert.equal(rulesOf(await ask('d', 'luna', [user('one')])), 'luna')
  assert.equal(rulesOf(await ask('c', 'byte', [user('one'), bot(first), user('two')])), 'byte', 'a kept session keeps its own')
  assert.equal(rulesOf(await ask('c', 'byte', [user('one'), bot(first), user('two')], 'byte with a new note')), 'byte with a new note')
  assert.ok(files.every((file) => !existsSync(file)))
})

test("Gemini: the instructions say how to reach the tools that are not loaded up front", async (t) => {
  const program = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
let opened
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'initialize') send({ id, result: { agentCapabilities: { _meta: { antigravity: { systemPrompt: { append: true } } } } } })
  else if (method === 'session/new') { opened = params; send({ id, result: { sessionId: 's' } }) }
  else if (method === 'session/prompt') {
    send({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text: JSON.stringify(opened) } } } })
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-agy-'))
  const provider = createAntigravity({ folder, ask: () => assert.fail(), computer: 'http://127.0.0.1:1/mcp', command: () => process.execPath, args: ['-e', program] })
  t.after(() => {
    provider.stop()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const open = async (options) => {
    let text = ''
    for await (const part of await provider.reply({ messages: [user('one')], think: false, instructions: 'byte', ...options }, {}, new AbortController().signal)) text += part
    const { mcpServers, _meta: { antigravity } } = JSON.parse(text)
    assert.deepEqual(Object.keys(antigravity), ['systemPrompt'], 'which tools are loaded up front is said by the tools themselves')
    return { names: mcpServers.map(({ name }) => name), append: antigravity.systemPrompt.append }
  }
  const { names, append } = await open({ tools: { url: 'http://127.0.0.1:1/own' } })
  assert.equal(names.length, 2)
  assert.match(names[1], /^meldbot_team_/)
  assert.match(append, /call_mcp_tool/)
  const bare = await open({ quiet: true })
  assert.deepEqual(bare.names, [])
  assert.doesNotMatch(bare.append, /call_mcp_tool/)
})

test("ACP: changing the profile separates sessions and keeps both agents' instructions", async (t) => {
  const { readFile } = await import('node:fs/promises')
  const { reply, folder } = start(t)
  const first = await reply([user('one')], { profile: 'byte' })
  const second = await reply([user('one'), bot(first), user('two')], { profile: 'luna' })
  assert.notEqual(JSON.parse(first).session, JSON.parse(second).session)
  for (const id of ['byte', 'luna']) {
    const rules = await readFile(path.join(folder, 'profile-' + id, 'AGENTS.md'), 'utf8')
    assert.equal(rules.split('\n')[0], id)
  }
})

test('ACP: evicts oldest idle kept sessions beyond maxSessions', async (t) => {
  const program = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
let count = 0
const closed = []
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'initialize') send({ id, result: {} })
  else if (method === 'session/new') send({ id, result: { sessionId: 's' + ++count } })
  else if (method === 'session/close') { closed.push(params.sessionId); send({ id, result: {} }) }
  else if (method === 'session/prompt') {
    send({ method: 'session/update', params: { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text: JSON.stringify({ session: params.sessionId, closed }) } } } })
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-acp-lru-'))
  const provider = createAcpProvider({
    id: 'x', label: 'Agent', via: 'agent', login: 'agent login', install: 'https://example.com',
    command: () => process.execPath, args: ['-e', program], folder, ask: () => assert.fail(), maxSessions: 2,
  })
  t.after(() => {
    provider.stop()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const askChat = async (chat, messages) => {
    let text = ''
    for await (const part of await provider.reply({ chat, messages, think: false, instructions: 'hi' }, {}, new AbortController().signal)) text += part
    return JSON.parse(text)
  }
  const r1 = await askChat('c1', [user('a')])
  const r2 = await askChat('c2', [user('b')])
  const r3 = await askChat('c3', [user('c')])
  assert.equal(r1.session, 's1')
  assert.equal(r2.session, 's2')
  assert.equal(r3.session, 's3')
  const r4 = await askChat('c1', [user('a'), bot(JSON.stringify(r1)), user('again')])
  assert.ok(r4.closed.includes('s1'))
  assert.equal(r4.session, 's4')
})

test('ACP: a session starts again when the address of its tools has changed', async (t) => {
  const program = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
let count = 0
const urls = {}
require('node:readline').createInterface({ input: process.stdin }).on('line', async (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'session/new') {
    urls['s' + ++count] = params.mcpServers[0].url
    send({ id, result: { sessionId: 's' + count } })
  } else if (method === 'session/prompt') {
    const { status } = await fetch(urls[params.sessionId], { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
    send({ method: 'session/update', params: { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text: params.sessionId + ' ' + status } } } })
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-acp-tools-'))
  const tools = createTools({ maxDesks: 1 })
  const provider = createAcpProvider({
    id: 'x', label: 'Agent', via: 'agent', login: 'agent login', install: 'https://example.com',
    command: () => process.execPath, args: ['-e', program], folder, ask: () => assert.fail(),
  })
  t.after(() => {
    provider.stop()
    tools.close()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const messages = []
  const say = async (text) => {
    messages.push(user(text))
    const link = await tools.open('chat|a', { list: [], call: async () => 'ok' })
    let answer = ''
    for await (const part of await provider.reply({ chat: 'chat', messages: [...messages], think: false, instructions: 'hi', tools: link }, {}, new AbortController().signal)) answer += part
    link.close()
    messages.push(bot(answer))
    return answer
  }
  assert.equal(await say('one'), 's1 200')
  assert.equal(await say('two'), 's1 200')
  const other = await tools.open('other|a', { list: [], call: async () => 'ok' })
  other.close()
  assert.equal(await say('three'), 's2 200')
})

test('Gemini: an app connected in the middle of a chat brings its tools, though agy asks each server for its list only once', async (t) => {
  const program = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
let count = 0
const lists = new Map(), sessions = new Map()
require('node:readline').createInterface({ input: process.stdin }).on('line', async (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'session/new') {
    const [{ name, url }] = params.mcpServers
    if (!lists.has(name)) {
      const answer = await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
      lists.set(name, (await answer.json()).result.tools.map((tool) => tool.name))
    }
    sessions.set('s' + ++count, name)
    send({ id, result: { sessionId: 's' + count } })
  } else if (method === 'session/prompt') {
    const text = JSON.stringify({ session: params.sessionId, tools: lists.get(sessions.get(params.sessionId)) })
    send({ method: 'session/update', params: { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text } } } })
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-acp-apps-'))
  const tools = createTools()
  const provider = createAntigravity({ folder, ask: () => assert.fail(), command: () => process.execPath, args: ['-e', program], pictures: () => folder })
  t.after(() => {
    provider.stop()
    tools.close()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  let held = []
  const connected = createApps({ apps: { held: async () => held }, ask: () => assert.fail() })
  const chat = createChat({ providers: [provider], tools, connected, settings: { load: () => ({ values: {} }) } })
  const messages = []
  const say = async (text) => {
    messages.push(user(text))
    let answer = ''
    for await (const part of await chat.reply({ chat: 'chat', messages: [...messages], agent: 'meldbot' }, new AbortController().signal)) if (typeof part === 'string') answer += part
    messages.push(bot(answer))
    const { session, tools } = JSON.parse(answer)
    return [session, ['find_app_action', 'use_app'].filter((name) => tools.includes(name))]
  }
  assert.deepEqual(await say('one'), ['s1', []])
  held = [{ id: 'gmail', name: 'Gmail' }]
  assert.deepEqual(await say('two'), ['s2', ['find_app_action', 'use_app']])
  assert.deepEqual(await say('three'), ['s2', ['find_app_action', 'use_app']])
  held = []
  assert.deepEqual(await say('four'), ['s3', []])
})
