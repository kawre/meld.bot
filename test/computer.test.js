// The agents' separate computer: the gateway it reaches the internet through, and agents getting no commands on the server.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { connect } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createForward, createProxy } from '../docker/gateway.js'
import { createAcpProvider } from '../providers/acp.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createClaude } from '../providers/claude.js'
import { createFilter } from '../server/addresses.js'

const URL_OF = 'http://gateway:8931/mcp'
/** What an agent gets: the same tools, labelled with its chat. */
const LABELLED = `${URL_OF}?chat=c1&agent=byte`

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return server.address().port
}

test('gateway: only public addresses and web ports', async () => {
  const allow = createFilter(['8.8.8.8'])
  assert.equal(await allow('1.1.1.1', 443), '1.1.1.1')
  assert.equal(await allow('1.1.1.1', 8080), '1.1.1.1')
  const inside = ['127.0.0.1', 'localhost', '10.0.0.5', '172.17.0.1', '172.30.0.1', '192.168.1.1', '100.100.100.100', '169.254.169.254', '0.0.0.0', '224.0.0.1', '8.8.8.8']
  // Other spellings of the same addresses.
  const tricks = ['2130706433', '0x7f.1', '127.1', '[::1]', '[::ffff:10.0.0.1]', '[::ffff:127.0.0.1]', '[fd00::1]']
  for (const host of [...inside, ...tricks]) await assert.rejects(allow(host, 80), host)
  for (const port of [22, 25, 0, 70000, NaN]) await assert.rejects(allow('1.1.1.1', port), /port not allowed/)
})

test('gateway: pages and tunnels work, and a refusal is readable', async (t) => {
  const site = await listen(t, createServer((req, res) => res.end(`${req.method} ${req.url} ${req.headers.host} ${req.headers['proxy-authorization'] ?? '-'}`)))
  const allow = async (host) => {
    if (host !== 'page.test') throw new Error('address not allowed')
    return '127.0.0.1'
  }
  const proxy = await listen(t, createProxy(allow))
  const get = (url) =>
    new Promise((resolve, reject) => {
      const headers = { host: new URL(url).host, 'proxy-authorization': 'secret' }
      request({ host: '127.0.0.1', port: proxy, path: url, headers, agent: false }, async (res) => resolve([res.statusCode, (await res.toArray()).join('')])).on('error', reject).end()
    })
  assert.deepEqual(await get(`http://page.test:${site}/a?b=1`), [200, `GET /a?b=1 page.test:${site} -`])
  assert.deepEqual(await get(`http://router.lan:${site}/`), [403, 'Meldbot gateway: address not allowed\n'])

  const tunnel = async (host) => {
    const socket = connect(proxy, '127.0.0.1')
    socket.write(`CONNECT ${host}:${site} HTTP/1.1\r\nhost: ${host}\r\n\r\n`)
    const [first] = await once(socket, 'data')
    return { socket, first: String(first) }
  }
  const { socket, first } = await tunnel('page.test')
  assert.match(first, /^HTTP\/1\.1 200/)
  socket.write('GET /tunnel HTTP/1.1\r\nhost: x\r\nconnection: close\r\n\r\n')
  assert.match((await socket.toArray()).join(''), /GET \/tunnel x/)
  assert.match((await tunnel('router.lan')).first, /^HTTP\/1\.1 403/)
})

test('gateway: forwards the tools, and disconnects right away when the computer is down', { timeout: 5000 }, async (t) => {
  const tools = await listen(t, createServer((_req, res) => res.end('ok')))
  const open = await listen(t, createForward('127.0.0.1', tools))
  assert.equal(await (await fetch(`http://127.0.0.1:${open}`, { headers: { connection: 'close' } })).text(), 'ok')
  const free = createServer()
  const dead = await listen(t, free)
  free.close()
  await assert.rejects(fetch(`http://127.0.0.1:${await listen(t, createForward('127.0.0.1', dead))}`))
})

/** Runs a provider on a fake program that echoes back what it received. */
async function echo(t, create, code, text = 'hey', more = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-komputer-'))
  const provider = create({ folder, ask: () => assert.fail('should not ask'), computer: URL_OF, command: () => process.execPath, before: ['-e', code, '--'] })
  t.after(() => {
    provider.stop?.()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  let out = ''
  for await (const part of await provider.reply({ chat: '', place: { chat: 'c1', agent: 'meldbot' }, messages: [{ role: 'user', text, files: [] }], think: false, instructions: 'x', ...more }, { model: 'm' }, new AbortController().signal)) out += part
  return out
}

test('Claude with a separate computer has no commands on the server and no password', async (t) => {
  process.env.MELDBOT_PASSWORD = 'secret-server-password'
  t.after(() => delete process.env.MELDBOT_PASSWORD)
  const result = JSON.parse(await echo(t, createClaude, `
    require('node:readline').createInterface({ input: process.stdin }).once('line', () => {
      const env = Object.keys(process.env).filter((name) => name.startsWith('MELDBOT_'))
      console.log(JSON.stringify({ type: 'result', subtype: 'success', result: JSON.stringify({ args: process.argv.slice(1), env }) }))
    })`))
  const after = (name) => result.args[result.args.indexOf(name) + 1]
  assert.equal(after('--tools'), 'WebSearch,ToolSearch')
  assert.ok(!result.args.includes('--allowedTools'))
  assert.deepEqual(JSON.parse(after('--mcp-config')), { mcpServers: { meldbot_computer: { type: 'http', url: LABELLED } } })
  assert.deepEqual(result.env, [])
})

test('ChatGPT with a separate computer has no commands on the server and refuses requests for them', async (t) => {
  const result = await echo(t, createChatGPT, `
    const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
    const threadId = 't'
    let start
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method, params, result } = JSON.parse(line)
      if (method === 'account/read') send({ id, result: { account: { type: 'chatgpt' } } })
      else if (method === 'config/read') send({ id, result: { config: { mcp_servers: { foreign: {} } } } })
      else if (method === 'thread/start') { start = params; send({ id, result: { thread: { id: threadId } } }) }
      else if (method === 'turn/start') { send({ id, result: { turn: { id: 'u' } } }); send({ id: 'z', method: 'item/fileChange/requestApproval', params: { threadId, itemId: 'p' } }) }
      else if (id === 'z') {
        const off = process.argv.filter((_, i) => process.argv[i - 1] === '--disable')
        send({ method: 'item/completed', params: { threadId, item: { type: 'agentMessage', text: JSON.stringify({ decision: result.decision, off, servers: start.config.mcp_servers }) } } })
        send({ method: 'turn/completed', params: { threadId, turn: { status: 'completed' } } })
      } else if (id !== undefined) send({ id, result: {} })
    })`)
  const { decision, off, servers } = JSON.parse(result)
  assert.equal(decision, 'decline')
  assert.ok(off.includes('shell_tool') && off.includes('unified_exec'))
  assert.deepEqual(servers.foreign, { enabled: false })
  assert.equal(servers.meldbot_computer.url, LABELLED)
  assert.equal(servers.meldbot_computer.default_tools_approval_mode, 'prompt')
})

test('An ACP agent does everything on its separate computer and nothing on the server', async (t) => {
  const agent = `
    const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
    const calls = [
      { name: 'call_mcp_tool', rawInput: { ServerName: 'OWN', ToolName: 'shell' } },
      { name: 'call_mcp_tool', rawInput: { ServerName: 'meldbot_computer', ToolName: 'shell' } },
      { name: 'call_mcp_tool', rawInput: { ServerName: 'other', ToolName: 'meldbot_computer' } },
      { name: 'run_command', rawInput: { CommandLine: 'cat /data/meldbot.db', ServerName: 'OWN' } },
      { name: 'mcp_meldbot_computer_0badc0de_shell', rawInput: { command: 'ls' } },
    ]
    const options = [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }]
    const got = []
    let servers, prompt
    const next = () => send({ id: 'p' + got.length, method: 'session/request_permission', params: { sessionId: 's', toolCall: calls[got.length], options } })
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method, params, result } = JSON.parse(line)
      if (method === 'session/new') { servers = params.mcpServers; for (const { rawInput } of calls) if (rawInput.ServerName === 'OWN') rawInput.ServerName = servers[0].name; send({ id, result: { sessionId: 's' } }) }
      else if (method === 'session/prompt') { prompt = id; next() }
      else if (String(id).startsWith('p')) {
        got.push(result.outcome.optionId)
        if (calls[got.length]) return next()
        send({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text: JSON.stringify({ got, servers }) } } } })
        send({ id: prompt, result: { stopReason: 'end_turn' } })
      } else if (id !== undefined) send({ id, result: {} })
    })`
  const result = JSON.parse(await echo(t, ({ before, ...options }) => createAcpProvider({ id: 'x', label: 'Agent', args: before, ...options }), agent))
  assert.deepEqual(result.got, ['yes', 'no', 'no', 'no', 'no'])
  const [{ name, ...server }, ...others] = result.servers
  assert.deepEqual([server, others], [{ type: 'http', url: LABELLED, headers: [] }, []])
  // `agy` renames a second server with the same name, and then its tools would be refused.
  assert.match(name, /^meldbot_computer_[0-9a-f]{8}$/)
})

test('a quiet request gets no computer, search or commands', async (t) => {
  const quiet = { quiet: true }
  const args = JSON.parse(await echo(t, createClaude, `
    require('node:readline').createInterface({ input: process.stdin }).once('line', () => {
      console.log(JSON.stringify({ type: 'result', subtype: 'success', result: JSON.stringify(process.argv.slice(1)) }))
    })`, 'hey', quiet))
  assert.equal(args[args.indexOf('--tools') + 1], '')
  assert.ok(!args.includes('--allowedTools') && !args.includes('--mcp-config'))

  const { config } = JSON.parse(await echo(t, createChatGPT, `
    const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
    let start
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method, params } = JSON.parse(line)
      if (method === 'thread/start') start = params
      if (id !== undefined) send({ id, result: method === 'config/read' ? { config: {} } : method === 'thread/start' ? { thread: { id: 't' } } : method === 'account/read' ? { account: { type: 'chatgpt' } } : {} })
      if (method === 'turn/start') {
        send({ method: 'item/completed', params: { threadId: 't', item: { type: 'agentMessage', id: 'a', text: JSON.stringify(start) } } })
        send({ method: 'turn/completed', params: { threadId: 't', turn: { status: 'completed' } } })
      }
    })`, 'hey', quiet))
  assert.deepEqual([config.web_search, config.mcp_servers], ['disabled', {}])
})
