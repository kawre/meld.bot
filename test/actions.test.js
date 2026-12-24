// What the account programs report as the agents' actions, and how they get Meldbot's own tools.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createActions } from '../core/actions.js'
import { createAcpProvider } from '../providers/acp.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createClaude } from '../providers/claude.js'

const TOOLS = 'http://127.0.0.1:1234/secret'
const SECRET = 'hunter2'

/** Runs one reply of a provider on a fake program, and collects the actions the way a run does. */
async function play(t, create, code, request = {}, options = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-actions-'))
  const provider = create({ folder, ask: () => assert.fail('should not ask'), command: () => process.execPath, before: ['-e', code, '--'], ...options })
  t.after(() => {
    provider.stop?.()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const reports = []
  const seen = []
  let actions = []
  const collect = createActions((next) => (actions = next), () => 1)
  const onAction = (one) => {
    reports.push(one)
    collect({ ...one, agent: 'byte' })
    const now = actions.find(({ id }) => id === one.id)
    if (now) seen.push(`${now.id} ${now.kind} ${now.state}`)
  }
  let out = ''
  const full = { chat: '', place: { chat: 'c', agent: 'byte' }, messages: [{ role: 'user', text: 'go', files: [] }], think: false, instructions: 'x', tools: { url: TOOLS }, onAction, ...request }
  for await (const part of await provider.reply(full, { model: 'm' }, new AbortController().signal)) if (typeof part === 'string') out += part
  assert.ok(!JSON.stringify(reports).includes(SECRET), 'typed text must not be reported')
  return { out, seen, actions: actions.map(({ id, kind, detail, state }) => [id, kind, detail, state]) }
}

const typed = { element: 'Password field', text: SECRET }

const CLAUDE = `
const send = (m) => console.log(JSON.stringify(m))
require('node:readline').createInterface({ input: process.stdin }).once('line', () => {
  const use = (id, name, input) => send({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
  const done = (id, is_error) => send({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] } })
  use('1', 'PowerShell', { command: 'Get-ChildItem\\n  -Force' })
  done('1')
  use('2', 'WebSearch', { query: 'weather' })
  done('2', true)
  use('3', 'mcp__meldbot_computer__browser_type', ${JSON.stringify(typed)})
  done('3')
  use('4', 'mcp__meldbot_team__message_agent', { agent: 'luna', message: 'hi' })
  done('4')
  use('5', 'mcp__meldbot_computer__shell', { command: 'ls' })
  send({ type: 'result', subtype: 'success', result: JSON.stringify([...process.argv.slice(1), '--address', process.env.TEAM_TOOLS]) })
})`

test('Claude reports its tools, their failures, and nothing about the tools of Meldbot itself', async (t) => {
  const { actions, seen } = await play(t, createClaude, CLAUDE)
  assert.deepEqual(actions, [
    ['1', 'command', 'Get-ChildItem -Force', 'done'],
    ['2', 'search', 'weather', 'failed'],
    ['3', 'browser', 'Password field', 'done'],
    ['5', 'command', 'ls', 'working'],
  ])
  assert.deepEqual(seen.slice(0, 2), ['1 command working', '1 command done'])
})

test("Claude gets Meldbot's tools and may use them without asking, also next to a separate computer", async (t) => {
  const flags = async (options) => {
    const args = JSON.parse((await play(t, createClaude, CLAUDE, {}, options)).out)
    return (name) => args[args.indexOf(name) + 1]
  }
  const own = await flags()
  assert.equal(own('--allowedTools'), 'WebSearch,mcp__meldbot_team')
  assert.deepEqual(JSON.parse(own('--mcp-config')), { mcpServers: { meldbot_team: { type: 'http', url: '${TEAM_TOOLS}' } } })
  assert.equal(own('--address'), TOOLS, 'whoever knows the address can act as this agent, and anyone can read arguments')
  const separate = await flags({ computer: 'http://gateway:8931/mcp' })
  assert.equal(separate('--allowedTools'), 'WebSearch,mcp__meldbot_computer,mcp__meldbot_team')
  assert.deepEqual(Object.keys(JSON.parse(separate('--mcp-config')).mcpServers), ['meldbot_computer', 'meldbot_team'])
})

const CODEX = `
const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
const threadId = 't'
let start
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  const item = (at, item) => send({ method: 'item/' + at, params: { threadId, item } })
  const both = (before, after) => { item('started', before); item('completed', { ...before, ...after }) }
  if (method === 'account/read') send({ id, result: { account: { type: 'chatgpt' } } })
  else if (method === 'config/read') send({ id, result: { config: {} } })
  else if (method === 'thread/start') { start = params; send({ id, result: { thread: { id: threadId } } }) }
  else if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'u' } } })
    both({ type: 'commandExecution', id: '1', command: 'ls' }, { status: 'completed' })
    both({ type: 'commandExecution', id: '2', command: 'rm x' }, { status: 'declined' })
    both({ type: 'webSearch', id: '3', query: '' }, { query: 'weather' })
    both({ type: 'mcpToolCall', id: '4', server: 'meldbot_computer', tool: 'browser_type', arguments: ${JSON.stringify(typed)} }, { status: 'failed' })
    both({ type: 'mcpToolCall', id: '5', server: 'meldbot_team', tool: 'read_skill', arguments: { name: 'x' } }, { status: 'completed' })
    both({ type: 'fileChange', id: '6', changes: [{ path: 'a.txt' }, { path: 'b.txt' }] }, { status: 'completed' })
    item('started', { type: 'commandExecution', id: '7', command: 'sleep 9' })
    item('completed', { type: 'agentMessage', id: '8', text: JSON.stringify(start.config.mcp_servers) })
    send({ method: 'turn/completed', params: { threadId, turn: { status: 'completed' } } })
  } else if (id !== undefined) send({ id, result: {} })
})`

test("Codex reports its work with how it ended, and gets Meldbot's tools approved in advance", async (t) => {
  const { actions, seen, out } = await play(t, createChatGPT, CODEX)
  assert.deepEqual(actions, [
    ['1', 'command', 'ls', 'done'],
    ['2', 'command', 'rm x', 'failed'],
    ['3', 'search', 'weather', 'done'],
    ['4', 'browser', 'Password field', 'failed'],
    ['6', 'files', 'a.txt, b.txt', 'done'],
    ['7', 'command', 'sleep 9', 'working'],
  ])
  assert.deepEqual(seen.slice(0, 2), ['1 command working', '1 command done'])
  // The last text is the servers the thread was started with.
  const { meldbot_team: team } = JSON.parse(out.slice(out.indexOf('{')))
  assert.deepEqual([team.url, team.default_tools_approval_mode], [TOOLS, 'approve'])
  assert.ok(team.tool_timeout_sec >= 600, 'another agent can take long')
})

const ACP = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const options = [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }]
const update = (update) => send({ method: 'session/update', params: { sessionId: 's', update } })
const call = (toolCallId, more) => update({ sessionUpdate: 'tool_call', toolCallId, status: 'pending', ...more })
const change = (toolCallId, more) => update({ sessionUpdate: 'tool_call_update', toolCallId, ...more })
let servers, prompt, calls
const got = []
const next = () => send({ id: 'p' + got.length, method: 'session/request_permission', params: { sessionId: 's', toolCall: calls[got.length], options } })
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  if (method === 'session/new') { servers = params.mcpServers; send({ id, result: { sessionId: 's' } }) }
  else if (method === 'session/prompt') {
    prompt = id
    const team = servers.at(-1).name
    call('1', { title: 'List files', kind: 'execute', rawInput: { command: 'ls -la' } })
    change('1', { status: 'in_progress' })
    change('1', { status: 'completed' })
    call('2', { title: 'weather', kind: 'fetch' })
    change('2', { status: 'failed' })
    call('3', { title: 'Typing', kind: 'other', rawInput: { ServerName: 'meldbot_computer', ToolName: 'browser_type', Arguments: ${JSON.stringify(typed)} } })
    change('3', { status: 'completed' })
    call('4', { title: 'message_agent', kind: 'other', rawInput: { ServerName: team, ToolName: 'message_agent', Arguments: { agent: 'luna', message: 'hi' } } })
    change('4', { status: 'completed' })
    call('5', { title: 'Read ' + team + '/message_agent.json', kind: 'read' })
    change('5', { status: 'completed' })
    call('6', { title: 'notes.md', kind: 'edit' })
    calls = [
      { name: 'call_mcp_tool', rawInput: { ServerName: team, ToolName: 'message_agent' } },
      { name: 'call_mcp_tool', rawInput: { ServerName: 'other', ToolName: 'message_agent' } },
      { title: 'rm', name: 'run_command', rawInput: { ServerName: team } },
    ]
    next()
  } else if (String(id).startsWith('p')) {
    got.push(result.outcome.optionId)
    if (calls[got.length]) return next()
    update({ sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text: JSON.stringify({ got, servers }) } })
    send({ id: prompt, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`

const acp = ({ before, ...options }) => createAcpProvider({ id: 'x', label: 'Agent', args: before, ...options })

test("an ACP agent reports its tool calls and uses Meldbot's tools without asking, but still asks for the rest", async (t) => {
  const asked = []
  const { actions, seen, out } = await play(t, acp, ACP, {}, { ask: async ({ title }) => void asked.push(title) })
  assert.deepEqual(actions, [
    ['1', 'command', 'ls -la', 'done'],
    ['2', 'search', 'weather', 'failed'],
    ['3', 'browser', 'Password field', 'done'],
    ['6', 'files', 'notes.md', 'working'],
  ])
  assert.deepEqual(seen.slice(0, 3), ['1 command working', '1 command working', '1 command done'])
  const { got, servers: [team, ...others] } = JSON.parse(out)
  assert.deepEqual([got, others], [['yes', 'no', 'no'], []])
  assert.equal(asked.length, 2)
  assert.deepEqual([team.type, team.url, team.headers], ['http', TOOLS, []])
  assert.match(team.name, /^meldbot_team_[0-9a-f]{8}$/)
})
