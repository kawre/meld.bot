import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createChatGPT } from '../providers/chatgpt.js'
import { createClaude } from '../providers/claude.js'

const node = () => process.execPath
const image = { name: 'a.png', kind: 'image', data: 'data:image/png;base64,AAAA' }
const user = (text, files = []) => ({ role: 'user', text, files })
const bot = (text) => ({ role: 'assistant', text, files: [] })

function temp(t, stop = () => {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-konto-'))
  t.after(() => {
    stop()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  return folder
}

async function read(provider, messages, { model = 'm', think = false, signal = new AbortController().signal } = {}) {
  let text = ''
  for await (const part of await provider.reply({ messages, think, instructions: 'Bądź "miły".' }, { model }, signal)) text += part
  return text
}

/** Atrapa `codex app-server`: odsyła parametry, które dostała. */
const CODEX = `
const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
let start, turn
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  const threadId = 't1'
  const say = (text) => send({ method: 'item/completed', params: { threadId, item: { type: 'agentMessage', text } } })
  const end = (status, error = null) => send({ method: 'turn/completed', params: { threadId, turn: { status, error } } })
  if (method === 'account/read') send({ id, result: { account: process.argv.includes('wylogowany') ? null : { type: 'chatgpt', planType: 'plus' } } })
  else if (method === 'model/list') send({ id, result: { data: [{ model: 'x', displayName: 'X', hidden: true }, { model: 'a', displayName: 'A' }, { model: 'b', displayName: 'B', isDefault: true }] } })
  else if (method === 'config/read') send({ id, result: { config: { mcp_servers: { komputer: {} } } } })
  else if (method === 'thread/start') { start = params; send({ id, result: { thread: { id: threadId } } }) }
  else if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'u1' } } })
    const { text } = params.input.at(-1)
    if (text === 'limit') end('failed', { message: 'koniec limitu', codexErrorInfo: 'usageLimitExceeded' })
    else if (text === 'padnij') process.exit(1)
    else if (text === 'polecenie') send({ id: 'z', method: 'item/commandExecution/requestApproval', params: { threadId, itemId: 'p', command: 'rm' } })
    else if (text !== 'czekaj') { say(JSON.stringify({ start, input: params.input, effort: params.effort })); end('completed') }
  }
  else if (method === 'turn/interrupt') { send({ id, result: {} }); end('interrupted') }
  else if (id === 'z') { say(result.decision); end('completed') }
  else if (id !== undefined) send({ id, result: {} })
})`

function chatgpt(t, ...extra) {
  let provider
  const folder = temp(t, () => provider.stop())
  provider = createChatGPT({ folder, ask: async () => false, command: node, before: ['-e', CODEX, '--', ...extra] })
  return provider
}

test('ChatGPT: plan i modele, brak logowania i brak programu', async (t) => {
  assert.deepEqual(await chatgpt(t).describe(), {
    plan: 'Plus',
    fields: { model: { value: 'b', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] } },
  })
  await assert.rejects(chatgpt(t, 'wylogowany').describe(), { code: 'setup', message: /codex login/ })
  await assert.rejects(createChatGPT({ folder: '', command: () => null }).describe(), { code: 'missing' })
})

test('ChatGPT: rozmowa bez zapisu i serwerów MCP, polecenia tylko za zgodą', async (t) => {
  const provider = chatgpt(t)
  const { start, input, effort } = JSON.parse(await read(provider, [user('raz', [image]), bot('dwa'), user('trzy')], { think: true }))
  assert.deepEqual([start.sandbox, start.approvalPolicy, start.ephemeral, start.model], ['read-only', 'untrusted', true, 'm'])
  assert.deepEqual(start.config.mcp_servers, { komputer: { enabled: false } })
  assert.equal(start.baseInstructions, 'Bądź "miły".')
  assert.equal(effort, 'high')
  assert.deepEqual(input.map(({ type }) => type), ['text', 'image', 'text'])
  assert.match(input[0].text, /Użytkownik: \[plik: a\.png\] raz\n\nTy: dwa/)
  assert.equal(await read(provider, [user('polecenie')]), 'decline')
})

test('ChatGPT: limit, awaria i przerwanie', { timeout: 10_000 }, async (t) => {
  const provider = chatgpt(t)
  await assert.rejects(read(provider, [user('limit')]), { code: 'limit', message: /koniec limitu/ })
  await assert.rejects(read(provider, [user('padnij')]), /przestało działać/)
  const stop = new AbortController()
  setTimeout(() => stop.abort(), 300)
  assert.equal(await read(provider, [user('czekaj')], { signal: stop.signal }), '')
})

/** Atrapa `claude`: `auth status` i jedna odpowiedź na wejście stream-json. */
const CLAUDE = `
const args = process.argv.slice(1)
const send = (m) => console.log(JSON.stringify(m))
if (args.includes('auth')) send(args.includes('wylogowany') ? { loggedIn: false } : { loggedIn: true, subscriptionType: 'pro', email: 'tajny@example.com' })
else require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { content } = JSON.parse(line).message
  const { text } = content.at(-1)
  if (text === 'czekaj') return setInterval(() => {}, 1000)
  if (text === 'padnij') process.exit(1)
  if (text === 'limit' || text === 'wylogowany') {
    send({ type: 'assistant', error: text === 'limit' ? 'rate_limit' : 'authentication_failed' })
    send({ type: 'result', subtype: 'success', is_error: true, result: 'odmowa' })
  } else send({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify({ args, content }) })
  process.exit()
})`

const claude = (t, ...extra) => createClaude({ folder: temp(t), command: node, before: ['-e', CLAUDE, '--', ...extra] })

test('Claude: plan bez danych osobowych, brak logowania i brak programu', async (t) => {
  const details = await claude(t).describe()
  assert.equal(details.plan, 'Pro')
  assert.ok(!JSON.stringify(details).includes('tajny'))
  await assert.rejects(claude(t, 'wylogowany').describe(), { code: 'setup', message: /claude auth login/ })
  await assert.rejects(createClaude({ folder: '', command: () => null }).describe(), { code: 'missing' })
})

test('Claude: wyszukiwarka i polecenia, bez ustawień użytkownika', async (t) => {
  const { args, content } = JSON.parse(await read(claude(t), [user('raz', [image]), bot('dwa'), user('trzy')], { model: 'opus' }))
  const value = (flag) => args[args.indexOf(flag) + 1]
  assert.deepEqual([value('--tools'), value('--setting-sources'), value('--model'), value('--effort')], [`WebSearch,${process.platform === 'win32' ? 'PowerShell' : 'Bash'}`, '', 'opus', 'low'])
  assert.equal(value('--allowedTools'), 'WebSearch')
  assert.ok(args.includes('--strict-mcp-config') && args.includes('--no-session-persistence'))
  assert.equal(value('--system-prompt'), 'Bądź "miły".')
  assert.deepEqual(content.map(({ type }) => type), ['text', 'image', 'text'])
  assert.deepEqual(content[1].source, { type: 'base64', media_type: 'image/png', data: 'AAAA' })
})

test('Claude: limit, wylogowanie, awaria i przerwanie', { timeout: 10_000 }, async (t) => {
  const provider = claude(t)
  await assert.rejects(read(provider, [user('limit')]), { code: 'limit' })
  await assert.rejects(read(provider, [user('wylogowany')]), { code: 'setup' })
  await assert.rejects(read(provider, [user('padnij')]), { code: 'model' })
  const stop = new AbortController()
  setTimeout(() => stop.abort(), 300)
  assert.equal(await read(provider, [user('czekaj')], { signal: stop.signal }), '')
})
