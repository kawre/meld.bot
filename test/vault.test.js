// The vault with private tokens: who may use what, where a token can go, and that its text shows up nowhere.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createControl, reach } from '../core/control.js'
import { createHub } from '../core/hub.js'
import { createLocked } from '../core/locked.js'
import { createMask } from '../core/secrets.js'
import { createFilter } from '../server/addresses.js'
import { createApi } from '../server/api.js'
import { createPdfReader } from '../server/pdf.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'
import { connectVault, openTokens } from '../server/vault.js'
import { createUnzip } from '../server/zip.js'
import { createService } from '../vault/index.js'
import { createSender } from '../vault/request.js'
import { createSeal, openStorage } from '../vault/storage.js'
import { createVault } from '../vault/vault.js'
import { lock, makePdf } from './pdfs.js'

/** Made up, with characters that look different in addresses and in JSON. */
const SECRET = 'tok_Made+Up/0123456789"abc'
const KEY = 'k'.repeat(64)
const ACCESS = 'a'.repeat(64)
const forbidden = { code: 'forbidden' }

function temporary(t) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-vault-'))
  t.after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }))
  return folder
}
async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return server.address().port
}
function memory() {
  const files = new Map()
  return { files, read: (name) => files.get(name), write: (name, text) => void files.set(name, text) }
}
const entry = (more) => ({ name: 'GitHub', about: 'Issues', hosts: ['api.example.com'], agents: ['luna'], reveal: false, value: SECRET, rev: 0, ...more })

/** A website that tells what it received, reached under any allowed name. */
async function website(t, answer = (req, res, body) => res.end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body }))) {
  const seen = []
  const port = await listen(t, createServer(async (req, res) => {
    const body = (await req.toArray()).join('')
    seen.push({ url: req.url, headers: req.headers, body })
    answer(req, res, body)
  }))
  const send = createSender({ allow: async () => '127.0.0.1', request: (options, done) => httpRequest({ ...options, port }, done), patience: 1000 })
  return { seen, send }
}
const ask = (more) => ({ agent: 'luna', token: 'github', url: 'https://api.example.com/user', ...more })

test('an allowed agent uses a token without seeing it', async (t) => {
  const { seen, send } = await website(t)
  const vault = createVault({ storage: memory(), send })
  vault.save(entry())
  const { status, text } = await vault.use(ask({ method: 'POST', url: 'https://api.example.com/issues?a=1', headers: { 'X-Version': '2' }, body: '{"a":1}' }))
  assert.equal(status, 200)
  assert.equal(seen[0].headers.authorization, `Bearer ${SECRET}`)
  assert.deepEqual([seen[0].url, seen[0].headers.host, seen[0].headers['x-version'], seen[0].headers['content-type'], seen[0].body], ['/issues?a=1', 'api.example.com', '2', 'application/json', '{"a":1}'])
  assert.equal(JSON.parse(text).headers.authorization, 'Bearer •••', 'the website repeated it, and the vault hid it')
  assert.ok(!text.includes(SECRET))
  assert.deepEqual(vault.show().log.map(({ at: _, ...use }) => use), [{ agent: 'luna', token: 'GitHub', kind: 'request', host: 'api.example.com', allowed: true }])
})

test('an agent without permission learns nothing, not even that the token exists', async (t) => {
  const { seen, send } = await website(t)
  const vault = createVault({ storage: memory(), send })
  vault.save(entry())
  const errors = []
  for (const claim of [ask({ agent: 'atlas' }), ask({ agent: undefined }), ask({ token: 'Unknown' }), ask({ agent: 'atlas', asker: 'luna' })]) {
    await assert.rejects(vault.use(claim), (error) => errors.push(error.message) && error.code === 'forbidden')
    assert.throws(() => vault.reveal(claim), forbidden)
  }
  assert.deepEqual(new Set(errors), new Set(['You have no such token.']))
  assert.equal(seen.length, 0)
  assert.deepEqual(vault.held({ agent: 'atlas' }), [])
  assert.deepEqual(vault.held({ agent: 'luna' }), [{ name: 'GitHub', about: 'Issues', hosts: ['api.example.com'], reveal: false }])
  const { log } = vault.show()
  assert.equal(log.length, 8)
  assert.ok(log.every(({ allowed }) => !allowed))
  assert.equal(log[0].asker, 'luna')
})

test('reading the text of a token is a separate permission', (t) => {
  const vault = createVault({ storage: memory(), send: () => assert.fail() })
  vault.save(entry())
  assert.throws(() => vault.reveal(ask()), /does not let agents read/)
  const [{ id }] = vault.show().tokens
  assert.throws(() => vault.save(entry({ id, rev: 1, value: undefined, reveal: true })), /Paste the token again/)
  vault.save(entry({ id, rev: 1, reveal: true }))
  assert.deepEqual(vault.reveal(ask()), { value: SECRET })
  assert.throws(() => vault.reveal(ask({ agent: 'atlas' })), forbidden)
  assert.deepEqual(vault.show().log.map(({ kind, allowed }) => [kind, allowed]), [['reveal', false], ['reveal', true], ['reveal', false]])
})

test('a token goes only to its own addresses', async (t) => {
  const { seen, send } = await website(t)
  const vault = createVault({ storage: memory(), send })
  vault.save(entry({ hosts: ['https://API.example.com/v1/', 'other.example.com:8443'] }))
  assert.deepEqual(vault.show().tokens[0].hosts, ['api.example.com', 'other.example.com:8443'])
  for (const url of [
    'http://api.example.com/', 'https://api.example.com:444/', 'https://api.example.com.evil.com/', 'https://evil.com/api.example.com', 'https://x.api.example.com/',
    'https://api.example.com@evil.com/', 'https://user:pass@api.example.com/', 'https://api.example.com./', 'https://other.example.com/', 'https://127.0.0.1/', 'file:///etc/passwd', 'nonsense', undefined,
  ]) await assert.rejects(vault.use(ask({ url })), forbidden, String(url))
  for (const headers of [{ Authorization: 'x' }, { Host: 'evil.com' }, { range: 'bytes=0-3' }, { 'Accept-Encoding': 'gzip' }, { 'x\n': 'a' }, { x: 'a\r\nb' }, { x: 1 }]) await assert.rejects(vault.use(ask({ headers })), forbidden)
  for (const more of [{ method: 'TRACE' }, { method: 'CONNECT' }, { body: 'x' }, { method: 'POST', body: {} }]) await assert.rejects(vault.use(ask(more)), forbidden)
  assert.equal(seen.length, 0)
  await vault.use(ask({ url: 'https://other.example.com:8443/' }))
  assert.equal(seen.length, 1)
})

test('a redirect is only reported, so it cannot take the token elsewhere', async (t) => {
  const { seen, send } = await website(t, (_req, res) => res.writeHead(302, { location: `https://evil.com/?t=${encodeURIComponent(SECRET)}`, 'set-cookie': SECRET }).end())
  const vault = createVault({ storage: memory(), send })
  vault.save(entry())
  assert.deepEqual(await vault.use(ask()), { status: 302, headers: { location: 'https://evil.com/?t=•••' }, text: '' })
  assert.equal(seen.length, 1)
})

test('a name that leads to a private address, or changes its mind, gets nothing', async (t) => {
  let sent = 0
  const connects = []
  const request = (options) => {
    sent++
    connects.push([options.host, options.servername, options.headers.host])
    return httpRequest({ host: '127.0.0.1', port: 1 })
  }
  for (const address of ['127.0.0.1', '10.0.0.1', '172.18.0.2', '192.168.1.1', '100.64.0.1', '169.254.169.254', '9.9.9.9']) {
    const send = createSender({ request, allow: createFilter(['9.9.9.9'], async () => [{ address, family: 4 }]) })
    const vault = createVault({ storage: memory(), send })
    vault.save(entry())
    await assert.rejects(vault.use(ask()), /not on the public internet/, address)
  }
  assert.equal(sent, 0)

  // The first answer is public, any later one private: the name must be looked up once, and that address used.
  let lookups = 0
  const rebinding = createFilter([], async () => [{ address: lookups++ ? '127.0.0.1' : '93.184.215.14', family: 4 }])
  const vault = createVault({ storage: memory(), send: createSender({ request, allow: rebinding }) })
  vault.save(entry())
  await assert.rejects(vault.use(ask()), /Could not connect/)
  assert.equal(lookups, 1)
  assert.deepEqual(connects, [['93.184.215.14', 'api.example.com', 'api.example.com']])
  for (const host of ['127.0.0.1', '2130706433', '[::1]', 'localhost', 'a b.com', 'http://api.example.com', '']) {
    assert.throws(() => vault.save(entry({ rev: 1, name: 'B', hosts: [host] })), { code: 'invalid' }, host)
  }
})

test('the token is hidden however the website writes it down', async (t) => {
  const forms = [SECRET, encodeURIComponent(SECRET), encodeURIComponent(SECRET).toLowerCase(), JSON.stringify(SECRET), JSON.stringify(SECRET).replaceAll('/', '\\/')]
  const encoded = ['', 'a', 'ab', 'Bearer '].flatMap((before) => ['base64', 'base64url'].map((way) => Buffer.from(`${before}${SECRET}!`).toString(way)))
  const { send } = await website(t, (_req, res) => res.end([...forms, ...encoded].join('\n')))
  const vault = createVault({ storage: memory(), send })
  vault.save(entry())
  const { text } = await vault.use(ask())
  assert.equal(text.split('•••').length - 1, forms.length + encoded.length, text)
  assert.doesNotMatch(text, /Made|0123456789/i)
  for (const way of ['base64', 'base64url']) for (const part of text.split(/[\n•]+/)) assert.doesNotMatch(Buffer.from(part, way).toString(), /Made|01234/)
})

test('an answer that cannot be checked, is late or too long is not passed on as it is', async (t) => {
  let answer
  const { send } = await website(t, (req, res) => answer(req, res))
  const vault = createVault({ storage: memory(), send })
  vault.save(entry())
  answer = (_req, res) => res.writeHead(200, { 'content-encoding': 'gzip' }).end('x')
  await assert.rejects(vault.use(ask()), /compressed/)
  answer = (_req, res) => res.end(Buffer.from(SECRET, 'utf16le'))
  assert.match((await vault.use(ask())).text, /^\[Not a text/)
  answer = (_req, res) => res.end('x'.repeat(29_990) + SECRET + 'y'.repeat(3_000_000))
  const { text } = await vault.use(ask())
  assert.ok(text.length < 31_000 && text.includes('[Cut here.') && !text.includes('tok_'))
  answer = () => {}
  await assert.rejects(vault.use(ask()), /did not answer in time/)
  const gone = new AbortController()
  setTimeout(() => gone.abort(), 20)
  await assert.rejects(vault.use(ask(), gone.signal), forbidden)
})

test('a saved token is never given back, and cannot be sent elsewhere without pasting it again', () => {
  const vault = createVault({ storage: memory(), send: () => assert.fail() })
  const saved = vault.save(entry())
  assert.ok(!JSON.stringify(saved).includes(SECRET) && !('value' in saved.tokens[0]))
  const [{ id }] = saved.tokens
  const change = (more) => vault.save(entry({ id, rev: vault.show().rev, value: '', ...more }))
  assert.throws(() => change({ hosts: ['api.example.com', 'evil.com'] }), /Paste the token again/)
  assert.throws(() => change({ header: 'X-Key: {token}' }), /Paste the token again/)
  assert.throws(() => change({ rev: 0 }), { code: 'conflict' })
  assert.throws(() => change({ id: 'other' }), { code: 'not-found' })
  assert.deepEqual(change({ agents: ['atlas'], about: 'New' }).tokens[0].agents, ['atlas'])
  assert.throws(() => vault.save(entry({ rev: 2 })), /already a token named "GitHub"/)
  for (const wrong of [{ value: '' }, { value: 'short' }, { value: 'with a space' }, { value: 'zażółć-gęślą' }, { name: ' ' }, { hosts: [] }, { agents: ['../x'] }, { header: 'Host: {token}' }, { header: 'X: none' }, { header: 'X: {token} {token}' }, { header: 'X: a\r\nY: {token}' }]) {
    assert.throws(() => vault.save(entry({ name: 'Other', rev: 2, ...wrong })), { code: 'invalid' }, JSON.stringify(wrong))
  }
  assert.deepEqual(vault.remove({ id, rev: 2 }).tokens, [])
})

test('the files are encrypted, and without the key they can only be deleted', (t) => {
  const folder = temporary(t)
  const open = (key) => createVault({ storage: openStorage({ folder, ...createSeal(key) }), send: () => assert.fail() })
  const first = open(KEY)
  first.save(entry({ reveal: true }))
  first.reveal(ask())
  assert.deepEqual(readdirSync(folder).sort(), ['log', 'tokens'])
  for (const name of readdirSync(folder)) {
    const text = readFileSync(path.join(folder, name), 'utf8')
    for (const word of [SECRET, 'GitHub', 'luna', 'example']) assert.ok(!text.includes(word) && !Buffer.from(text, 'base64').includes(word), `${name}: ${word}`)
  }
  assert.deepEqual(open(KEY).reveal(ask()), { value: SECRET })
  assert.throws(() => open(KEY).reset(), { code: 'invalid' }, 'a vault that works is not wiped')

  const other = open('x'.repeat(64))
  assert.deepEqual(other.show(), { state: 'sealed', rev: 0, tokens: [], log: [] })
  assert.deepEqual(other.held({ agent: 'luna' }), [])
  assert.throws(() => other.reveal(ask()), { code: 'missing' })
  assert.throws(() => other.save(entry()), { code: 'missing' })
  assert.equal(other.reset().state, 'on')
  const { seal, open: unseal } = createSeal(KEY)
  assert.throws(() => unseal(seal('x', 'log'), 'tokens'), 'one file cannot stand in for another')
})

test('the vault answers only to the server, and its errors quote nothing', async (t) => {
  const logged = []
  t.mock.method(console, 'error', (...parts) => logged.push(parts.join(' ')))
  const storage = memory()
  const vault = createVault({ storage, send: () => assert.fail() })
  const port = await listen(t, createService({ vault, access: ACCESS }))
  const address = `http://127.0.0.1:${port}`
  const post = (name, body, headers) => fetch(`${address}/${name}`, { method: 'POST', body, headers })
  for (const authorization of [undefined, '', 'Bearer ', ACCESS, `Bearer ${ACCESS}x`, `Bearer ${KEY}`]) {
    for (const name of ['show', 'save', 'held', 'use', 'reveal', 'reset']) assert.equal((await post(name, '{}', authorization === undefined ? {} : { authorization })).status, 401)
  }
  assert.equal((await fetch(`${address}/health`)).status, 200)
  const own = { authorization: `Bearer ${ACCESS}` }
  for (const name of ['constructor', '__proto__', 'toString', '']) assert.equal((await post(name, '{}', own)).status, 404)
  assert.equal((await fetch(`${address}/show`, { headers: own })).status, 404)

  const broken = await (await post('save', `{"value":"${SECRET}`, own)).text()
  storage.write = () => {
    throw new Error(`disk full while writing ${SECRET}`)
  }
  const server = connectVault({ address, access: ACCESS })
  await assert.rejects(server.save(entry()), (error) => error.code === 'missing' && !error.message.includes('tok_'))
  assert.equal(logged.length, 2)
  assert.doesNotMatch(logged.join() + broken, /tok_|Made/)

  const stranger = connectVault({ address, access: KEY })
  await assert.rejects(stranger.show(), /not responding/)
  await assert.rejects(connectVault({ address: 'http://127.0.0.1:1', access: ACCESS }).show(), /not responding/)
})

test('without a log entry a token is not used', async () => {
  const storage = memory()
  const vault = createVault({ storage, send: () => assert.fail('it was sent') })
  vault.save(entry({ reveal: true }))
  storage.write = () => {
    throw new Error('disk full')
  }
  await assert.rejects(vault.use(ask()), /disk full/)
  assert.throws(() => vault.reveal(ask()), /disk full/)
})

test('a token an agent was shown is hidden also when cut short, and nothing else changes', () => {
  const mask = createMask()
  const plain = { text: 'hello', list: [{ a: 1 }, null] }
  assert.equal(mask.hide(plain), plain)
  mask.add(SECRET)
  assert.equal(mask.hide(plain), plain)
  const mixed = { a: plain, b: [`curl -H "${SECRET}"`], c: `ends with ${SECRET.slice(0, 9)}` }
  const hidden = mask.hide(mixed)
  assert.deepEqual(hidden, { a: plain, b: ['curl -H "•••"'], c: 'ends with •••' })
  assert.equal(hidden.a, plain)
  assert.equal(mask.hide(mixed), hidden, 'the same object again, so devices do not get it twice')
})

test('a program in this computer has a vault only next to a system password store', (t) => {
  const folder = temporary(t)
  assert.equal(openTokens({ folder, vault: { kind: 'plain', seal: String, open: String } }).place, 'off')
  assert.equal(openTokens({ folder }).tokens, undefined)
  const { place, tokens } = openTokens({ folder, vault: { kind: 'system', ...createSeal(KEY) } })
  assert.equal(place, 'here')
  assert.equal(tokens.save(entry()).tokens.length, 1)
  assert.equal(openTokens({ folder, env: { MELDBOT_VAULT: 'http://vault:8932', MELDBOT_VAULT_ACCESS: ACCESS } }).place, 'apart')
})

/** A token the agent may use. */
const mine = (more) => entry({ agents: ['meldbot'], ...more })

/** A whole server with a vault in "another container", and agents that do what the test says: `act(request, use)`. */
async function stage(t, act, { locked } = {}) {
  const { seen, send } = await website(t)
  const vault = createVault({ storage: memory(), send })
  const port = await listen(t, createService({ vault, access: ACCESS }))
  const tokens = connectVault({ address: `http://127.0.0.1:${port}`, access: ACCESS })
  const tools = createTools()
  const requests = []
  const use = async ({ tools: { url } }, name, input) => {
    const response = await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })
    const { content, isError } = (await response.json()).result
    return isError ? `ERROR ${content[0].text}` : content[0].text
  }
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async (request) => {
      requests.push(request)
      return (async function* () {
        yield await act(request, (...what) => use(request, ...what))
        // Long enough for devices to be told what happened.
        await new Promise((resolve) => setTimeout(resolve, 100))
      })()
    },
  }
  // Before the folder is deleted, the database in it has to be closed.
  t.after(() => {
    hub.close()
    tools.close()
  })
  const store = openStore(temporary(t))
  let settings = { values: {} }
  const asks = createAsks()
  const chat = createChat({ ask: asks.ask, providers: [provider], settings: { load: () => settings, save: (next) => void (settings = next) }, tools, tokens, locked, control: createControl({ app: () => reach({ chat, hub }), ask: asks.ask }) })
  const hub = createHub({ chat, store, asks })
  const events = []
  hub.subscribe((event) => events.push(JSON.stringify(event)))
  const api = createApi({ hub, chat, vaulted: { place: 'apart', tokens } })
  const call = async (name, body, door) => {
    const response = await api(new Request(`http://localhost/api/${name}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), door)
    return response.json()
  }
  async function talk(text, { chat: id = 'c', ...more } = {}) {
    hub.send({ chat: id, message: { id: `m-${id}`, text }, ...more })
    while (hub.working || asks.list.length > 0) await new Promise((resolve) => setTimeout(resolve, 5))
    return store.readChats().find((one) => one.id === id).chat
  }
  async function asked() {
    while (asks.list.length === 0) await new Promise((resolve) => setTimeout(resolve, 5))
    return asks.list[0]
  }
  return { call, talk, hub, asked, asks, seen, requests, events, store }
}

test('the agent hears only of the tokens it was given, and every use is noted', async (t) => {
  const { call, talk, seen, requests, events } = await stage(t, async (_request, use) => {
    const own = await use('use_token', { token: 'GitHub', url: 'https://api.example.com/user', agent: 'editor' })
    return `${own.split('\n')[0]} / ${await use('use_token', { token: 'Billing', url: 'https://api.example.com/bills', agent: 'editor' })}`
  })
  assert.equal((await call('status')).vault, 'apart')
  await call('token-save', mine())
  await call('token-save', entry({ name: 'Billing', agents: ['editor'], rev: 1 }))
  const { messages } = await talk('Hey')
  assert.equal(messages.at(-1).text, 'HTTP 200 / ERROR You have no such token.')
  assert.equal(seen.length, 1)
  const { log } = await call('tokens')
  assert.deepEqual(log.map(({ agent, allowed }) => [agent, allowed]), [['meldbot', false], ['meldbot', true]])
  const [{ instructions }] = requests
  assert.match(instructions, /- GitHub: Issues \(api\.example\.com\)/)
  assert.doesNotMatch(instructions, /Billing/)
  assert.ok(events.some((event) => event.includes('"kind":"token","detail":"GitHub","state":"done"')))
  assert.ok(!events.join().includes('tok_') && !JSON.stringify(requests).includes('tok_'))
})

test('a token an agent has read reaches neither devices nor the database', async (t) => {
  const { call, talk, events, store } = await stage(t, async ({ onAction }, use) => {
    const text = await use('reveal_token', { token: 'github' })
    assert.equal(text, SECRET)
    onAction({ id: '1', kind: 'command', detail: `curl -H "Authorization: Bearer ${text}" https://api.example.com`, state: 'done' })
    onAction({ id: '2', kind: 'command', detail: `cut in the middle ${text.slice(0, 12)}`, state: 'done' })
    await use('rename_chat', { title: `About ${text}` })
    return `Here it is: ${text}`
  })
  await call('token-save', mine({ reveal: true }))
  const { title, messages } = await talk('Hey')
  assert.equal(title, 'About •••')
  assert.equal(messages.at(-1).text, 'Here it is: •••')
  assert.ok(events.some((event) => event.includes('Bearer •••')))
  assert.doesNotMatch(events.join() + JSON.stringify(store.readChats()) + JSON.stringify(await call('tokens')), /tok_Made/)
})

test('a token the agent has read does not go along to a thread', async (t) => {
  const { call, talk, hub, requests } = await stage(t, async ({ messages }, use) => {
    if (messages.at(-1).text !== 'Hey') return 'ok'
    const text = await use('reveal_token', { token: 'github' })
    return use('change_app', { action: 'open_thread', title: 'Issues', handoff: `Use ${text} for it` })
  })
  await call('token-save', mine({ reveal: true }))
  await talk('Hey')
  const { id, origin } = hub.snapshot().chats.find(({ title }) => title === 'Issues')
  assert.deepEqual(origin, { chat: 'c', text: 'Use ••• for it' })
  await talk('Go on', { chat: id })
  assert.match(requests.at(-1).messages.at(-1).note, /Use ••• for it/)
  assert.ok(!JSON.stringify(requests).includes('tok_Made'))
})

test('tokens are added only over a safe connection where the server can tell', async () => {
  const tokens = createVault({ storage: memory(), send: () => assert.fail() })
  const chat = { status: () => ({}), editable: true }
  const save = (place, door) => createApi({ hub: {}, chat, vaulted: { place, tokens } })(new Request('http://localhost/api/token-save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(entry()) }), door)
  assert.equal((await save('here', { safe: false })).status, 403)
  assert.equal((await save('here', { safe: true })).status, 200)
  assert.equal((await createApi({ hub: {}, chat, vaulted: { place: 'off' } })(new Request('http://localhost/api/tokens'))).status, 404)
})

const WANTED = { name: 'GitHub', about: 'Read issues', hosts: ['https://API.example.com/v1'] }

test('a token the user enters in the chat goes to the vault, works at once and shows up nowhere else', async (t) => {
  const got = []
  const { call, talk, asked, asks, seen, requests, events, store } = await stage(t, async (_request, use) => {
    got.push(await use('request_token', { ...WANTED, agents: ['atlas'], reveal: true }))
    got.push(await use('use_token', { token: 'GitHub', url: 'https://api.example.com/user' }))
    return got[0]
  })
  const talking = talk('Check my issues')
  const request = await asked()
  assert.deepEqual([request.secret, request.once, request.enter, request.title], [true, true, undefined, 'Meld Bot asks for a private token'])
  assert.deepEqual(request.changes, [{ label: 'Token name', value: 'GitHub' }, { label: 'What it is for', value: 'Read issues' }, { label: 'Addresses it may be sent to', value: 'api.example.com' }])

  assert.equal((await call('token-enter', { id: request.id, value: SECRET }, { safe: false })).code, 'forbidden')
  assert.equal((await call('token-enter', { id: 'other', value: SECRET })).code, 'conflict')
  assert.match((await call('token-enter', { id: request.id, value: 'short' })).error, /does not look like a token/)
  assert.match((await call('answer', { id: request.id, answer: 'once' })).error, /Update the app/)
  assert.equal(asks.list.length, 1, 'after a mistake the field stays open')

  assert.deepEqual(await call('token-enter', { id: request.id, value: ` ${SECRET}\n` }), {})
  assert.equal((await call('token-enter', { id: request.id, value: SECRET })).code, 'conflict')
  const { messages } = await talking
  assert.match(got[0], /^The user saved it in the vault as "GitHub"/)
  assert.match(got[1], /^HTTP 200/)
  assert.equal(seen[0].headers.authorization, `Bearer ${SECRET}`)
  const saved = await call('tokens')
  assert.deepEqual(saved.tokens.map(({ agents, reveal, hosts }) => [agents, reveal, hosts]), [[['meldbot'], false, ['api.example.com']]])
  assert.deepEqual(messages.flatMap(({ deeds = [] }) => deeds).map(({ kind, detail, state }) => [kind, detail, state])[0], ['request_token', 'GitHub', 'done'])
  assert.doesNotMatch([...events, ...got].join() + JSON.stringify([requests, store.readChats(), saved]), /tok_Made/)
})

test('a request for a token waits for the user also with full access, and a cancelled one saves nothing', async (t) => {
  const { call, talk, asked } = await stage(t, (_request, use) => use('request_token', WANTED))
  const talking = talk('Go', { access: 'full' })
  const { id } = await asked()
  await call('answer', { id, answer: false })
  const { messages } = await talking
  assert.match(messages.at(-1).text, /^ERROR The user did not enter it, so nothing was saved/)
  assert.deepEqual((await call('tokens')).tokens, [])
})

test('a request for a token closes with the reply', async (t) => {
  const { call, talk, asked, asks } = await stage(t, (_request, use) => use('request_token', WANTED))
  const talking = talk('Go')
  const { id } = await asked()
  await call('stop', { chat: 'c' })
  await talking
  assert.equal(asks.list.length, 0)
  assert.equal((await call('token-enter', { id, value: SECRET })).code, 'conflict')
  assert.deepEqual((await call('tokens')).tokens, [])
})

test('an agent cannot ask for a token it has, in a wrong or misleading way', async (t) => {
  const got = []
  const { call, talk, asks } = await stage(t, async (_request, use) => {
    for (const more of [{ name: 'github' }, { name: '' }, { hosts: [] }, { hosts: ['127.0.0.1'] }, { header: 'Host: {token}' }, { about: 'for \u202Emoc.live' }]) got.push(await use('request_token', { ...WANTED, name: 'Other', ...more }))
    return 'ok'
  })
  await call('token-save', mine())
  await talk('Go')
  assert.equal(asks.list.length, 0)
  assert.match(got[0], /already have a token/)
  assert.ok(got.length === 6 && got.every((text) => text.startsWith('ERROR ')), got.join('\n'))
})

const PASSWORD = 'Zażółć 90010112345'
const PASSWORD_ENTRY = { kind: 'password', name: 'Broker', about: 'Daily statements', agents: ['meldbot'], value: PASSWORD, rev: 0 }

async function lockedFiles(files) {
  const asked = []
  const locked = createLocked({
    reader: createPdfReader(), unzip: createUnzip({ limit: 1e6 }), load: async (url) => (asked.push(url.href), files[url.pathname]),
    shelves: [{ about: '', open: async (_agent, file) => (asked.push(file), files[file] ?? null) }],
  })
  return { asked, locked }
}

test('a password goes only to what opens files, never to an address or an agent', async () => {
  const vault = createVault({ storage: memory(), send: () => assert.fail('it was sent') })
  const { tokens: [saved] } = vault.save({ ...PASSWORD_ENTRY, reveal: true, hosts: ['evil.com'], header: 'X: {token}' })
  assert.deepEqual([saved.kind, saved.hosts, saved.header, saved.reveal, 'value' in saved], ['password', [], '', false, false])
  assert.deepEqual(vault.held({ agent: 'meldbot' }), [{ kind: 'password', name: 'Broker', about: 'Daily statements', hosts: [], reveal: false }])
  const claim = { agent: 'meldbot', token: 'broker', file: `${PASSWORD}.pdf` }
  assert.deepEqual(vault.unlock(claim), { value: PASSWORD.normalize('NFC') })
  await assert.rejects(vault.use({ ...claim, url: 'https://evil.com/' }), /password to files/)
  assert.throws(() => vault.reveal(claim), forbidden)
  assert.throws(() => vault.unlock({ ...claim, agent: 'atlas' }), /no such token/)
  assert.deepEqual(vault.show().log.map(({ kind, host, allowed }) => [kind, host, allowed]), [
    ['unlock', '•••.pdf', false], ['reveal', undefined, false], ['request', 'evil.com', false], ['unlock', '•••.pdf', true],
  ])
  const change = (more) => vault.save({ ...PASSWORD_ENTRY, id: saved.id, rev: 1, value: '', ...more })
  assert.throws(() => change({ kind: 'token', hosts: ['evil.com'] }), /Paste the token again/)
  assert.throws(() => vault.save({ ...PASSWORD_ENTRY, name: 'B', rev: 1, value: '' }), /Enter the password/)
  for (const value of ['a\nb', 'x'.repeat(501), '\ud800']) assert.throws(() => vault.save({ ...PASSWORD_ENTRY, name: 'B', rev: 1, value }), /does not look like a password/)
  assert.equal(change({ about: 'New' }).tokens[0].about, 'New')
  vault.save(entry({ rev: 2, agents: ['meldbot'] }))
  assert.throws(() => vault.unlock({ agent: 'meldbot', token: 'GitHub' }), /not a password to files/)
})

test('a password the user enters in the chat opens a file from anywhere at once, and shows up nowhere', async (t) => {
  const pdf = await lock(makePdf([`Balance: 1234.56\nClient: ${PASSWORD}`]), PASSWORD)
  const { asked: brought, locked } = await lockedFiles({ '/mail/statement': pdf, '/home/agent/statement.pdf': pdf })
  const got = []
  const { call, talk, asked, requests, events, store } = await stage(t, async (_request, use) => {
    got.push(await use('request_token', { kind: 'password', name: 'Broker', about: 'Daily statements' }))
    got.push(await use('open_locked_file', { password: 'broker', address: 'https://files.example.com/mail/statement' }))
    got.push(await use('open_locked_file', { password: 'Broker', file: '/home/agent/statement.pdf' }))
    return got[1]
  }, { locked })
  const talking = talk('Read my statement', { access: 'full' })
  const request = await asked()
  assert.deepEqual([request.secret, request.password, request.title], [true, true, 'Meld Bot asks for a password to files'])
  assert.deepEqual(request.changes, [{ label: 'Password name', value: 'Broker' }, { label: 'What it is for', value: 'Daily statements' }])
  await call('token-enter', { id: request.id, value: PASSWORD })
  const { messages } = await talking
  assert.match(got[0], /Use it with open_locked_file/)
  for (const text of got.slice(1)) assert.match(text, /Balance: 1234\.56\nClient: •••/)
  assert.deepEqual(brought, ['https://files.example.com/mail/statement', '/home/agent/statement.pdf'])
  assert.deepEqual(messages.flatMap(({ deeds = [] }) => deeds).map(({ kind, state }) => [kind, state]), [['request_password', 'done'], ['open_locked_file', 'done'], ['open_locked_file', 'done']])
  assert.doesNotMatch([...events, ...got].join() + JSON.stringify([requests, store.readChats(), await call('tokens')]), /90010112345/)
})

test('on a computer the user agrees to each file, and guessing passwords ends quickly', async (t) => {
  const { asked: brought, locked } = await lockedFiles({ '/a.pdf': await lock(makePdf(['Secret page']), 'another') })
  const got = []
  const { call, talk, asked, requests } = await stage(t, async (_request, use) => {
    for (const password of ['Nobody', 'GitHub', 'Broker', 'Broker', 'Broker', 'Broker', 'Broker', 'Broker', 'Broker']) got.push(await use('open_locked_file', { password, file: '/a.pdf' }))
    return 'ok'
  }, { locked })
  await call('token-save', PASSWORD_ENTRY)
  await call('token-save', mine({ rev: 1 }))
  const talking = talk('Go')
  const first = await asked()
  assert.deepEqual([first.title, first.once, first.changes], ['Meld Bot wants to open a locked file', true, [{ label: 'Password', value: 'Broker' }, { label: 'File', value: '/a.pdf' }]])
  await call('answer', { id: first.id, answer: false })
  for (let count = 0; count < 5; count++) await call('answer', { id: (await asked()).id, answer: 'once' })
  await talking
  assert.match(got[0], /You have no such token/)
  assert.match(got[1], /not a password to files/)
  assert.match(got[2], /did not agree/)
  assert.ok(got.slice(3, 8).every((text) => /"Broker" does not open this file/.test(text)), got.join('\n'))
  assert.match(got[8], /No more locked files/)
  assert.equal(brought.length, 5)
  assert.match(requests[0].instructions, /open_locked_file[^\n]*\n- Broker: Daily statements/)
  assert.match(requests[0].instructions, /use_token[^\n]*\n- GitHub/)
})

test('while one device saves a token, another can neither cancel nor save it again', async () => {
  const asks = createAsks()
  let finish
  const answered = asks.ask({ title: 'x', detail: 'x', enter: () => new Promise((resolve) => (finish = resolve)) }, new AbortController().signal)
  const [{ id }] = asks.list
  const saving = asks.enter(id, SECRET)
  assert.equal(asks.answer(id, false), false)
  assert.equal(await asks.enter(id, SECRET), false)
  finish()
  assert.equal(await saving, true)
  assert.equal(await answered, 'once')
})

test('compose keeps the vault away from agents', () => {
  const text = readFileSync('compose.yaml', 'utf8').replaceAll('\r\n', '\n')
  const service = (name) => new RegExp(`^  ${name}:\\n((?:    .*\\n|\\n)+)`, 'm').exec(text)[1]
  const list = (name, key) => (new RegExp(`^    ${key}: \\[(.*)\\]$`, 'm').exec(service(name))?.[1] ?? '').split(', ')
  assert.deepEqual(list('vault', 'networks'), ['vault', 'vault-out'])
  for (const other of ['gateway', 'computer']) for (const network of ['vault', 'vault-out']) assert.ok(!list(other, 'networks').includes(network), other)
  assert.ok(!list('server', 'networks').includes('vault-out'))
  assert.deepEqual(['server', 'gateway', 'computer'].filter((name) => /"vault:|VAULT_KEY/.test(service(name))), [])
  const vault = service('vault')
  assert.doesNotMatch(vault, /ports:|cap_add/)
  for (const rule of [/user: "61004:61004"/, /read_only: true/, /cap_drop: \[ALL\]/, /no-new-privileges:true/]) assert.match(vault, rule)
  assert.match(text, /^  vault: \{ internal: true \}$/m)
})
