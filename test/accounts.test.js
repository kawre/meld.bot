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
import { createConnection } from '../providers/process.js'
import { toBlocks } from '../providers/transcript.js'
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

async function read(provider, messages, { model = 'm', effort, think = false, signal = new AbortController().signal } = {}) {
  let text = ''
  for await (const part of await provider.reply({ messages, think, instructions: 'Be "nice".' }, { model, effort }, signal)) text += part
  return text
}

test('the chosen effort reaches the program, and longer thinking still raises it', async (t) => {
  const levels = [{}, { effort: 'medium' }, { effort: 'medium', think: true }]
  const codex = chatgpt(t)
  const code = claude(t)
  const sent = []
  for (const level of levels) {
    const { args } = JSON.parse(await read(code, [user('one')], level))
    sent.push([JSON.parse(await read(codex, [user('one')], level)).effort, args[args.indexOf('--effort') + 1]])
  }
  assert.deepEqual(sent, [['low', 'low'], ['medium', 'medium'], ['high', 'high']])
})

/** A fake `codex app-server`: echoes the parameters it received. */
const CODEX = `
const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
let start, turn
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  const threadId = 't1'
  const say = (text) => send({ method: 'item/completed', params: { threadId, item: { type: 'agentMessage', text } } })
  const end = (status, error = null) => send({ method: 'turn/completed', params: { threadId, turn: { status, error } } })
  if (method === 'account/read') send({ id, result: { account: process.argv.includes('signed-out') ? null : { type: 'chatgpt', planType: 'plus' } } })
  else if (method === 'model/list') send({ id, result: { data: [{ model: 'x', displayName: 'X', hidden: true }, { model: 'a', displayName: 'A' }, { model: 'b', displayName: 'B', isDefault: true }] } })
  else if (method === 'account/rateLimits/read') send({ id, result: { rateLimits: {
    primary: { windowDurationMins: 10080, usedPercent: 32, resetsAt: 2000000000 },
    secondary: { windowDurationMins: 300, usedPercent: 78, resetsAt: 1900000000 }
  } } })
  else if (method === 'config/read') send({ id, result: { config: { mcp_servers: { computer: {} } } } })
  else if (method === 'thread/start') { start = params; send({ id, result: { thread: { id: threadId } } }) }
  else if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'u1' } } })
    send({ method: 'thread/tokenUsage/updated', params: { threadId, tokenUsage: {
      last: { totalTokens: 12345 }, total: { totalTokens: 60000 }, modelContextWindow: 200000,
    } } })
    const { text } = params.input.at(-1)
    if (text === 'limit') end('failed', { message: 'out of limit', codexErrorInfo: 'usageLimitExceeded' })
    else if (text === 'crash') process.exit(1)
    else if (text === 'command') send({ id: 'z', method: 'item/commandExecution/requestApproval', params: { threadId, itemId: 'p', command: 'rm' } })
    else if (text !== 'wait') { say(JSON.stringify({ start, input: params.input, effort: params.effort })); end('completed') }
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

test('ChatGPT recognizes limit windows in any order', async (t) => {
  assert.deepEqual(await chatgpt(t).limits(), {
    fiveHour: { used: 78, resetsAt: 1900000000 },
    weekly: { used: 32, resetsAt: 2000000000 },
  })
})

test('ChatGPT: plan and models, not signed in and no program', async (t) => {
  assert.deepEqual(await chatgpt(t).describe(), {
    plan: 'Plus',
    fields: { model: { value: 'b', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] } },
  })
  await assert.rejects(chatgpt(t, 'signed-out').describe(), { code: 'setup', message: /codex login/ })
  await assert.rejects(createChatGPT({ folder: '', command: () => null }).describe(), { code: 'missing' })
})

test('the reply gets the last context state, without adding up calls', async (t) => {
  const settings = { load: () => ({ values: { chatgpt: { model: 'b' } } }) }
  const chat = createChat({ providers: [chatgpt(t)], settings })
  const run = startRun({
    chat, id: 'test', agent: 'meldbot', history: [{ ...user('hey'), id: 'q' }],
    think: false, newId: () => 'a', now: Date.now, onChange() {}, onTitle() {}, onNext() {},
  })
  const { messages } = await run.done
  const ctx = messages.at(-1).context
  assert.equal(ctx.provider, 'chatgpt')
  assert.equal(ctx.model, 'b')
  assert.equal(ctx.used, 12345)
  assert.equal(ctx.limit, 189474)
  assert.equal(ctx.window, 200000)
  assert.ok(ctx.parts.instructions > 0)
  assert.ok(ctx.parts.history > 0)
  assert.equal(ctx.parts.attachments, 0)
  assert.equal(ctx.parts.tools, 0)
})

test('Claude tells the exact model behind the chosen alias', async (t) => {
  const settings = { load: () => ({ values: { claude: { model: 'sonnet' } } }) }
  const run = startRun({
    chat: createChat({ providers: [claude(t)], settings }), id: 'test', agent: 'meldbot', history: [{ ...user('context'), id: 'q' }],
    think: false, newId: () => 'a', now: Date.now, onChange() {}, onTitle() {}, onNext() {},
  })
  const { messages } = await run.done
  assert.deepEqual(messages.at(-1).spent, { calls: 1, input: 11, saved: 7, reused: 5, output: 3 })
  const ctx = messages.at(-1).context
  assert.equal(ctx.provider, 'claude')
  assert.equal(ctx.model, 'sonnet')
  assert.equal(ctx.used, 17)
  assert.equal(ctx.limit, 367000)
  assert.equal(ctx.window, 1000000)
  assert.equal(ctx.exact, 'claude-sonnet-5-6')
  assert.ok(ctx.parts.instructions > 0)
  assert.ok(ctx.parts.history > 0)
})

test('ChatGPT: no saved chat or MCP servers, commands only with permission', async (t) => {
  const provider = chatgpt(t)
  const { start, input, effort } = JSON.parse(await read(provider, [user('one', [image]), bot('two'), user('three')], { think: true }))
  assert.deepEqual([start.sandbox, start.approvalPolicy, start.ephemeral, start.model], ['read-only', 'untrusted', true, 'm'])
  assert.deepEqual(start.config.mcp_servers, { computer: { enabled: false } })
  assert.equal(start.baseInstructions, 'Be "nice".')
  assert.equal(effort, 'high')
  assert.deepEqual(input.map(({ type }) => type), ['text', 'image', 'text'])
  assert.match(input[0].text, /User: \[file: a\.png\] one\n\nYou: two/)
  assert.equal(await read(provider, [user('command')]), 'decline')
})

test('ChatGPT: limit, crash and interruption', { timeout: 10_000 }, async (t) => {
  const provider = chatgpt(t)
  await assert.rejects(read(provider, [user('limit')]), { code: 'limit', message: /out of limit/ })
  await assert.rejects(read(provider, [user('crash')]), /stopped working/)
  const stop = new AbortController()
  setTimeout(() => stop.abort(), 300)
  assert.equal(await read(provider, [user('wait')], { signal: stop.signal }), '')
})

/** A fake `claude`: `auth status` and one reply to stream-json input. */
const CLAUDE = `
const args = process.argv.slice(1)
const send = (m) => console.log(JSON.stringify(m))
if (args.includes('auth')) send(args.includes('signed-out') ? { loggedIn: false } : { loggedIn: true, subscriptionType: 'pro', email: 'secret@example.com' })
else require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { content } = JSON.parse(line).message
  const text = content.at(-1).text.replace('User:\\n', '')
  if (text === 'wait') return setInterval(() => {}, 1000)
  if (text === 'crash') process.exit(1)
  if (text === 'quota') {
    send({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType: 'five_hour', utilization: 0.27 } })
    send({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day', resetsAt: 2000000000 } })
    return
  }
  if (text === 'context') {
    const model = 'claude-sonnet-5-6'
    send({ type: 'assistant', message: { id: 'm1', model, content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 2 } } })
    send({ type: 'result', subtype: 'success', is_error: false, result: 'ok', modelUsage: { [model]: { contextWindow: 1000000, inputTokens: 10, cacheReadInputTokens: 5, cacheCreationInputTokens: 7, outputTokens: 2 }, helper: { inputTokens: 1, outputTokens: 1 } } })
  } else if (text === 'limit' || text === 'signed-out') {
    send({ type: 'assistant', error: text === 'limit' ? 'rate_limit' : 'authentication_failed' })
    send({ type: 'result', subtype: 'success', is_error: true, result: 'refusal' })
  } else send({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify({ args, content }) })
  process.exit()
})`

const claude = (t, ...extra) => createClaude({ folder: temp(t), command: node, before: ['-e', CLAUDE, '--', ...extra] })

test('Claude finishes after a refusal without waiting for a result and keeps both limits', { timeout: 5000 }, async (t) => {
  const provider = claude(t)
  await assert.rejects(read(provider, [user('quota')]), { code: 'limit' })
  const quota = await provider.limits()
  assert.equal(quota.fiveHour.used, 27)
  assert.deepEqual(quota.weekly, { used: 100, resetsAt: 2000000000 })
  assert.equal(quota.rejected, true)
})

test('Claude: limits from the /usage report, without asking the model', async (t) => {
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

test('Antigravity: limits of the models closer to running out, and a readable error from an older program', async (t) => {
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

test('Claude: plan without personal data, not signed in and no program', async (t) => {
  const details = await claude(t).describe()
  assert.equal(details.plan, 'Pro')
  assert.ok(!JSON.stringify(details).includes('secret'))
  await assert.rejects(claude(t, 'signed-out').describe(), { code: 'setup', message: /claude auth login/ })
  await assert.rejects(createClaude({ folder: '', command: () => null }).describe(), { code: 'missing' })
})

test("Claude: search and commands, without the user's settings", async (t) => {
  const { args, content } = JSON.parse(await read(claude(t), [user('one', [image]), bot('two'), user('three')], { model: 'opus' }))
  const value = (flag) => args[args.indexOf(flag) + 1]
  assert.deepEqual([value('--tools'), value('--setting-sources'), value('--model'), value('--effort')], [`WebSearch,${process.platform === 'win32' ? 'PowerShell' : 'Bash'}`, '', 'opus', 'low'])
  assert.ok(!args.includes('--allowedTools'), 'every tool asks, and Meldbot answers by the mode of the chat')
  assert.ok(args.includes('--strict-mcp-config') && args.includes('--no-session-persistence'))
  assert.match(value('--system-prompt'), /^Be "nice"\.\nThe message you get holds the whole chat/)
  assert.deepEqual(content.map(({ type, text }) => text ?? type), ['image', 'User:\n[file: a.png]\none', 'You:\ntwo', 'User:\nthree'])
  assert.deepEqual(content[0].source, { type: 'base64', media_type: 'image/png', data: 'AAAA' })
})

test('Claude: each message only adds to the end of what was sent before, so it can be read from the cache', () => {
  const chat = [{ ...user('one', [image]), note: 'a note' }, bot('looking'), bot('two'), user('three'), bot('four'), user('five')]
  const sent = [1, 4, 6].map((length) => toBlocks(chat.slice(0, length)))
  assert.deepEqual(sent.map(({ length }) => length), [2, 4, 6])
  assert.deepEqual(sent[1].slice(0, 2), sent[0])
  assert.deepEqual(sent[2].slice(0, 4), sent[1])
  assert.equal(sent[1][2].text, 'You:\nlooking\n\ntwo')
  assert.deepEqual(toBlocks(chat, 'Task #1').slice(1), sent[2])
})

test('Claude: on a separate computer the browser tools wait until they are needed', async (t) => {
  const provider = createClaude({ folder: temp(t), computer: 'http://gateway:8931/mcp', command: node, before: ['-e', CLAUDE, '--'] })
  const ask = async (more) => {
    let text = ''
    for await (const part of await provider.reply({ messages: [user('one')], think: false, instructions: 'x', tools: { url: 'http://127.0.0.1:1/' }, ...more }, { model: 'opus' }, AbortSignal.timeout(5000))) text += part
    const { args } = JSON.parse(text)
    const value = (flag) => args[args.indexOf(flag) + 1]
    return [value('--tools'), Object.values(JSON.parse(value('--mcp-config')).mcpServers).map(({ alwaysLoad }) => alwaysLoad)]
  }
  assert.deepEqual(await ask({ place: { chat: 'c', agent: 'a' } }), ['WebSearch,ToolSearch', [undefined, true]])
  assert.deepEqual(await ask({ place: { chat: 'c', agent: 'editor', browser: false } }), ['WebSearch', [undefined, true]])
})

test('Claude: limit, signing out, crash and interruption', { timeout: 10_000 }, async (t) => {
  const provider = claude(t)
  await assert.rejects(read(provider, [user('limit')]), { code: 'limit' })
  await assert.rejects(read(provider, [user('signed-out')]), { code: 'setup' })
  await assert.rejects(read(provider, [user('crash')]), { code: 'model' })
  const stop = new AbortController()
  setTimeout(() => stop.abort(), 300)
  assert.equal(await read(provider, [user('wait')], { signal: stop.signal }), '')
})

test('createConnection recovers after a failed greet and only logs errors from onNotify', { timeout: 10_000 }, async (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  let starts = 0
  let notified = 0
  const script = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method } = JSON.parse(line)
  if (method === 'greet') {
    if (process.argv.includes('fail')) send({ id, error: { code: -1, message: 'bad init' } })
    else {
      send({ method: 'ping', params: {} })
      send({ id, result: { ok: true } })
    }
  } else if (method === 'echo') send({ id, result: { ok: true } })
})`
  let fail = true
  const connection = createConnection({
    label: 'Test',
    command: () => process.execPath,
    args: ['-e', script, '--'],
    folder: temp(t, () => connection.stop()),
    greet: async (link) => {
      starts++
      if (fail) {
        fail = false
        throw new Error('greet failed')
      }
      await link.call('greet', {})
    },
    onNotify: () => {
      notified++
      throw new Error('notify boom')
    },
    onRequest: async () => undefined,
  })
  await assert.rejects(connection.get(), /greet failed/)
  const link = await connection.get()
  assert.deepEqual(await link.call('echo', {}), { ok: true })
  assert.equal(starts, 2)
  assert.equal(notified, 1)
  assert.deepEqual(logged.mock.calls.map(({ arguments: [error] }) => error.message), ['notify boom'])
})

test('Claude handles spawn errors cleanly without crashing', { timeout: 10_000 }, async (t) => {
  const missingBinary = path.join(temp(t), 'does-not-exist-claude')
  const provider = createClaude({ folder: temp(t), command: () => missingBinary })
  await assert.rejects(provider.describe(), { code: 'setup' })
  await assert.rejects(read(provider, [user('hi')]), { code: 'model' })
})
