// Osobny komputer agentów: bramka, przez którą wychodzi do internetu, i to, że agenci nie dostają poleceń na serwerze.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { connect } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createFilter, createForward, createProxy } from '../docker/gateway.js'
import { createAcpProvider } from '../providers/acp.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createClaude } from '../providers/claude.js'

const URL_OF = 'http://gateway:8931/mcp'

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return server.address().port
}

test('bramka: tylko publiczne adresy i porty stron', async () => {
  const allow = createFilter(['8.8.8.8'])
  assert.equal(await allow('1.1.1.1', 443), '1.1.1.1')
  assert.equal(await allow('1.1.1.1', 8080), '1.1.1.1')
  const inside = ['127.0.0.1', 'localhost', '10.0.0.5', '172.17.0.1', '172.30.0.1', '192.168.1.1', '100.100.100.100', '169.254.169.254', '0.0.0.0', '224.0.0.1', '8.8.8.8']
  // Inne zapisy tych samych adresów.
  const tricks = ['2130706433', '0x7f.1', '127.1', '[::1]', '[::ffff:10.0.0.1]', '[::ffff:127.0.0.1]', '[fd00::1]']
  for (const host of [...inside, ...tricks]) await assert.rejects(allow(host, 80), host)
  for (const port of [22, 25, 0, 70000, NaN]) await assert.rejects(allow('1.1.1.1', port), /port not allowed/)
})

test('bramka: strony i tunele działają, a odmowa jest czytelna', async (t) => {
  const site = await listen(t, createServer((req, res) => res.end(`${req.method} ${req.url} ${req.headers.host} ${req.headers['proxy-authorization'] ?? '-'}`)))
  const allow = async (host) => {
    if (host !== 'strona.test') throw new Error('address not allowed')
    return '127.0.0.1'
  }
  const proxy = await listen(t, createProxy(allow))
  const get = (url) =>
    new Promise((resolve, reject) => {
      const headers = { host: new URL(url).host, 'proxy-authorization': 'tajne' }
      request({ host: '127.0.0.1', port: proxy, path: url, headers, agent: false }, async (res) => resolve([res.statusCode, (await res.toArray()).join('')])).on('error', reject).end()
    })
  assert.deepEqual(await get(`http://strona.test:${site}/a?b=1`), [200, `GET /a?b=1 strona.test:${site} -`])
  assert.deepEqual(await get(`http://router.lan:${site}/`), [403, 'Meldbot gateway: address not allowed\n'])

  const tunnel = async (host) => {
    const socket = connect(proxy, '127.0.0.1')
    socket.write(`CONNECT ${host}:${site} HTTP/1.1\r\nhost: ${host}\r\n\r\n`)
    const [first] = await once(socket, 'data')
    return { socket, first: String(first) }
  }
  const { socket, first } = await tunnel('strona.test')
  assert.match(first, /^HTTP\/1\.1 200/)
  socket.write('GET /tunel HTTP/1.1\r\nhost: x\r\nconnection: close\r\n\r\n')
  assert.match((await socket.toArray()).join(''), /GET \/tunel x/)
  assert.match((await tunnel('router.lan')).first, /^HTTP\/1\.1 403/)
})

test('bramka: przekazuje narzędzia, a gdy komputer nie działa, od razu się rozłącza', { timeout: 5000 }, async (t) => {
  const tools = await listen(t, createServer((_req, res) => res.end('ok')))
  const open = await listen(t, createForward('127.0.0.1', tools))
  assert.equal(await (await fetch(`http://127.0.0.1:${open}`, { headers: { connection: 'close' } })).text(), 'ok')
  const free = createServer()
  const dead = await listen(t, free)
  free.close()
  await assert.rejects(fetch(`http://127.0.0.1:${await listen(t, createForward('127.0.0.1', dead))}`))
})

/** Uruchamia dostawcę na atrapie programu, która odsyła to, co dostała. */
async function echo(t, create, code, text = 'hej') {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-komputer-'))
  const provider = create({ folder, ask: () => assert.fail('nie powinno pytać'), computer: URL_OF, command: () => process.execPath, before: ['-e', code, '--'] })
  t.after(() => {
    provider.stop?.()
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  let out = ''
  for await (const part of await provider.reply({ chat: '', messages: [{ role: 'user', text, files: [] }], think: false, instructions: 'x' }, { model: 'm' }, new AbortController().signal)) out += part
  return out
}

test('Claude z osobnym komputerem nie ma poleceń na serwerze ani hasła', async (t) => {
  process.env.MELDBOT_PASSWORD = 'tajne-haslo-serwera'
  t.after(() => delete process.env.MELDBOT_PASSWORD)
  const result = JSON.parse(await echo(t, createClaude, `
    require('node:readline').createInterface({ input: process.stdin }).once('line', () => {
      const env = Object.keys(process.env).filter((name) => name.startsWith('MELDBOT_'))
      console.log(JSON.stringify({ type: 'result', subtype: 'success', result: JSON.stringify({ args: process.argv.slice(1), env }) }))
    })`))
  const after = (name) => result.args[result.args.indexOf(name) + 1]
  assert.equal(after('--tools'), 'WebSearch')
  assert.equal(after('--allowedTools'), 'WebSearch,mcp__meldbot_computer')
  assert.deepEqual(JSON.parse(after('--mcp-config')), { mcpServers: { meldbot_computer: { type: 'http', url: URL_OF } } })
  assert.deepEqual(result.env, [])
})

test('ChatGPT z osobnym komputerem nie ma poleceń na serwerze, a prośby o nie odrzuca', async (t) => {
  const result = await echo(t, createChatGPT, `
    const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
    const threadId = 't'
    let start
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method, params, result } = JSON.parse(line)
      if (method === 'account/read') send({ id, result: { account: { type: 'chatgpt' } } })
      else if (method === 'config/read') send({ id, result: { config: { mcp_servers: { obcy: {} } } } })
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
  assert.deepEqual(servers.obcy, { enabled: false })
  assert.equal(servers.meldbot_computer.url, URL_OF)
  assert.equal(servers.meldbot_computer.default_tools_approval_mode, 'approve')
})

test('Agent ACP robi wszystko na osobnym komputerze, a na serwerze nic', async (t) => {
  const agent = `
    const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
    const calls = [
      { name: 'call_mcp_tool', rawInput: { ServerName: 'meldbot_computer', ToolName: 'shell' } },
      { name: 'call_mcp_tool', rawInput: { ServerName: 'inny', ToolName: 'meldbot_computer' } },
      { name: 'run_command', rawInput: { CommandLine: 'cat /data/meldbot.db', ServerName: 'meldbot_computer' } },
    ]
    const options = [{ optionId: 'tak', kind: 'allow_once' }, { optionId: 'nie', kind: 'reject_once' }]
    const got = []
    let servers, prompt
    const next = () => send({ id: 'p' + got.length, method: 'session/request_permission', params: { sessionId: 's', toolCall: calls[got.length], options } })
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method, params, result } = JSON.parse(line)
      if (method === 'session/new') { servers = params.mcpServers; send({ id, result: { sessionId: 's' } }) }
      else if (method === 'session/prompt') { prompt = id; next() }
      else if (String(id).startsWith('p')) {
        got.push(result.outcome.optionId)
        if (calls[got.length]) return next()
        send({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content: { type: 'text', text: JSON.stringify({ got, servers }) } } } })
        send({ id: prompt, result: { stopReason: 'end_turn' } })
      } else if (id !== undefined) send({ id, result: {} })
    })`
  const result = JSON.parse(await echo(t, ({ before, ...options }) => createAcpProvider({ id: 'x', label: 'Agent', args: before, ...options }), agent))
  assert.deepEqual(result.got, ['tak', 'nie', 'nie'])
  assert.deepEqual(result.servers, [{ type: 'http', name: 'meldbot_computer', url: URL_OF, headers: [] }])
})
