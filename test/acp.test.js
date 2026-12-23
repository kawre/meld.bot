import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createAcpProvider } from '../providers/acp.js'

/** A fake ACP agent: echoes what it received, so the test sees all the traffic. */
const AGENT = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const options = [
  { id: 'mode', category: 'mode', currentValue: 'auto', options: [{ value: 'default' }, { value: 'auto' }] },
  { id: 'm', category: 'model', currentValue: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] },
]
let count = 0, turn
const say = (sessionId, text, messageId = '1') =>
  send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text } } } })
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  if (method === 'initialize') send({ id, result: {} })
  else if (method === 'session/new') {
    if (process.argv.includes('signed-out')) send({ id, error: { code: -32000, message: 'Authentication required' } })
    else send({ id, result: { sessionId: 's' + ++count + (process.argv.includes('where') ? params.cwd : ''), configOptions: options, plan: 'Pro' } })
  } else if (method === 'session/set_config_option') {
    options.find((o) => o.id === params.configId).currentValue = params.value
    send({ id, result: { configOptions: options } })
  } else if (method === 'session/prompt') {
    const text = params.prompt.at(-1).text
    turn = { id, sessionId: params.sessionId }
    if (text === 'crash') process.exit(1)
    if (text === 'wait') return say(params.sessionId, 'holding')
    if (text.startsWith('tool')) { turn.quiet = text.endsWith(\'quietly\'); return send({ id: 'p', method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { title: 'rm' }, options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }] } }) }
    say(params.sessionId, JSON.stringify({ session: params.sessionId, blocks: params.prompt.map((b) => b.type), set: options.map((o) => o.currentValue) }))
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (method === 'session/cancel') send({ id: turn.id, result: { stopReason: 'cancelled' } })
  else if (id === 'p') { if (!turn.quiet) { say(turn.sessionId, 'step'); say(turn.sessionId, result.outcome.optionId, '2') } send({ id: turn.id, result: { stopReason: 'end_turn' } }) }
  else if (id !== undefined) send({ id, result: {} })
})`

function start(t, { ask = () => assert.fail(), extra = [], command = () => process.execPath, from = (folder) => folder } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-acp-'))
  const provider = createAcpProvider({
    id: 'x',
    label: 'Agent',
    command,
    args: ['-e', AGENT, '--', ...extra],
    folder: from(folder),
    ask,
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
    const request = { chat: 'c', messages, think: false, profile: options.profile, instructions: options.profile ?? 'Be nice.' }
    for await (const part of await provider.reply(request, { model: 'b' }, options.signal ?? signal)) text += typeof part === 'string' ? part : '|'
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
  assert.deepEqual(JSON.parse(first), { session: 's1', blocks: ['image', 'text'], set: ['default', 'b'] })

  const second = await reply([user('one', [image]), bot(first), user('two')])
  assert.deepEqual(JSON.parse(second).session + JSON.parse(second).blocks, 's1text')

  const edited = JSON.parse(await reply([user('one', [image]), bot('another reply'), user('two')]))
  assert.deepEqual([edited.session, edited.blocks], ['s2', ['text', 'image', 'text']])
})

test('ACP: asks for permission and passes on a refusal', async (t) => {
  const asked = []
  const { reply } = start(t, { ask: async ({ title }) => void asked.push(title) })
  assert.equal(await reply([user('tool')]), 'step|no')
  assert.match(await reply([user('tool quietly')]), /was not given permission/)
  assert.deepEqual(asked, ['Agent: rm', 'Agent: rm'])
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

test('ACP: the agent gets the full path to its instructions', async (t) => {
  const { reply, folder } = start(t, { extra: ['where'], from: (folder) => path.relative(process.cwd(), folder) })
  const { session } = JSON.parse(await reply([user('one')], { profile: 'byte' }))
  assert.equal(session, 's1' + path.join(folder, 'profile-byte'))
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
