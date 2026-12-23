import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createChat } from '../core/chat.js'
import { startRun } from '../core/run.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createAntigravity } from '../providers/antigravity.js'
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
  else if (method === 'account/rateLimits/read') send({ id, result: { rateLimits: {
    primary: { windowDurationMins: 10080, usedPercent: 32, resetsAt: 2000000000 },
    secondary: { windowDurationMins: 300, usedPercent: 78, resetsAt: 1900000000 }
  } } })
  else if (method === 'config/read') send({ id, result: { config: { mcp_servers: { komputer: {} } } } })
  else if (method === 'thread/start') { start = params; send({ id, result: { thread: { id: threadId } } }) }
  else if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'u1' } } })
    send({ method: 'thread/tokenUsage/updated', params: { threadId, tokenUsage: {
      last: { totalTokens: 12345 }, total: { totalTokens: 60000 }, modelContextWindow: 200000,
    } } })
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

test('ChatGPT rozpoznaje okna limitów niezależnie od kolejności', async (t) => {
  assert.deepEqual(await chatgpt(t).limits(), {
    fiveHour: { used: 78, resetsAt: 1900000000 },
    weekly: { used: 32, resetsAt: 2000000000 },
  })
})

test('ChatGPT: plan i modele, brak logowania i brak programu', async (t) => {
  assert.deepEqual(await chatgpt(t).describe(), {
    plan: 'Plus',
    fields: { model: { value: 'b', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] } },
  })
  await assert.rejects(chatgpt(t, 'wylogowany').describe(), { code: 'setup', message: /codex login/ })
  await assert.rejects(createChatGPT({ folder: '', command: () => null }).describe(), { code: 'missing' })
})

test('do odpowiedzi trafia ostatni stan kontekstu, bez sumowania wywołań', async (t) => {
  const settings = { load: () => ({ values: { chatgpt: { model: 'b' } } }) }
  const chat = createChat({ providers: [chatgpt(t)], settings })
  const run = startRun({
    chat, id: 'test', agent: 'byte', history: [{ ...user('hej'), id: 'q' }],
    think: false, newId: () => 'a', now: Date.now, onChange() {},
  })
  const { messages } = await run.done
  assert.deepEqual(messages.at(-1).context, { provider: 'chatgpt', model: 'b', used: 12345, limit: 200000 })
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
  if (text === 'quota') {
    send({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType: 'five_hour', utilization: 0.27 } })
    send({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day', resetsAt: 2000000000 } })
    return
  }
  if (text === 'limit' || text === 'wylogowany') {
    send({ type: 'assistant', error: text === 'limit' ? 'rate_limit' : 'authentication_failed' })
    send({ type: 'result', subtype: 'success', is_error: true, result: 'odmowa' })
  } else send({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify({ args, content }) })
  process.exit()
})`

const claude = (t, ...extra) => createClaude({ folder: temp(t), command: node, before: ['-e', CLAUDE, '--', ...extra] })

test('Claude kończy pracę po odmowie bez czekania na wynik i zachowuje oba limity', { timeout: 5000 }, async (t) => {
  const provider = claude(t)
  await assert.rejects(read(provider, [user('quota')]), { code: 'limit' })
  const quota = await provider.limits()
  assert.equal(quota.fiveHour.used, 27)
  assert.deepEqual(quota.weekly, { used: 100, resetsAt: 2000000000 })
  assert.equal(quota.rejected, true)
})

test('Claude: limity z raportu /usage, bez pytania modelu', async (t) => {
  const report = { limits: [
    { kind: 'session', percent: 41.6, resets_at: '2030-01-01T00:00:00Z' },
    { kind: 'weekly_all', percent: 0, resets_at: null },
    { kind: 'weekly_scoped', percent: 90, resets_at: null },
  ] }
  const fake = `if (process.argv.includes('/usage')) console.log(JSON.stringify({ type: 'assistant', usage_report: { rate_limits: ${JSON.stringify(report)} } }))`
  const provider = createClaude({ folder: temp(t), command: node, before: ['-e', fake, '--'] })
  assert.deepEqual(await provider.limits(), {
    fiveHour: { used: 42, resetsAt: Date.UTC(2030, 0) / 1000 },
    weekly: { used: 0, resetsAt: undefined },
    rejected: false,
  })
})

test('Antigravity: limity modeli, które są bliżej końca, i czytelny błąd starszego programu', async (t) => {
  const bucket = (window, left, reset_time) => ({ window, remaining_fraction: left, reset_time })
  const groups = [
    { name: 'Claude and GPT models', buckets: [bucket('weekly', 1), bucket('5h', 1)] },
    { name: 'Gemini Models', buckets: [bucket('weekly', 0.624, '2030-01-01T00:00:00Z'), bucket('5h', 0.85), bucket('monthly', 0)] },
  ]
  const agy = (code) => createAntigravity({ folder: temp(t), command: node, usage: ['-e', code] })
  assert.deepEqual(await agy(`console.log(${JSON.stringify(JSON.stringify({ command: { data: { groups } } }))})`).limits(), {
    weekly: { used: 38, resetsAt: Date.UTC(2030, 0) / 1000 },
    fiveHour: { used: 15, resetsAt: undefined },
  })
  await assert.rejects(agy('console.log("unknown command")').limits(), { code: 'model' })
})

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
