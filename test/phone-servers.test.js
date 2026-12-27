// A phone with many servers: the address and code, the list and separated storage. The core, API, mirror and phone logic are real.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createEntrance } from '../core/entrance.js'
import { createHub } from '../core/hub.js'
import { makeLink, readLink } from '../core/link.js'
import { createCache, HERE } from '../mobile/src/cache.ts'
import { createServers } from '../mobile/src/servers.ts'
import { createSession } from '../mobile/src/session.ts'
import { createApi, guard } from '../server/api.js'
import { createDevices } from '../server/devices.js'

const COMPUTER = 'http://192.168.1.5:5190'
const VPS = 'http://100.64.0.7:5173'
const image = { name: 'kot.jpg', kind: 'image', data: 'data:image/jpeg;base64,AAAA' }
const chatOf = (id, text, files) => ({ id, title: text, updatedAt: 1, messages: [{ id: `${id}-1`, role: 'user', text, ...(files && { files }) }, { id: `${id}-2`, role: 'assistant', text: 'Reply' }] })
const textsOf = (chats) => chats.flatMap(({ messages }) => messages.filter(({ role }) => role === 'user').map(({ text }) => text)).sort()

async function until(ready) {
  for (const end = Date.now() + 5000; !(await ready()); ) {
    if (Date.now() > end) throw new Error(`Timed out waiting for: ${ready}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

/** A server with its own in-memory database. */
function serve(t, id, password, chats = []) {
  const rows = new Map(chats.map((chat, index) => [chat.id, { id: chat.id, rev: index + 1, removed: null, chat }]))
  const docs = new Map()
  const store = { id, readChats: () => [...rows.values()], writeChat: (row) => void rows.set(row.id, row), readDoc: (name) => docs.get(name), writeDoc: (name, data) => void docs.set(name, data), close() {} }
  const provider = { id: 'fake', name: 'Fake', fields: [], isReady: () => true, async *reply() {} }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) } })
  const hub = createHub({ chat, store, asks: createAsks() })
  t.after(() => hub.close())
  return { hub, handle: guard(createApi({ hub, chat }), { password }), texts: () => textsOf(hub.snapshot().chats) }
}

/** The network: address → server. Remembers which code went where. */
function network(hosts) {
  const sent = []
  const get = async (url, init = {}) => {
    const { origin, pathname } = new URL(url)
    const request = new Request(url, init)
    sent.push({ origin, pathname, code: request.headers.get('authorization') })
    if (!hosts[origin]) throw new TypeError('no network')
    return hosts[origin](request)
  }
  return { sent, fetch: get, hosts }
}

/** The phone: the database, files and vault persist between runs. */
function phone(t, net, { docs = new Map(), files = new Map(), secrets = new Map() } = {}, address = COMPUTER) {
  const base = {
    getAllKeys: async () => [...docs.keys()],
    getItem: async (key) => docs.get(key) ?? null,
    setItem: async (key, value) => void docs.set(key, value),
    multiGet: async (keys) => keys.map((key) => [key, docs.get(key) ?? null]),
    multiSet: async (entries) => entries.forEach(([key, value]) => docs.set(key, value)),
    multiRemove: async (keys) => keys.forEach((key) => docs.delete(key)),
  }
  const disk = {
    save: (folder, name, data) => void files.set([...folder, name].join('/'), data),
    async read(folder, name) {
      const data = files.get([...folder, name].join('/'))
      if (data === undefined) throw new Error('No such file')
      return data
    },
    remove: (folder) => [...files.keys()].filter((key) => key.startsWith(`${folder.join('/')}/`)).forEach((key) => files.delete(key)),
  }
  const cacheOf = (id) => createCache(id, { docs: base, files: disk })
  const servers = createServers({
    docs: base,
    secrets: { get: async (key) => secrets.get(key) ?? null, set: async (key, value) => void secrets.set(key, value), remove: async (key) => void secrets.delete(key) },
    entrance: createEntrance((url, headers, body) => net.fetch(url, { method: body === undefined ? 'GET' : 'POST', headers, body }), address, 'Meldbot iOS'),
    origin: address,
    erase: (id) => cacheOf(id).erase(),
  })
  const session = createSession({ servers, cacheOf, clientName: 'Meldbot iOS', fetch: net.fetch })
  t.after(() => session.close())
  return { docs, files, secrets, servers, session, see: () => session.read().mirror.read() }
}

test('revoking a phone drops its connection, clears its device token, and lets it re-pair with a new code', { timeout: 10000 }, async t => {
  const docs = new Map()
  const rows = new Map([['one', { id: 'one', rev: 1, removed: null, chat: chatOf('one', 'Private') }]])
  const store = { id: 'vps', readChats: () => [...rows.values()], writeChat: (row) => void rows.set(row.id, row), readDoc: (name) => docs.get(name), writeDoc: (name, data) => void docs.set(name, data), close() {} }
  const provider = { id: 'fake', name: 'Fake', fields: [], isReady: () => true, async *reply() {} }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) } })
  const hub = createHub({ chat, store, asks: createAsks() })
  const devices = createDevices(store)
  t.after(() => hub.close())
  const handle = guard(createApi({ hub, chat, devices }), { password: 'master-password', devices })
  const net = network({ [VPS]: handle })
  const mobile = phone(t, net)

  const desktop = await (await handle(new Request(`${VPS}/api/device-connect`, {
    method: 'POST',
    headers: { authorization: 'Bearer master-password', 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Desktop' }),
  }))).json()
  const pair1 = await (await handle(new Request(`${VPS}/api/device-pair`, {
    method: 'POST',
    headers: { authorization: `Bearer ${desktop.token}`, 'content-type': 'application/json' },
    body: '{}',
  }))).json()

  await mobile.servers.connect(VPS, pair1.code)
  const stored = await mobile.servers.codeOf(mobile.servers.current().id)
  assert.ok(stored.startsWith('mdb_'))
  assert.notEqual(stored, 'master-password')
  await mobile.session.open()
  await until(() => mobile.see().online)
  assert.equal(mobile.see().chats.length, 1)

  const list = await (await handle(new Request(`${VPS}/api/devices`, { headers: { authorization: `Bearer ${desktop.token}` } }))).json()
  const phoneRow = list.find((row) => row.name === 'Meldbot iOS')
  assert.ok(phoneRow && phoneRow.online)

  const revoked = await handle(new Request(`${VPS}/api/device-revoke`, {
    method: 'POST',
    headers: { authorization: `Bearer ${desktop.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ id: phoneRow.id }),
  }))
  assert.equal(revoked.status, 200)
  await until(() => mobile.see().status?.locked)
  assert.equal(await mobile.servers.codeOf(mobile.servers.current().id), '')

  const pair2 = await (await handle(new Request(`${VPS}/api/device-pair`, {
    method: 'POST',
    headers: { authorization: `Bearer ${desktop.token}`, 'content-type': 'application/json' },
    body: '{}',
  }))).json()
  await mobile.servers.connect(VPS, pair2.code)
  await mobile.session.open()
  await until(() => mobile.see().online)
  assert.equal(mobile.see().chats.length, 1)
})

test('locking a phone hides cached chats across restarts until the server accepts the code', async t => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps', [chatOf('one', 'Private')]).handle })
  const first = phone(t, net)
  await first.servers.connect(VPS, 'code-vps')
  await first.session.open()
  await until(() => first.see().online)
  assert.equal(first.see().chats.length, 1)
  await first.servers.lock()
  await first.session.close()
  const restarted = phone(t, net, first)
  await restarted.servers.load()
  await restarted.session.open()
  assert.equal(restarted.servers.current().locked, true)
  assert.equal(restarted.session.read().connection.password, '')
  assert.deepEqual(restarted.see().chats, [])
  await assert.rejects(restarted.servers.connect(VPS, 'wrong'))
  assert.equal(restarted.servers.current().locked, true)
  await restarted.servers.connect(VPS, 'code-vps')
  await restarted.session.open()
  await until(() => restarted.see().online)
  assert.equal(restarted.see().chats.length, 1)
})

/** The storage from before the server list, as the phone has it today. */
const before = (chats, meta) => ({
  docs: new Map([...chats.map((chat) => [`chat.${chat.id}`, JSON.stringify(chat)]), ...(meta ? [['meta', JSON.stringify(meta)]] : [])]),
  secrets: new Map([['meldbot.code', 'code-computer']]),
})

test('address: no response, something other than Meldbot, and a server with a code', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps').handle, 'https://inna.example.pl': async () => new Response('<h1>Page</h1>') })
  const { check } = createEntrance((url, headers) => net.fetch(url, { headers }))
  await assert.rejects(check('100.64.0.9:5173'), /server is not responding/)
  await assert.rejects(check('inna.example.pl'), /it is not Meldbot/)
  await assert.rejects(check('http://192.168.1.9'), /HTTPS/)
  assert.deepEqual(await check('100.64.0.7:5173'), { url: VPS, name: '100.64.0.7:5173', open: false, code: '' })
  assert.equal((await check(makeLink(VPS, 'żółw 1'))).code, 'żółw 1')
  assert.ok(net.sent.every(({ code }) => code === null), 'checking the address alone does not send the code')
})

test('connection quality: response time without sending the code, and null for a silent server', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps').handle, 'https://inna.example.pl': async () => new Response('<h1>Page</h1>') })
  const { measure } = createEntrance((url, headers) => net.fetch(url, { headers }))
  const delay = await measure(VPS)
  assert.ok(Number.isInteger(delay) && delay >= 0)
  assert.equal(await measure('https://inna.example.pl'), null)
  net.hosts[VPS] = null
  assert.equal(await measure(VPS), null)
  assert.ok(net.sent.every(({ code }) => code === null))
})

test('a server gets on the list only once the code matches', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'żółw 1').handle })
  const { servers, secrets, docs } = phone(t, net)
  await servers.load()
  await assert.rejects(servers.connect(VPS, 'wrong'), /code does not match/)
  net.hosts[VPS] = null
  await assert.rejects(servers.connect(VPS, 'żółw 1'), /interrupted/)
  assert.deepEqual([servers.all().length, secrets.size, docs.size, servers.current().id], [1, 0, 0, HERE])

  net.hosts[VPS] = serve(t, 'vps', 'żółw 1').handle
  await servers.connect(VPS, 'żółw 1')
  await servers.connect(VPS, 'żółw 1')
  assert.deepEqual(servers.all().map(({ name }) => name), ['192.168.1.5:5190', '100.64.0.7:5173'])
  assert.equal(servers.current().url, VPS)
  assert.doesNotMatch([...docs.values()].join(), /żółw/, 'the code is only in the vault')
})

test('the QR code holds the address and code, so there is nothing to type', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'żółw 1').handle, [COMPUTER]: serve(t, 'computer', 'abcd-1').handle })
  const { servers } = phone(t, net)
  await servers.load()
  const found = servers.scan(makeLink(VPS, 'żółw 1'))
  assert.deepEqual(found, { url: VPS, code: 'żółw 1' })
  assert.equal(net.sent.length, 0, 'reading the QR code does not wait for the network')
  const { url } = await servers.check(found.url)
  await servers.connect(url, found.code)
  assert.equal(servers.current().url, VPS)
  assert.ok(net.sent.every(({ origin, code }) => origin === VPS || code === null), 'the code goes only to the server from the same QR code')

  // The QR code from `npm run phone` points at the server the app came from.
  const own = servers.scan('exp://192.168.1.5:8081/--/?code=abcd-1')
  assert.deepEqual(own, { url: COMPUTER, code: 'abcd-1' })
  assert.equal((await servers.check(own.url)).url, COMPUTER, 'an address on the home network also passes when typed into the field')

  for (const text of ['https://example.pl', 'any text', 'exp://192.168.1.6:8081/--/?code=abcd', 'https://example.pl/#kod=']) {
    assert.throws(() => servers.scan(text), /not a Meldbot QR code/)
  }
  assert.throws(() => servers.scan(makeLink('http://192.168.1.9', 'x')), /HTTPS/)
})

test('the QR code from the computer pairs as before, and a plain opening does not change the picked server', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps').handle })
  const saved = phone(t, net)
  await saved.servers.load('abcd-1')
  assert.equal(saved.secrets.get('meldbot.code'), 'abcd-1')
  await saved.servers.connect(VPS, 'code-vps')
  const again = phone(t, net, saved)
  await again.servers.load('abcd-1')
  assert.equal(again.servers.current().url, VPS)
  const paired = phone(t, net, saved)
  await paired.servers.load('abcd-2')
  assert.equal(paired.servers.current().id, HERE)
  assert.equal(await paired.servers.codeOf(HERE), 'abcd-2')
  assert.equal(await paired.servers.codeOf(paired.servers.all()[1].id), 'code-vps')
})

test('chats from the computer neither reach another server nor disappear from it', async (t) => {
  const vps = serve(t, 'vps', 'code-vps', [chatOf('shared', 'From the VPS')])
  const computer = serve(t, 'computer', 'code-computer')
  const net = network({ [VPS]: vps.handle })
  // Chats only on the phone, not yet handed to the computer. One has the same id as a chat on the VPS.
  const device = phone(t, net, before([chatOf('shared', 'From the phone', [{ ...image }]), chatOf('b', 'Second')]))
  await device.servers.load()
  await device.session.open()
  assert.deepEqual(textsOf(device.see().chats), ['From the phone', 'Second'])
  await device.servers.connect(VPS, 'code-vps')
  await device.session.open()
  await until(() => device.see().online)
  assert.deepEqual(textsOf(device.see().chats), ['From the VPS'])
  assert.deepEqual(vps.texts(), ['From the VPS'])
  await device.session.flush()

  // The computer is back online and only now gets those chats, photo included.
  net.hosts[COMPUTER] = computer.handle
  await device.servers.pick(HERE)
  await device.session.open()
  await until(() => device.see().online)
  assert.deepEqual(computer.texts(), ['From the phone', 'Second'])
  assert.deepEqual(computer.hub.snapshot().chats.find(({ id }) => id === 'shared').messages[0].files, [image])
  assert.deepEqual(vps.texts(), ['From the VPS'])
  await device.session.close()

  for (const { origin, code } of net.sent) if (code) assert.equal(code, origin === VPS ? 'Bearer code-vps' : 'Bearer code-computer')
})

test('switching servers halfway through handing over chats sends nothing to the new one', async (t) => {
  const vps = serve(t, 'vps', 'code-vps')
  const computer = serve(t, 'computer', 'code-computer')
  let release
  const gate = new Promise((resolve) => (release = resolve))
  const net = network({
    [VPS]: vps.handle,
    async [COMPUTER](request) {
      if (request.url.endsWith('/adopt')) await gate
      return computer.handle(request)
    },
  })
  const device = phone(t, net, before([chatOf('a', 'First'), chatOf('b', 'Second')]))
  await device.servers.load()
  await device.session.open()
  await until(() => net.sent.some(({ pathname }) => pathname === '/api/adopt'))
  const old = device.session.read().mirror
  old.send({ chat: 'n', think: false, message: { id: 'n1', role: 'user', text: 'On its way' } })
  await device.servers.connect(VPS, 'code-vps')
  await device.session.open()
  await until(() => device.see().online)
  release()
  await until(() => computer.texts().length === 3)
  // Someone may still have been holding the old screen.
  old.send({ chat: 'n', think: false, message: { id: 'n2', role: 'user', text: 'Late' } })
  await until(() => computer.texts().includes('Late'))
  assert.deepEqual([vps.texts(), textsOf(device.see().chats)], [[], []])
  assert.ok(!net.sent.some(({ origin, pathname }) => origin === COMPUTER && pathname === '/api/events'), 'the old mirror leaves no open connection')
  await device.session.close()
})

test('the copy, change number and unsent messages are separate and survive a restart', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps', [chatOf('v', 'From the VPS')]).handle, [COMPUTER]: serve(t, 'computer', 'code-computer', [chatOf('k', 'From the computer')]).handle })
  const first = phone(t, net, before([]))
  await first.servers.load()
  await first.session.open()
  await until(() => first.see().online)
  await first.servers.connect(VPS, 'code-vps')
  await first.session.open()
  await until(() => first.see().online)
  net.hosts[VPS] = null
  first.session.read().mirror.send({ chat: 'v', think: false, message: { id: 'x', role: 'user', text: 'Offline', files: [{ ...image }] } })
  await until(() => first.see().chats[0].messages.some(({ error }) => error))
  await first.session.close()

  net.hosts[COMPUTER] = null
  const second = phone(t, net, first)
  await second.servers.load()
  await second.session.open()
  assert.deepEqual(textsOf(second.see().chats), ['From the VPS', 'Offline'])
  assert.deepEqual(second.see().chats[0].messages.find(({ id }) => id === 'x').files, [image])
  await second.servers.pick(HERE)
  await second.session.open()
  assert.deepEqual(textsOf(second.see().chats), ['From the computer'])
  assert.equal(JSON.parse(first.docs.get('meta')).store, 'computer')
  await second.session.close()
})

test('removing a server deletes only its code and copy', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps', [chatOf('shared', 'From the VPS', [{ ...image }])]).handle, [COMPUTER]: serve(t, 'computer', 'code-computer', [chatOf('shared', 'From the computer', [{ ...image }])]).handle })
  const device = phone(t, net, before([]))
  await device.servers.load()
  await device.session.open()
  await until(() => device.see().online)
  await device.servers.connect(VPS, 'code-vps')
  await device.session.open()
  await until(() => device.see().online)
  const { id } = device.servers.current()
  await device.servers.pick(HERE)
  await device.session.open()
  assert.equal(device.files.size, 2)
  await device.servers.remove(id)
  assert.deepEqual([...device.docs.keys()].sort(), ['chat.shared', 'meta', 'serwery'])
  assert.deepEqual([...device.files.keys()], ['zalaczniki/shared/shared-1-0'])
  assert.deepEqual([...device.secrets.keys()], ['meldbot.code'])
  await until(() => device.see().online)
  assert.deepEqual(device.see().chats[0].messages[0].files, [image])
  await device.session.close()
})

test('removing the open server opens the next one, and removing the last leaves none', async (t) => {
  const vps = serve(t, 'vps', 'code-vps', [chatOf('v', 'From the VPS')])
  const net = network({ [VPS]: vps.handle, [COMPUTER]: serve(t, 'computer', 'code-computer', [chatOf('k', 'From the computer')]).handle })
  const device = phone(t, net, before([]))
  await device.servers.load()
  await device.servers.connect(VPS, 'code-vps')
  await device.session.open()
  await until(() => device.see().online)
  const { id } = device.servers.current()
  await device.session.remove(id)
  assert.equal(device.session.read().server.id, HERE)
  await until(() => device.see().online)
  assert.deepEqual(textsOf(device.see().chats), ['From the computer'])
  assert.deepEqual([...device.docs.keys()].filter((key) => key.includes(id)), [], 'the closed copy is not saved again')
  assert.deepEqual([...device.secrets.keys()], ['meldbot.code'])
  assert.deepEqual(vps.texts(), ['From the VPS'])

  await device.session.remove(HERE)
  assert.deepEqual([device.servers.all(), device.servers.current(), device.session.read()], [[], undefined, null])
  const again = phone(t, net, device)
  await again.servers.load()
  await again.session.open()
  assert.deepEqual([again.servers.all(), again.session.read()], [[], null])
  await again.servers.connect(VPS, 'code-vps')
  await again.session.open()
  await until(() => again.see().online)
  assert.deepEqual(textsOf(again.see().chats), ['From the VPS'])
  await again.session.close()
})

test("the user's name for a server wins over its own and survives a restart", async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps').handle })
  const first = phone(t, net)
  await first.servers.load()
  await first.servers.connect(VPS, 'code-vps')
  const { id } = first.servers.current()
  await first.servers.label(id, '  Home  ')
  await first.servers.rename(id, 'vps-7')
  await first.servers.connect(VPS, 'code-vps')
  const second = phone(t, net, first)
  await second.servers.load()
  assert.equal(second.servers.titleOf(id), 'Home')
  await second.servers.label(id, ' ')
  assert.equal(second.servers.titleOf(id), 'vps-7')
  assert.equal(second.servers.titleOf('gone'), '')
})

test('the server the app came from is like any other', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps').handle, [COMPUTER]: serve(t, 'computer', 'abcd-1', [chatOf('k', 'From the computer')]).handle })
  const first = phone(t, net)
  await first.servers.load('abcd-1')
  await first.session.open()
  await until(() => first.see().online)
  await first.servers.rename(HERE, 'LAPTOP')
  await first.servers.connect(VPS, 'code-vps')
  await first.session.open()

  // After a network change it has a new address but the same name.
  const moved = phone(t, net, first, 'http://10.0.0.8:5190')
  await moved.servers.load('abcd-1')
  assert.deepEqual(moved.servers.all()[0], { id: HERE, name: 'LAPTOP', url: 'http://10.0.0.8:5190' })

  await first.servers.remove(HERE)
  assert.deepEqual([...first.docs.keys()].filter((key) => /^(chat|meta)/.test(key)), [], 'the copy of chats disappears')
  const again = phone(t, net, first)
  await again.servers.load('abcd-1')
  assert.deepEqual(again.servers.all().map(({ url }) => url), [VPS], 'the same link does not bring it back')

  // It returns like any other: by address and code. No other address on a home network without HTTPS is accepted.
  await assert.rejects(again.servers.check('http://192.168.1.6:5190'), /HTTPS/)
  const { url } = await again.servers.check('192.168.1.5:5190')
  await again.servers.connect(url, 'abcd-1')
  assert.deepEqual([again.servers.current().id, again.servers.all().length], [HERE, 2])
  const later = phone(t, net, again)
  await later.servers.load('abcd-1')
  assert.deepEqual([later.servers.current().id, later.servers.all().length], [HERE, 2])

  // Or after scanning a new code.
  await later.servers.pick(later.servers.all().find((server) => server.url === VPS).id)
  await later.servers.remove(HERE)
  await later.servers.load('abcd-2')
  assert.deepEqual([later.servers.current().id, await later.servers.codeOf(HERE)], [HERE, 'abcd-2'])
})

test('a new code to the open server works without a restart', async (t) => {
  const net = network({ [COMPUTER]: serve(t, 'computer', 'new-code', [chatOf('k', 'From the computer')]).handle })
  const device = phone(t, net)
  await device.servers.load()
  await device.session.open()
  await until(() => device.see().status?.locked)
  await assert.rejects(device.servers.connect(COMPUTER, 'wrong'), /code does not match/)
  await device.servers.connect(COMPUTER, 'new-code')
  await device.session.open()
  await until(() => device.see().online)
  assert.deepEqual(textsOf(device.see().chats), ['From the computer'])
  assert.equal(device.secrets.get('meldbot.code'), 'new-code')
  await device.session.close()
})

// The phone does not have the browser's URL, only Expo's replacement.
const polyfill = path.join(import.meta.dirname, '../mobile/node_modules/whatwg-url-minimum/dist/whatwg-url-minimum.mjs')
test('addresses and codes are read the same way on the phone', { skip: !existsSync(polyfill) && 'no mobile/node_modules' }, async (t) => {
  const texts = ['100.64.0.7:5173', 'home.net.ts.net', ' HTTPS://Chat.Example.PL/x ', 'http://100.128.0.1', 'http://192.168.1.9', 'a b', '', 'https://me:pass@x.pl', '[::1]:5173', '100.64.0.1:99999', 'http://100.64.0.1\\@example.pl', 'http://ts.net.example.pl', makeLink(VPS, 'zażółć +&#%=/ gęślą')]
  const read = () => texts.map((text) => {
    try {
      return readLink(text)
    } catch ({ message }) {
      return message
    }
  })
  const expected = read()
  const phoneUrl = await import(pathToFileURL(polyfill).href)
  const { URL, URLSearchParams } = globalThis
  t.after(() => Object.assign(globalThis, { URL, URLSearchParams }))
  Object.assign(globalThis, { URL: phoneUrl.URL, URLSearchParams: phoneUrl.URLSearchParams })
  assert.deepEqual(read(), expected)
})

test('a layout changed right before switching to another server is saved on its own', async (t) => {
  const computer = serve(t, 'computer', 'code-computer')
  const net = network({ [VPS]: serve(t, 'vps', 'code-vps').handle, [COMPUTER]: computer.handle })
  const device = phone(t, net, before([]))
  await device.servers.load()
  await device.session.open()
  await until(() => device.see().online)
  const old = device.session.read().mirror
  const saved = Promise.all(['a', 'b', 'c'].map((name) => old.arrange((layout) => [...(layout ?? []), name])))
  await device.servers.connect(VPS, 'code-vps')
  await device.session.open()
  await saved
  assert.deepEqual(computer.hub.snapshot().layout.data, ['a', 'b', 'c'])
  assert.equal(net.sent.filter(({ pathname }) => pathname === '/api/layout').length, 3)
})

test('a queued cache write retries chats that failed to reach storage', async () => {
  const persisted = new Map()
  let attempts = 0
  const cache = createCache(HERE, { docs: {
    async multiSet(entries) {
      if (++attempts === 1) throw new Error('temporary failure')
      for (const [key, value] of entries) persisted.set(key, JSON.parse(value))
    },
    async setItem(key, value) { persisted.set(key, JSON.parse(value)) },
  } })
  const chats = [chatOf('one', 'Hello')]
  for (const seq of [1, 2]) {
    cache.save({ chats, seq, unsent: [] })
    void cache.flush()
  }
  await cache.flush()
  assert.deepEqual(persisted.get('chat.one'), chats[0])
  assert.equal(persisted.get('meta').seq, 2)
})

test('a closed phone session cannot clear the code saved by a later login', async t => {
  const { servers, session } = phone(t, network({}))
  await session.open()
  const { connection } = session.read()
  await session.close()
  await servers.saveCode(HERE, 'mdb_new')
  connection.onToken('')
  assert.equal(await servers.codeOf(HERE), 'mdb_new')
})
