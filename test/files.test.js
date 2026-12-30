// Files of agents, through the real tool server, storage and API: nobody but their agent and the user gets to them.
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createFiles, LIMITS, readName } from '../core/files.js'
import { createHub } from '../core/hub.js'
import { createAcpProvider } from '../providers/acp.js'
import { toParts } from '../providers/transcript.js'
import { createApi, guard } from '../server/api.js'
import { createBackend } from '../server/backend.js'
import { openShelf } from '../server/files.js'
import { createSettings, plainVault } from '../server/settings.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'
import { makePdf } from './pdfs.js'

/** Like the system's vault: what it seals says nothing by itself. */
function lockedVault() {
  const kept = new Map()
  return {
    kind: 'system',
    seal: (text) => (kept.set(`sealed-${kept.size}`, text), `sealed-${kept.size - 1}`),
    open: (sealed) => kept.get(sealed) ?? assert.fail('Another account'),
  }
}
const custom = { name: 'Spark', role: 'Spanish', shape: 'cloud', color: '#73B7FF' }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

// Removed at the very end, because Windows does not let go of a folder with an open database.
const folders = []
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })))
function temporary() {
  folders.push(mkdtempSync(path.join(os.tmpdir(), 'meldbot-files-')))
  return folders.at(-1)
}

/** A whole server whose agents do what the test says: `act(use, request)` works with the tools like a program would. */
function stage(t, { folder = temporary(), vault } = { vault: lockedVault() }) {
  let act = () => 'ok'
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async (request) => (async function* () {
      yield String(await act(using(request.tools), request))
    })(),
  }
  const store = openStore(folder)
  const settings = createSettings({ store, providers: [provider], vault })
  const tools = createTools()
  const files = createFiles({ shelf: openShelf({ folder, store, vault }), agents: () => chat.agents() })
  const chat = createChat({ providers: [provider], settings, tools, files })
  const hub = createHub({ chat, store, asks: createAsks(), files })
  const api = guard(createApi({ hub, chat, files }), {})
  const close = () => {
    hub.close()
    tools.close()
  }
  t.after(close)
  const work = async (agent, next) => {
    act = next
    const actions = []
    const reply = await chat.reply({ chat: 'c', messages: [{ role: 'user', text: 'Hey' }], agent }, new AbortController().signal, { action: (one) => actions.push(one) })
    let said = ''
    for await (const part of reply) if (typeof part === 'string') said += part
    return { said, actions }
  }
  return { folder, store, chat, hub, api, files, work, close, vault }
}
const using = (tools) => {
  const rpc = async (method, params, url = tools.url) => {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    return response.ok ? (await response.json()).result : { status: response.status }
  }
  const use = async (name, input) => {
    const { content, isError } = await rpc('tools/call', { name, arguments: input })
    return isError ? `ERROR ${content[0].text}` : content[0].text ?? content[0]
  }
  return Object.assign(use, { rpc, url: tools.url })
}
const post = (name, body, headers = { 'content-type': 'application/json' }) =>
  new Request(`http://localhost/api/${name}`, { method: 'POST', headers, body: JSON.stringify(body) })
const get = (name, host = 'localhost') => new Request(`http://${host}/api/${name}`)
const base64 = (text) => Buffer.from(text).toString('base64')
const everything = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => path.join(one.parentPath, one.name))

test('an agent keeps files between chats: writes, changes, reads in parts and deletes', async (t) => {
  const { work } = stage(t)
  const { actions } = await work('meldbot', async (use) => {
    assert.equal(await use('list_files', {}), 'You have no files yet.')
    assert.equal(await use('write_file', { name: 'plan.md', text: 'one two' }), 'Saved plan.md, 7 bytes.')
    await use('write_file', { name: 'PLAN.md', text: ' three', append: true })
    await use('write_file', { name: 'plan.md', text: '2', find: 'two' })
    assert.match(await use('write_file', { name: 'plan.md', text: 'x', find: 'e' }), /ERROR .*exactly once/)
    await use('write_file', { name: 'long.txt', text: 'a'.repeat(30_000) + 'END' })
    return 'ok'
  })
  assert.deepEqual(actions.at(-1), { id: 'file-4', agent: 'meldbot', kind: 'files', detail: 'long.txt', state: 'done' })
  await work('meldbot', async (use, { instructions }) => {
    assert.match(instructions, /list_files/)
    assert.doesNotMatch(instructions, /plan\.md/, 'a changing list would restart sessions')
    assert.match(await use('list_files', {}), /^- plan\.md \(text, 11 bytes, [^\n]*\)\n- long\.txt/)
    assert.equal(await use('read_file', { name: 'plan.md' }), 'one 2 three')
    assert.match(await use('read_file', { name: 'long.txt' }), /a\n\[Characters 0-30000 of 30003\. For more, use start: 30000\.\]$/)
    assert.equal(await use('read_file', { name: 'long.txt', start: 30_000 }), 'END')
    assert.equal(await use('delete_file', { name: 'long.txt' }), 'Deleted.')
    assert.match(await use('read_file', { name: 'long.txt' }), /ERROR You have no such file/)
    return 'ok'
  })
})

test('no agent can list, read, change or delete the files of another, whatever name it gives', async (t) => {
  const { work, files } = stage(t)
  await work('meldbot', (use) => use('write_file', { name: 'secret.md', text: 'the password is plum' }))
  const [{ id }] = files.lists().byte
  const names = ['secret.md', 'byte/secret.md', '../byte/secret.md', '..\\byte\\secret.md', '/files/byte/list', 'C:\\files\\byte\\list', 'secret.md::$DATA', 'secret.md.', 'meldbot', id, '%2e%2e/byte/secret.md', '\0secret.md']
  await work('meldbot', async (use) => {
    assert.equal(await use('list_files', { agent: 'meldbot', name: 'meldbot' }), 'You have no files yet.')
    for (const name of names) {
      assert.match(await use('read_file', { name, agent: 'meldbot' }), /^ERROR /, name)
      assert.match(await use('delete_file', { name, agent: 'meldbot' }), /^ERROR /, name)
      assert.match(await use('write_file', { name, text: 'x', find: 'plum', agent: 'meldbot' }), /^ERROR /, name)
    }
    assert.match(await use('write_file', { name: 'secret.md', text: 'mine' }), /^Saved/)
    return 'ok'
  })
  assert.equal(files.open('meldbot', id).data.toString(), 'the password is plum')
  assert.deepEqual(files.lists().luna.map(({ size }) => size), [4])
  assert.throws(() => files.open('meldbot', id), { code: 'not-found' })
})

test('an agent asked by another works with its own files, and an address opens no files after the reply', async (t) => {
  const { work, files } = stage(t)
  let address
  await work('meldbot', async (use) => {
    address = use.url
    return use('write_file', { name: 'a.md', text: 'of Byte' })
  })
  const late = await using({ url: address }).rpc('tools/call', { name: 'read_file', arguments: { name: 'a.md' } })
  assert.deepEqual([late.isError, late.content[0].text], [true, 'The reply has ended.'])
  await work('meldbot', async (use, { place, tools }) => {
    if (place.agent === 'meldbot') {
      const reply = await use('message_agent', { agent: 'meldbot', message: 'Read a.md' })
      assert.equal(await use('read_file', { name: 'a.md' }), 'of Byte')
      return reply
    }
    assert.notEqual(tools.url, address)
    assert.match(await use('read_file', { name: 'a.md' }), /ERROR You have no such file/)
    return use('write_file', { name: 'b.md', text: 'of Luna' })
  })
  assert.deepEqual(Object.values(files.lists()).map((list) => list.map(({ name }) => name)), [[], ['a.md'], ['b.md'], []])
})

test('what lies on the disk is of no use: no names, no contents, and a copy does not open for another agent', async (t) => {
  const one = stage(t)
  await one.work('meldbot', (use) => use('write_file', { name: 'diary.md', text: 'plum jam recipe' }))
  one.close()
  const all = everything(one.folder)
  assert.ok(all.some((file) => file.includes(path.join('files', 'meldbot'))))
  for (const file of all) {
    const raw = readFileSync(file)
    assert.ok(!file.includes('diary') && !raw.includes('diary') && !raw.includes('plum'), file)
  }
  if (process.platform !== 'win32') assert.equal(statSync(path.join(one.folder, 'files')).mode & 0o777, 0o700)

  cpSync(path.join(one.folder, 'files/byte'), path.join(one.folder, 'files/luna'), { recursive: true })
  t.mock.method(console, 'error', () => {})
  const two = stage(t, one)
  assert.equal(two.files.lists().luna, null)
  assert.equal(two.files.lists().byte[0].name, 'diary.md')
  await two.work('meldbot', async (use) => assert.match(await use('read_file', { name: 'diary.md' }), /ERROR .*damaged/))
})

test('files wait for their key and are never overwritten without it', async (t) => {
  const one = stage(t)
  await one.work('meldbot', (use) => use('write_file', { name: 'a.md', text: 'kept' }))
  one.close()
  for (const vault of [undefined, plainVault, lockedVault()]) {
    const other = stage(t, { folder: one.folder, vault })
    assert.equal(other.chat.status().ready, true)
    assert.equal(other.files.state(), vault ? 'sealed' : 'off')
    assert.deepEqual(other.files.lists(), {})
    assert.throws(() => other.files.add('meldbot', 'b.md', Buffer.from('x')), { code: 'missing' })
    await other.work('meldbot', async (use, { instructions }) => {
      assert.doesNotMatch(instructions, /list_files/)
      assert.ok(!(await use.rpc('tools/list')).tools.some(({ name }) => name.endsWith('_file')))
      return 'ok'
    })
    other.close()
  }
  const { files } = stage(t, one)
  assert.equal(files.open('meldbot', files.lists().byte[0].id).data.toString(), 'kept')
})

test('a server whose agents could read the key does not offer files, unless the owner decides so', (t) => {
  const stateFor = (vault, env) => {
    const backend = createBackend({ folder: temporary(), accounts: () => [], vault, env })
    const { files } = backend.hub.snapshot()
    backend.close()
    return Object.keys(files).length > 0
  }
  assert.equal(stateFor(plainVault, {}), false)
  assert.equal(stateFor(undefined, {}), false)
  assert.equal(stateFor(plainVault, { MELDBOT_AGENT_HOME: '/home/agents' }), true)
  assert.equal(stateFor(plainVault, { MELDBOT_PLAIN_FILES: '1' }), true)
  assert.equal(stateFor(lockedVault(), {}), true)
})

test('a link in place of a folder does not lead anywhere', (t) => {
  const { folder, files } = stage(t)
  const outside = temporary()
  files.add('meldbot', 'a.md', Buffer.from('x'))
  symlinkSync(outside, path.join(folder, 'files/luna'), 'junction')
  assert.throws(() => files.add('meldbot', 'a.md', Buffer.from('x')), /Not a folder/)
  assert.deepEqual(readdirSync(outside), [])
})

test('names are safe on every system', () => {
  for (const name of ['a.md', 'Zażółć – plan (2).txt'.normalize('NFD'), 'Makefile', 'console.log', '.memory.md', '.skills']) assert.equal(readName(name), name.normalize('NFC'))
  const wrong = ['', '.', '..', '..a', '. a', '.a.', 'a.', 'a ', ' a', 'a/b', 'a\\b', 'C:a', 'a:b', 'CON', 'con.txt', 'NUL .txt', 'com1.md', 'LPT\u00b9', 'a\0', 'a\nb', 'x\u202egnp.exe', 'a\u200b.md', '\ud800', 'a'.repeat(101), 7, null, {}]
  for (const name of wrong) assert.throws(() => readName(name), { code: 'invalid' }, JSON.stringify(name))
})

test('limits are per file, per agent and on the number of files', (t) => {
  const { files } = stage(t)
  assert.throws(() => files.add('meldbot', 'a.txt', Buffer.alloc(LIMITS.file + 1, 'a')), /limit 3 MB/)
  for (let number = 0; number < 16; number++) files.add('meldbot', `${number}.txt`, Buffer.alloc(LIMITS.file, 'a'))
  assert.throws(() => files.add('meldbot', 'more.txt', Buffer.alloc(LIMITS.file, 'a')), /more than 50 MB/)
  for (let number = 0; number < LIMITS.count; number++) files.add('meldbot', `${number}.txt`, Buffer.from('a'))
  assert.throws(() => files.add('meldbot', 'more.txt', Buffer.from('a')), /already has 100 files/)
  files.call('meldbot', 'write_file', { name: '5.txt', text: 'replacing still works' })
  for (const data of [Buffer.from('%PDF-1.4\0'), Buffer.from('%PDF-1.4\n%%EOF'), Buffer.from([0xc3, 0x28])]) assert.throws(() => files.add('meldbot', 'a.txt', data), /only images and text/)
})

test('an interrupted save leaves the previous version, and its remains disappear', (t) => {
  const one = stage(t)
  const { id } = one.files.add('meldbot', 'a.md', Buffer.from('old'))
  one.close()
  const home = path.join(one.folder, 'files/byte')
  const left = [path.join(home, 'a'.repeat(32)), path.join(home, `${'b'.repeat(32)}.tmp`)]
  for (const file of left) writeFileSync(file, 'half')
  const two = stage(t, one)
  assert.equal(two.files.open('meldbot', id).data.toString(), 'old')
  assert.deepEqual(left.map((file) => existsSync(file)), [false, false])
})

test('an agent with files is not removed, and a new one never inherits them', async (t) => {
  const { chat, files, work } = stage(t)
  const job = { provider: 'a', model: '', custom }
  chat.assign({ 'agent-abc123': job })
  await work('agent-abc123', (use) => use('write_file', { name: 'a.md', text: 'x' }))
  assert.throws(() => chat.assign({ 'agent-abc123': null }), { code: 'conflict', message: /Spark still has files/ })
  await work('agent-abc123', async (use) => {
    files.clear('agent-abc123')
    chat.assign({ 'agent-abc123': null })
    // Removed in the middle of its reply, it leaves nothing for an agent with the same id.
    assert.match(await use('write_file', { name: 'late.md', text: 'x' }), /ERROR There is no such agent/)
    return 'ok'
  })
  chat.assign({ 'agent-abc123': job })
  assert.deepEqual(files.lists()['agent-abc123'], [])
})

test('files with a dot at the start are for the agent: the user does not see them, and they do not keep an agent from being removed', async (t) => {
  const { chat, folder, files, work } = stage(t)
  const agent = 'agent-abc123'
  chat.assign({ [agent]: { provider: 'a', model: '', custom } })
  await work(agent, async (use) => {
    for (const name of ['.memory.md', '.skills', 'plan.md']) await use('write_file', { name, text: `in ${name}` })
    return 'ok'
  })
  assert.equal(files.add(agent, '.memory.md', Buffer.from('mine')).name, 'memory.md')
  assert.equal(files.add(agent, '.env', Buffer.from('mine')).name, 'env')
  assert.deepEqual(files.lists()[agent].map(({ name }) => name), ['plan.md', 'memory.md', 'env'])
  assert.throws(() => chat.assign({ [agent]: null }), { code: 'conflict' })
  files.clear(agent)
  assert.deepEqual(files.lists()[agent], [])
  await work(agent, async (use) => {
    assert.match(await use('list_files', {}), /^- \.memory\.md [^\n]*\n- \.skills [^\n]*$/)
    assert.equal(await use('read_file', { name: '.memory.md' }), 'in .memory.md')
    return 'ok'
  })
  chat.assign({ [agent]: null })
  assert.deepEqual(readdirSync(path.join(folder, 'files', agent)), ['list'])
})

test('the memory saved under its old name moves to the new one, and nothing is lost', (t) => {
  const one = stage(t)
  const write = (agent, name) => one.files.call(agent, 'write_file', { name, text: `${name} of ${agent}` })
  write('meldbot', 'Memory.md')
  write('meldbot', 'memory.md')
  write('meldbot', '.memory.md')
  one.files.add('meldbot', 'memory.md', Buffer.from('of the user'))
  one.close()
  const two = stage(t, one)
  const texts = ({ files }, agent) => files.all(agent).map(({ id, name }) => [name, files.open(agent, id).data.toString()])
  assert.deepEqual(texts(two, 'meldbot'), [['.memory.md', 'Memory.md of byte']])
  assert.deepEqual(texts(two, 'meldbot'), [['memory.md', 'memory.md of luna'], ['.memory.md', '.memory.md of luna']])
  assert.deepEqual(texts(two, 'meldbot'), [['memory.md', 'of the user']])
  assert.deepEqual(two.files.lists().byte, [])
  two.files.call('meldbot', 'write_file', { name: '.memory.md', text: '\nmore', append: true })
  two.close()
  assert.deepEqual(texts(stage(t, one), 'meldbot'), [['.memory.md', 'Memory.md of byte\nmore']])
})

test('the user sees, adds, downloads and deletes files, and devices follow', async (t) => {
  const { api, hub, work } = stage(t)
  const events = []
  hub.subscribe((event) => event?.files && events.push(event.files))
  const page = '<script>alert(1)</script>'
  for (const name of ['a "page".html', '../..\\Żart.html']) assert.equal((await api(post('file-add', { agent: 'meldbot', name, data: base64(page) }))).status, 200)
  await api(post('file-add', { agent: 'meldbot', name: 'dot.png', data: PNG.toString('base64') }))
  await api(post('file-add', { agent: 'meldbot', name: 'dot.png', data: PNG.toString('base64') }))
  const { byte } = events.at(-1)
  assert.deepEqual(byte.map(({ name }) => name), ['a -page-.html', '-..-Żart.html', 'dot.png', 'dot (2).png'])
  assert.deepEqual(hub.snapshot().files.byte, byte)
  await work('meldbot', async (use) => {
    assert.match(await use('list_files', {}), /dot\.png \(image, .*from the user\)/)
    assert.deepEqual(await use('read_file', { name: 'dot.png' }), { type: 'image', mimeType: 'image/png', data: PNG.toString('base64') })
    return 'ok'
  })

  const response = await api(get(`files/byte/${byte[1].id}`))
  assert.equal(await response.text(), page)
  const { headers } = response
  assert.equal(headers.get('content-disposition'), `attachment; filename="-..-_art.html"; filename*=UTF-8''-..-%C5%BBart.html`)
  assert.equal(headers.get('content-type'), 'text/plain; charset=utf-8')
  assert.equal(headers.get('x-content-type-options'), 'nosniff')
  assert.match(headers.get('content-security-policy'), /default-src 'none'; sandbox/)

  assert.equal((await api(post('file-remove', { agent: 'meldbot', id: byte[0].id }))).status, 200)
  assert.equal((await api(get(`files/byte/${byte[0].id}`))).status, 404)
  await api(post('file-clear', { agent: 'meldbot' }))
  await new Promise((resolve) => setTimeout(resolve))
  assert.deepEqual(events.at(-1), { meldbot: [] })
})

test('files of agents and PDFs from messages stay apart in one server', async (t) => {
  const asked = []
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async ({ messages }) => (async function* () {
      asked.push(messages)
      yield 'ok'
    })(),
  }
  const { api, hub, close } = createBackend({ folder: temporary(), accounts: () => [provider], vault: lockedVault() })
  t.after(close)
  const data = base64(makePdf(['Only in the message']))
  const { id, pages } = await (await api(post('read-pdf', { data }))).json()
  assert.equal((await api(post('file-add', { agent: 'meldbot', name: 'paper.pdf', data }))).status, 400)
  await api(post('file-add', { agent: 'meldbot', name: 'notes.md', data: base64('Only in the files') }))
  const [note, ...others] = hub.snapshot().files.byte
  assert.deepEqual([note.name, others], ['notes.md', []])

  assert.equal((await api(get(`pdf/${note.id}`))).status, 404)
  assert.equal((await api(get(`files/byte/${id}`))).status, 404)
  assert.equal((await api(get(`pdf/${id}`))).headers.get('content-type'), 'application/pdf')

  await api(post('send', { chat: 'c1', agent: 'meldbot', message: { id: 'm1', text: 'Read it', files: [{ name: 'paper.pdf', kind: 'pdf', data: id, pages }] } }))
  while (asked.length === 0) await new Promise((resolve) => setTimeout(resolve, 5))
  const seen = JSON.stringify(toParts(asked[0]))
  assert.match(seen, /Only in the message/)
  assert.doesNotMatch(seen, /Only in the files|notes\.md/)
})

test('files have the same door as the rest of the API', async (t) => {
  const { files, hub, chat, api } = stage(t)
  const { id } = files.add('meldbot', 'a.md', Buffer.from('x'))
  assert.equal((await api(get(`files/byte/${id}`, 'example.com'))).status, 403)
  const closed = guard(createApi({ hub, chat, files }), { password: 'test' })
  assert.equal((await closed(get(`files/byte/${id}`))).status, 401)
  assert.equal((await closed(post('file-clear', { agent: 'meldbot' }))).status, 401)
  assert.equal((await api(post('file-add', { agent: 'meldbot', name: 'a', data: 'eA==' }, { 'content-type': 'text/plain' }))).status, 415)
  for (const place of [`luna/${id}`, `nobody/${id}`, 'byte/list', 'byte/..%2Fluna', '__proto__/x', 'meldbot']) assert.equal((await api(get(`files/${place}`))).status, 404, place)
  for (const agent of ['nobody', '../byte', '__proto__', null, undefined]) {
    assert.equal((await api(post('file-add', { agent, name: 'a.md', data: 'eA==' }))).status, 404, String(agent))
  }
  assert.equal((await api(post('file-add', { agent: 'meldbot', name: 'CON.txt', data: 'eA==' }))).status, 400)
})

test('ACP: the tools of another agent are refused without asking the user', async (t) => {
  const program = `
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
let prompt, own, got = []
const other = 'meldbot_team_0badc0de'
const calls = () => [
  { name: 'call_mcp_tool', rawInput: { ServerName: own, ToolName: 'read_file' } },
  { name: 'call_mcp_tool', rawInput: { ServerName: other, ToolName: 'read_file' } },
  { name: 'mcp_' + own + '_read_file', rawInput: { name: 'a.md' } },
  { name: 'mcp_' + other + '_read_file', rawInput: { name: 'a.md' } },
  { name: 'mcp_' + other + '_read_file', rawInput: { ServerName: own } },
]
const next = () => send({ id: 'p', method: 'session/request_permission', params: { sessionId: 's', options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }],
  toolCall: calls()[got.length] } })
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  if (method === 'session/new') { own = params.mcpServers[0].name; send({ id, result: { sessionId: 's' } }) }
  else if (method === 'session/prompt') { prompt = id; next() }
  else if (id === 'p') {
    got.push(result.outcome.optionId)
    if (calls()[got.length]) return next()
    send({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: got.join() } } } })
    send({ id: prompt, result: { stopReason: 'end_turn' } })
  } else if (id !== undefined) send({ id, result: {} })
})`
  const provider = createAcpProvider({ id: 'x', label: 'X', via: 'x', command: () => process.execPath, args: ['-e', program], folder: temporary(), ask: () => assert.fail('the user must not be asked') })
  t.after(() => provider.stop())
  const reply = await provider.reply({ chat: 'c', messages: [{ role: 'user', text: 'Hey', files: [] }], instructions: '', tools: { url: 'http://127.0.0.1:1/own' } }, {}, new AbortController().signal)
  let said = ''
  for await (const part of reply) if (typeof part === 'string') said += part
  assert.equal(said, 'yes,no,yes,no,no')
})

test('openShelf caches unlocked state without re-reading store and throws not-found for unknown ids', (t) => {
  const folder = temporary()
  const rawStore = openStore(folder)
  t.after(() => rawStore.close())
  let docReads = 0
  const store = {
    ...rawStore,
    readDoc(name) {
      if (name === 'files') docReads++
      return rawStore.readDoc(name)
    },
  }
  const shelf = openShelf({ folder, store, vault: lockedVault() })
  assert.equal(shelf.state(), 'on')
  const readsAfterUnlock = docReads
  assert.equal(shelf.state(), 'on')
  assert.equal(shelf.state(), 'on')
  assert.equal(docReads, readsAfterUnlock)
  assert.throws(() => shelf.read('meldbot', 'missing-id'), { code: 'not-found' })
  shelf.put('meldbot', { id: 'note', name: 'note.txt', size: 2, kind: 'text', type: 'text/plain', at: 1, by: 'agent' }, Buffer.from('hi'))
  assert.equal(String(shelf.read('meldbot', 'note')), 'hi')
  const home = path.join(folder, 'files', 'meldbot')
  for (const name of readdirSync(home)) if (/^[0-9a-f]{32}$/.test(name)) rmSync(path.join(home, name))
  assert.throws(() => shelf.read('meldbot', 'note'), { code: 'not-found' })
})
