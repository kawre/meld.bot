import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createAcpProvider } from '../providers/acp.js'

/** Atrapa agenta ACP: odsyła to, co dostała, żeby test widział cały ruch. */
const AGENT = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const options = [
  { id: 'tryb', category: 'mode', currentValue: 'auto', options: [{ value: 'default' }, { value: 'auto' }] },
  { id: 'm', category: 'model', currentValue: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] },
]
let count = 0, turn
const say = (sessionId, text, messageId = '1') =>
  send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text } } } })
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  if (method === 'initialize') send({ id, result: {} })
  else if (method === 'session/new') {
    if (process.argv.includes('wylogowany')) send({ id, error: { code: -32000, message: 'Authentication required' } })
    else send({ id, result: { sessionId: 's' + ++count, configOptions: options, plan: 'Pro' } })
  } else if (method === 'session/set_config_option') {
    options.find((o) => o.id === params.configId).currentValue = params.value
    send({ id, result: { configOptions: options } })
  } else if (method === 'session/prompt') {
    const text = params.prompt.at(-1).text
    turn = { id, sessionId: params.sessionId }
    if (text === 'padnij') process.exit(1)
    if (text === 'czekaj') return say(params.sessionId, 'czekam')
    if (text.startsWith('narzędzie')) { turn.quiet = text.endsWith('cicho'); return send({ id: 'p', method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { title: 'rm' }, options: [{ optionId: 'tak', kind: 'allow_once' }, { optionId: 'nie', kind: 'reject_once' }] } }) }
    say(params.sessionId, JSON.stringify({ session: params.sessionId, blocks: params.prompt.map((b) => b.type), set: options.map((o) => o.currentValue) }))
    send({ id, result: { stopReason: 'end_turn' } })
  } else if (method === 'session/cancel') send({ id: turn.id, result: { stopReason: 'cancelled' } })
  else if (id === 'p') { if (!turn.quiet) { say(turn.sessionId, 'krok'); say(turn.sessionId, result.outcome.optionId, '2') } send({ id: turn.id, result: { stopReason: 'end_turn' } }) }
  else if (id !== undefined) send({ id, result: {} })
})`

function start(t, { ask = () => assert.fail(), extra = [], command = () => process.execPath } = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-acp-'))
  const provider = createAcpProvider({
    id: 'x',
    label: 'Agent',
    command,
    args: ['-e', AGENT, '--', ...extra],
    folder,
    ask,
    via: 'agent',
    login: 'agent login',
    install: 'https://example.com',
    planOf: ({ plan }) => plan,
  })
  t.after(() => {
    provider.stop()
    // Windows zwalnia folder roboczy dopiero po zakończeniu procesu.
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const signal = new AbortController().signal
  const ask1 = async (messages, options = {}) => {
    let text = ''
    const request = { chat: 'c', messages, think: false, profile: options.profile, instructions: options.profile ?? 'Bądź miły.' }
    for await (const part of await provider.reply(request, { model: 'b' }, options.signal ?? signal)) text += typeof part === 'string' ? part : '|'
    return text
  }
  return { provider, reply: ask1, folder }
}
const user = (text, files = []) => ({ role: 'user', text, files })
const bot = (text) => ({ role: 'assistant', text, files: [] })

test('ACP: kontynuuje sesję, a po zmianie historii zaczyna nową z pełnym kontekstem', async (t) => {
  const { reply } = start(t)
  const image = { name: 'a.png', kind: 'image', data: 'data:image/png;base64,AAAA' }
  const first = await reply([user('raz', [image])])
  // Model z ustawień i tryb z pytaniem o zgodę, choć agent zaczynał w „auto”.
  assert.deepEqual(JSON.parse(first), { session: 's1', blocks: ['image', 'text'], set: ['default', 'b'] })

  const second = await reply([user('raz', [image]), bot(first), user('dwa')])
  assert.deepEqual(JSON.parse(second).session + JSON.parse(second).blocks, 's1text')

  const edited = JSON.parse(await reply([user('raz', [image]), bot('inna odpowiedź'), user('dwa')]))
  assert.deepEqual([edited.session, edited.blocks], ['s2', ['text', 'image', 'text']])
})

test('ACP: pyta o zgodę i przekazuje odmowę', async (t) => {
  const asked = []
  const { reply } = start(t, { ask: async ({ title }) => void asked.push(title) })
  assert.equal(await reply([user('narzędzie')]), 'krok|nie')
  assert.match(await reply([user('narzędzie cicho')]), /nie dostałem zgody/)
  assert.deepEqual(asked, ['Agent: rm', 'Agent: rm'])
})

test('ACP: przerwanie zatrzymuje agenta', { timeout: 10_000 }, async (t) => {
  const { provider } = start(t)
  const stop = new AbortController()
  const request = { chat: 'c', messages: [user('czekaj')], think: false, instructions: '' }
  const iterator = (await provider.reply(request, {}, stop.signal))[Symbol.asyncIterator]()
  assert.equal((await iterator.next()).value, 'czekam')
  stop.abort()
  // Kończy się dopiero, gdy agent potwierdzi session/cancel.
  await assert.rejects(iterator.next())
})

test('ACP: po awarii zgłasza błąd i uruchamia agenta ponownie', async (t) => {
  const { reply } = start(t)
  await assert.rejects(reply([user('padnij')]), /przestało działać/)
  assert.equal(JSON.parse(await reply([user('raz')])).session, 's1')
})

test('ACP: lista modeli, brak logowania i brak programu', async (t) => {
  assert.deepEqual(await start(t).provider.describe(), {
    plan: 'Pro',
    fields: { model: { value: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] } },
  })
  await assert.rejects(start(t, { extra: ['wylogowany'] }).provider.describe(), { code: 'setup', message: /agent login/ })
  await assert.rejects(start(t, { command: () => null }).provider.describe(), { code: 'missing' })
})

test('ACP: zmiana profilu rozdziela sesje i zachowuje instrukcje obu agentów', async (t) => {
  const { readFile } = await import('node:fs/promises')
  const { reply, folder } = start(t)
  const first = await reply([user('raz')], { profile: 'byte' })
  const second = await reply([user('raz'), bot(first), user('dwa')], { profile: 'luna' })
  assert.notEqual(JSON.parse(first).session, JSON.parse(second).session)
  for (const id of ['byte', 'luna']) {
    const rules = await readFile(path.join(folder, 'profile-' + id, 'AGENTS.md'), 'utf8')
    assert.equal(rules.split('\n')[0], id)
  }
})
