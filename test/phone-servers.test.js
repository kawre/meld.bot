// Telefon z wieloma serwerami: adres i kod, lista oraz rozdzielona pamięć. Prawdziwe są rdzeń, API, lustro i logika telefonu.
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

const COMPUTER = 'http://192.168.1.5:5190'
const VPS = 'http://100.64.0.7:5173'
const image = { name: 'kot.jpg', kind: 'image', data: 'data:image/jpeg;base64,AAAA' }
const chatOf = (id, text, files) => ({ id, title: text, updatedAt: 1, messages: [{ id: `${id}-1`, role: 'user', text, ...(files && { files }) }, { id: `${id}-2`, role: 'assistant', text: 'Odpowiedź' }] })
const textsOf = (chats) => chats.flatMap(({ messages }) => messages.filter(({ role }) => role === 'user').map(({ text }) => text)).sort()

async function until(ready) {
  for (const end = Date.now() + 5000; !(await ready()); ) {
    if (Date.now() > end) throw new Error(`Nie doczekano się: ${ready}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

/** Serwer z własną bazą w pamięci. */
function serve(t, id, password, chats = []) {
  const rows = new Map(chats.map((chat, index) => [chat.id, { id: chat.id, rev: index + 1, removed: null, chat }]))
  const docs = new Map()
  const store = { id, readChats: () => [...rows.values()], writeChat: (row) => void rows.set(row.id, row), readDoc: (name) => docs.get(name), writeDoc: (name, data) => void docs.set(name, data), close() {} }
  const provider = { id: 'atrapa', name: 'Atrapa', fields: [], isReady: () => true, async *reply() {} }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: {} }) } })
  const hub = createHub({ chat, store, asks: createAsks() })
  t.after(() => hub.close())
  return { hub, handle: guard(createApi({ hub, chat }), { password }), texts: () => textsOf(hub.snapshot().chats) }
}

/** Sieć: adres → serwer. Pamięta, jaki kod dokąd poszedł. */
function network(hosts) {
  const sent = []
  const get = async (url, init = {}) => {
    const { origin, pathname } = new URL(url)
    const request = new Request(url, init)
    sent.push({ origin, pathname, code: request.headers.get('authorization') })
    if (!hosts[origin]) throw new TypeError('brak sieci')
    return hosts[origin](request)
  }
  return { sent, fetch: get, hosts }
}

/** Telefon: baza, pliki i sejf zostają między uruchomieniami. */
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
      if (data === undefined) throw new Error('Nie ma pliku')
      return data
    },
    remove: (folder) => [...files.keys()].filter((key) => key.startsWith(`${folder.join('/')}/`)).forEach((key) => files.delete(key)),
  }
  const cacheOf = (id) => createCache(id, { docs: base, files: disk })
  const servers = createServers({
    docs: base,
    secrets: { get: async (key) => secrets.get(key) ?? null, set: async (key, value) => void secrets.set(key, value), remove: async (key) => void secrets.delete(key) },
    entrance: createEntrance((url, headers) => net.fetch(url, { headers }), address),
    origin: address,
    erase: (id) => cacheOf(id).erase(),
  })
  const session = createSession({ servers, cacheOf, fetch: net.fetch })
  t.after(() => session.close())
  return { docs, files, secrets, servers, session, see: () => session.read().mirror.read() }
}

/** Pamięć sprzed listy serwerów, jaką telefon ma dzisiaj. */
const before = (chats, meta) => ({
  docs: new Map([...chats.map((chat) => [`chat.${chat.id}`, JSON.stringify(chat)]), ...(meta ? [['meta', JSON.stringify(meta)]] : [])]),
  secrets: new Map([['meldbot.code', 'kod-komputera']]),
})

test('adres: brak odpowiedzi, coś innego niż Meldbot i serwer z kodem', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'kod-vps').handle, 'https://inna.example.pl': async () => new Response('<h1>Strona</h1>') })
  const { check } = createEntrance((url, headers) => net.fetch(url, { headers }))
  await assert.rejects(check('100.64.0.9:5173'), /Serwer nie odpowiada/)
  await assert.rejects(check('inna.example.pl'), /to nie jest Meldbot/)
  await assert.rejects(check('http://192.168.1.9'), /HTTPS/)
  assert.deepEqual(await check('100.64.0.7:5173'), { url: VPS, name: '100.64.0.7:5173', open: false, code: '' })
  assert.equal((await check(makeLink(VPS, 'żółw 1'))).code, 'żółw 1')
  assert.ok(net.sent.every(({ code }) => code === null), 'samo sprawdzenie adresu nie wysyła kodu')
})

test('jakość połączenia: czas odpowiedzi bez wysyłania kodu, a milczący serwer to null', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'kod-vps').handle, 'https://inna.example.pl': async () => new Response('<h1>Strona</h1>') })
  const { measure } = createEntrance((url, headers) => net.fetch(url, { headers }))
  const delay = await measure(VPS)
  assert.ok(Number.isInteger(delay) && delay >= 0)
  assert.equal(await measure('https://inna.example.pl'), null)
  net.hosts[VPS] = null
  assert.equal(await measure(VPS), null)
  assert.ok(net.sent.every(({ code }) => code === null))
})

test('serwer trafia na listę dopiero, gdy kod pasuje', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'żółw 1').handle })
  const { servers, secrets, docs } = phone(t, net)
  await servers.load()
  await assert.rejects(servers.connect(VPS, 'zły'), /kod nie pasuje/)
  net.hosts[VPS] = null
  await assert.rejects(servers.connect(VPS, 'żółw 1'), /przerwane/)
  assert.deepEqual([servers.all().length, secrets.size, docs.size, servers.current().id], [1, 0, 0, HERE])

  net.hosts[VPS] = serve(t, 'vps', 'żółw 1').handle
  await servers.connect(VPS, 'żółw 1')
  await servers.connect(VPS, 'żółw 1')
  assert.deepEqual(servers.all().map(({ name }) => name), ['192.168.1.5:5190', '100.64.0.7:5173'])
  assert.equal(servers.current().url, VPS)
  assert.doesNotMatch([...docs.values()].join(), /żółw/, 'kod jest tylko w sejfie')
})

test('kod QR ma w sobie adres i kod, więc nic nie trzeba wpisywać', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'żółw 1').handle, [COMPUTER]: serve(t, 'komputer', 'abcd-1').handle })
  const { servers } = phone(t, net)
  await servers.load()
  const found = servers.scan(makeLink(VPS, 'żółw 1'))
  assert.deepEqual(found, { url: VPS, code: 'żółw 1' })
  assert.equal(net.sent.length, 0, 'odczytanie kodu QR nie czeka na sieć')
  const { url } = await servers.check(found.url)
  await servers.connect(url, found.code)
  assert.equal(servers.current().url, VPS)
  assert.ok(net.sent.every(({ origin, code }) => origin === VPS || code === null), 'kod idzie tylko do serwera z tego samego kodu QR')

  // Kod QR z `npm run phone` wskazuje serwer, z którego przyszła aplikacja.
  const own = servers.scan('exp://192.168.1.5:8081/--/?code=abcd-1')
  assert.deepEqual(own, { url: COMPUTER, code: 'abcd-1' })
  assert.equal((await servers.check(own.url)).url, COMPUTER, 'adres z domowej sieci przechodzi też wpisany w pole')

  for (const text of ['https://example.pl', 'dowolny tekst', 'exp://192.168.1.6:8081/--/?code=abcd', 'https://example.pl/#kod=']) {
    assert.throws(() => servers.scan(text), /nie jest kod QR Meldbota/)
  }
  assert.throws(() => servers.scan(makeLink('http://192.168.1.9', 'x')), /HTTPS/)
})

test('kod QR z komputera paruje jak dotąd, a zwykłe otwarcie nie zmienia wybranego serwera', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'kod-vps').handle })
  const saved = phone(t, net)
  await saved.servers.load('abcd-1')
  assert.equal(saved.secrets.get('meldbot.code'), 'abcd-1')
  await saved.servers.connect(VPS, 'kod-vps')
  const again = phone(t, net, saved)
  await again.servers.load('abcd-1')
  assert.equal(again.servers.current().url, VPS)
  const paired = phone(t, net, saved)
  await paired.servers.load('abcd-2')
  assert.equal(paired.servers.current().id, HERE)
  assert.equal(await paired.servers.codeOf(HERE), 'abcd-2')
  assert.equal(await paired.servers.codeOf(paired.servers.all()[1].id), 'kod-vps')
})

test('rozmowy z komputera nie trafiają na inny serwer ani z niego nie znikają', async (t) => {
  const vps = serve(t, 'vps', 'kod-vps', [chatOf('wspolne', 'Z VPS-a')])
  const computer = serve(t, 'komputer', 'kod-komputera')
  const net = network({ [VPS]: vps.handle })
  // Rozmowy tylko z telefonu, jeszcze nieoddane komputerowi. Jedna ma ten sam numer co rozmowa na VPS-ie.
  const device = phone(t, net, before([chatOf('wspolne', 'Z telefonu', [{ ...image }]), chatOf('b', 'Druga')]))
  await device.servers.load()
  await device.session.open()
  assert.deepEqual(textsOf(device.see().chats), ['Druga', 'Z telefonu'])
  await device.servers.connect(VPS, 'kod-vps')
  await device.session.open()
  await until(() => device.see().online)
  assert.deepEqual(textsOf(device.see().chats), ['Z VPS-a'])
  assert.deepEqual(vps.texts(), ['Z VPS-a'])
  await device.session.flush()

  // Komputer wraca do sieci i dopiero on dostaje te rozmowy, razem ze zdjęciem.
  net.hosts[COMPUTER] = computer.handle
  await device.servers.pick(HERE)
  await device.session.open()
  await until(() => device.see().online)
  assert.deepEqual(computer.texts(), ['Druga', 'Z telefonu'])
  assert.deepEqual(computer.hub.snapshot().chats.find(({ id }) => id === 'wspolne').messages[0].files, [image])
  assert.deepEqual(vps.texts(), ['Z VPS-a'])
  await device.session.close()

  for (const { origin, code } of net.sent) if (code) assert.equal(code, origin === VPS ? 'Bearer kod-vps' : 'Bearer kod-komputera')
})

test('zmiana serwera w połowie oddawania rozmów niczego nie kieruje do nowego', async (t) => {
  const vps = serve(t, 'vps', 'kod-vps')
  const computer = serve(t, 'komputer', 'kod-komputera')
  let release
  const gate = new Promise((resolve) => (release = resolve))
  const net = network({
    [VPS]: vps.handle,
    async [COMPUTER](request) {
      if (request.url.endsWith('/adopt')) await gate
      return computer.handle(request)
    },
  })
  const device = phone(t, net, before([chatOf('a', 'Pierwsza'), chatOf('b', 'Druga')]))
  await device.servers.load()
  await device.session.open()
  await until(() => net.sent.some(({ pathname }) => pathname === '/api/adopt'))
  const old = device.session.read().mirror
  old.send({ chat: 'n', think: false, message: { id: 'n1', role: 'user', text: 'W drodze' } })
  await device.servers.connect(VPS, 'kod-vps')
  await device.session.open()
  await until(() => device.see().online)
  release()
  await until(() => computer.texts().length === 3)
  // Ktoś mógł jeszcze trzymać stary ekran.
  old.send({ chat: 'n', think: false, message: { id: 'n2', role: 'user', text: 'Spóźniona' } })
  await until(() => computer.texts().includes('Spóźniona'))
  assert.deepEqual([vps.texts(), textsOf(device.see().chats)], [[], []])
  assert.ok(!net.sent.some(({ origin, pathname }) => origin === COMPUTER && pathname === '/api/events'), 'stare lustro nie zostawia otwartego połączenia')
  await device.session.close()
})

test('kopia, numer zmiany i niewysłane wiadomości są osobne i przeżywają ponowne uruchomienie', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'kod-vps', [chatOf('v', 'Z VPS-a')]).handle, [COMPUTER]: serve(t, 'komputer', 'kod-komputera', [chatOf('k', 'Z komputera')]).handle })
  const first = phone(t, net, before([]))
  await first.servers.load()
  await first.session.open()
  await until(() => first.see().online)
  await first.servers.connect(VPS, 'kod-vps')
  await first.session.open()
  await until(() => first.see().online)
  net.hosts[VPS] = null
  first.session.read().mirror.send({ chat: 'v', think: false, message: { id: 'x', role: 'user', text: 'Bez sieci', files: [{ ...image }] } })
  await until(() => first.see().chats[0].messages.some(({ error }) => error))
  await first.session.close()

  net.hosts[COMPUTER] = null
  const second = phone(t, net, first)
  await second.servers.load()
  await second.session.open()
  assert.deepEqual(textsOf(second.see().chats), ['Bez sieci', 'Z VPS-a'])
  assert.deepEqual(second.see().chats[0].messages.find(({ id }) => id === 'x').files, [image])
  await second.servers.pick(HERE)
  await second.session.open()
  assert.deepEqual(textsOf(second.see().chats), ['Z komputera'])
  assert.equal(JSON.parse(first.docs.get('meta')).store, 'komputer')
  await second.session.close()
})

test('usunięcie serwera kasuje tylko jego kod i kopię, a otwartego usunąć się nie da', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'kod-vps', [chatOf('wspolne', 'Z VPS-a', [{ ...image }])]).handle, [COMPUTER]: serve(t, 'komputer', 'kod-komputera', [chatOf('wspolne', 'Z komputera', [{ ...image }])]).handle })
  const device = phone(t, net, before([]))
  await device.servers.load()
  await device.session.open()
  await until(() => device.see().online)
  await device.servers.connect(VPS, 'kod-vps')
  await device.session.open()
  await until(() => device.see().online)
  const { id } = device.servers.current()
  await assert.rejects(device.servers.remove(id), /otwarty serwer/)
  await device.servers.pick(HERE)
  await device.session.open()
  assert.equal(device.files.size, 2)
  await device.servers.remove(id)
  assert.deepEqual([...device.docs.keys()].sort(), ['chat.wspolne', 'meta', 'serwery'])
  assert.deepEqual([...device.files.keys()], ['zalaczniki/wspolne/wspolne-1-0'])
  assert.deepEqual([...device.secrets.keys()], ['meldbot.code'])
  await until(() => device.see().online)
  assert.deepEqual(device.see().chats[0].messages[0].files, [image])
  await device.session.close()
})

test('serwer, z którego przyszła aplikacja, jest taki sam jak inne', async (t) => {
  const net = network({ [VPS]: serve(t, 'vps', 'kod-vps').handle, [COMPUTER]: serve(t, 'komputer', 'abcd-1', [chatOf('k', 'Z komputera')]).handle })
  const first = phone(t, net)
  await first.servers.load('abcd-1')
  await first.session.open()
  await until(() => first.see().online)
  await first.servers.rename(HERE, 'LAPTOP')
  await assert.rejects(first.servers.remove(HERE), /otwarty serwer/)
  await first.servers.connect(VPS, 'kod-vps')
  await first.session.open()

  // Po zmianie sieci ma nowy adres, ale tę samą nazwę.
  const moved = phone(t, net, first, 'http://10.0.0.8:5190')
  await moved.servers.load('abcd-1')
  assert.deepEqual(moved.servers.all()[0], { id: HERE, name: 'LAPTOP', url: 'http://10.0.0.8:5190' })

  await first.servers.remove(HERE)
  assert.deepEqual([...first.docs.keys()].filter((key) => /^(chat|meta)/.test(key)), [], 'kopia rozmów znika')
  const again = phone(t, net, first)
  await again.servers.load('abcd-1')
  assert.deepEqual(again.servers.all().map(({ url }) => url), [VPS], 'ten sam link go nie przywraca')

  // Wraca jak każdy inny: adresem i kodem. Innego adresu w domowej sieci bez HTTPS nie przyjmujemy.
  await assert.rejects(again.servers.check('http://192.168.1.6:5190'), /HTTPS/)
  const { url } = await again.servers.check('192.168.1.5:5190')
  await again.servers.connect(url, 'abcd-1')
  assert.deepEqual([again.servers.current().id, again.servers.all().length], [HERE, 2])
  const later = phone(t, net, again)
  await later.servers.load('abcd-1')
  assert.deepEqual([later.servers.current().id, later.servers.all().length], [HERE, 2])

  // Albo po zeskanowaniu nowego kodu.
  await later.servers.pick(later.servers.all().find((server) => server.url === VPS).id)
  await later.servers.remove(HERE)
  await later.servers.load('abcd-2')
  assert.deepEqual([later.servers.current().id, await later.servers.codeOf(HERE)], [HERE, 'abcd-2'])
})

test('nowy kod do otwartego serwera działa bez ponownego uruchamiania', async (t) => {
  const net = network({ [COMPUTER]: serve(t, 'komputer', 'nowy-kod', [chatOf('k', 'Z komputera')]).handle })
  const device = phone(t, net)
  await device.servers.load()
  await device.session.open()
  await until(() => device.see().status?.locked)
  await assert.rejects(device.servers.connect(COMPUTER, 'zły'), /kod nie pasuje/)
  await device.servers.connect(COMPUTER, 'nowy-kod')
  await device.session.open()
  await until(() => device.see().online)
  assert.deepEqual(textsOf(device.see().chats), ['Z komputera'])
  assert.equal(device.secrets.get('meldbot.code'), 'nowy-kod')
  await device.session.close()
})

// Telefon nie ma URL z przeglądarki, tylko zamiennik od Expo.
const polyfill = path.join(import.meta.dirname, '../mobile/node_modules/whatwg-url-minimum/dist/whatwg-url-minimum.mjs')
test('adresy i kody czytają się tak samo na telefonie', { skip: !existsSync(polyfill) && 'brak mobile/node_modules' }, async (t) => {
  const texts = ['100.64.0.7:5173', 'dom.siec.ts.net', ' HTTPS://Czat.Example.PL/x ', 'http://100.128.0.1', 'http://192.168.1.9', 'a b', '', 'https://ja:haslo@x.pl', '[::1]:5173', '100.64.0.1:99999', 'http://100.64.0.1\\@example.pl', 'http://ts.net.example.pl', makeLink(VPS, 'zażółć +&#%=/ gęślą')]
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

test('układ zmieniony tuż przed przejściem na inny serwer zapisuje się na swoim', async (t) => {
  const computer = serve(t, 'komputer', 'kod-komputera')
  const net = network({ [VPS]: serve(t, 'vps', 'kod-vps').handle, [COMPUTER]: computer.handle })
  const device = phone(t, net, before([]))
  await device.servers.load()
  await device.session.open()
  await until(() => device.see().online)
  const old = device.session.read().mirror
  const saved = Promise.all(['a', 'b', 'c'].map((name) => old.arrange((layout) => [...(layout ?? []), name])))
  await device.servers.connect(VPS, 'kod-vps')
  await device.session.open()
  await saved
  assert.deepEqual(computer.hub.snapshot().layout.data, ['a', 'b', 'c'])
  assert.equal(net.sent.filter(({ pathname }) => pathname === '/api/layout').length, 3)
})
