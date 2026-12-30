// Pictures agents show: from the web, from their computer and from their programs, up to the user's devices.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer, request as httpRequest } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createAlbum, LIMITS, readAddress, toAttachment } from '../core/pictures.js'
import { createTimeline } from '../core/timeline.js'
import { sendFile } from '../docker/computer/file.js'
import { createCache } from '../mobile/src/cache.ts'
import { createAcpProvider } from '../providers/acp.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createGallery } from '../providers/gallery.js'
import { toParts } from '../providers/transcript.js'
import { createFilter } from '../server/addresses.js'
import { createBackend } from '../server/backend.js'
import { openMedia, parseMaxBytes } from '../server/media.js'
import { createComputerShelf, createPictures } from '../server/pictures.js'
import { openStore } from '../server/store.js'
import { createTools } from '../server/tools.js'
import { ApiError, getImage } from '../src/lib/api.ts'
import { createImageStore } from '../src/lib/storedImages.ts'
import { bufferToDataUrl, captionOf, cardRatio, fit, isRemovedImage, isStoredImage, isViewableImage, siteOf, stepIndex } from '../src/lib/pictures.ts'

const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(ready) {
  for (let left = 1000; !ready(); left--) {
    assert.ok(left > 0, `timed out waiting for: ${ready}`)
    await pause()
  }
}
/** `close` lets go of what is open in the folder. */
function temp(t, close = () => {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-pictures-'))
  t.after(async () => {
    close()
    await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  return folder
}

function png(width = 3, height = 2, length = 40) {
  const data = Buffer.alloc(length)
  data.write('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1')
  data.writeUInt32BE(width, 16)
  data.writeUInt32BE(height, 20)
  return data
}
const jpeg = (...parts) => Buffer.from([0xff, 0xd8, ...parts.flat(), 0xff, 0xff, 0xc0, 0, 11, 8, 0, 2, 0, 3, 1, 0, 0, 0])
/** Exif in both byte orders, with the given turn. */
const exif = (turn, little) => {
  const two = (value) => (little ? [value, 0] : [0, value])
  const four = (value) => (little ? [value, 0, 0, 0] : [0, 0, 0, value])
  const body = [...Buffer.from('Exif\0\0'), ...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...two(42), ...four(8), ...two(2),
    ...two(1), ...two(3), ...four(1), ...four(0), ...[...(little ? [0x12, 1] : [1, 0x12])], ...two(3), ...four(1), ...two(turn), 0, 0]
  return [0xff, 0xe1, 0, body.length + 2, ...body]
}
const webp = (kind, ...rest) => Buffer.concat([Buffer.from(`RIFF\0\0\0\0WEBP${kind}\0\0\0\0`, 'latin1'), Buffer.from(rest), Buffer.alloc(4)])

test('what a picture is and its size come from its bytes', () => {
  const look = (data) => {
    const { data: url, width, height } = toAttachment(data, 'x')
    return `${/^data:([^;]+);base64,/.exec(url)[1]} ${width}x${height}`
  }
  assert.equal(look(png()), 'image/png 3x2')
  assert.equal(look(Buffer.from('GIF89a\x03\0\x02\0', 'latin1')), 'image/gif 3x2')
  assert.equal(look(jpeg()), 'image/jpeg 3x2')
  assert.equal(look(jpeg(exif(1, true))), 'image/jpeg 3x2')
  assert.equal(look(jpeg(exif(6, true))), 'image/jpeg 2x3', 'a photo lying on its side')
  assert.equal(look(jpeg(exif(8, false))), 'image/jpeg 2x3')
  assert.equal(look(jpeg([0xff, 0xe1, 0, 8, ...Buffer.from('Exif\0\0')])), 'image/jpeg 3x2')
  assert.equal(look(webp('VP8X', 0, 0, 0, 0, 2, 0, 0, 1, 0, 0)), 'image/webp 3x2')
  assert.equal(look(webp('VP8 ', 0, 0, 0, 0x9d, 1, 0x2a, 3, 0, 2, 0)), 'image/webp 3x2')
  assert.equal(look(webp('VP8L', 0x2f, 2, 0x40, 0, 0)), 'image/webp 3x2')
  // A part of a larger buffer.
  assert.equal(look(Buffer.concat([Buffer.alloc(3), png(7, 5)]).subarray(3)), 'image/png 7x5')
})

test('pages, drawings with scripts, damaged and huge pictures are refused', () => {
  const not = { code: 'invalid', message: /not a PNG/ }
  for (const text of ['', '<svg xmlns="http://www.w3.org/2000/svg"/>', '<!doctype html>', '\x89PNG', 'GIF89a', '%PDF-1.7']) {
    assert.throws(() => toAttachment(Buffer.from(text, 'latin1'), 'x'), not, text)
  }
  assert.throws(() => toAttachment(png(0, 5), 'x'), not)
  assert.throws(() => toAttachment(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2, 7, 7]), 'x'), not)
  assert.throws(() => toAttachment(webp('ALPH', 0), 'x'), not)
  assert.throws(() => toAttachment(webp('VP8L', 1, 2, 3, 4, 5), 'x'), not)
  assert.throws(() => toAttachment(png(20_000, 2), 'x'), /too large/)
  assert.throws(() => toAttachment(png(16_000, 16_000), 'x'), /too large/)
  assert.throws(() => toAttachment(png(3, 2, LIMITS.file + 1), 'x'), /too large/)
})

test('only a full https address of a named site can be a picture', () => {
  assert.equal(readAddress('https://Example.com/a.png?b=1#c').href, 'https://example.com/a.png?b=1')
  for (const wrong of [undefined, 5, '', 'a.png', 'http://example.com/a.png', 'file:///etc/passwd', 'data:image/png;base64,AA', 'https://localhost/a', 'https://127.0.0.1/a',
    'https://2130706433/a', 'https://[::1]/a', 'https://example.com:8443/a', 'https://user@example.com/a', 'https://:pass@example.com/a', `https://example.com/${'a'.repeat(2000)}`]) {
    assert.throws(() => readAddress(wrong), { code: 'invalid' }, String(wrong))
  }
})

test('addresses: only the public internet, resolved once', async () => {
  const names = { public: ['93.184.216.34'], home: ['192.168.1.5'], mixed: ['10.0.0.1', '93.184.216.34'], loop: ['127.0.0.1'], cloud: ['169.254.169.254'], tail: ['100.64.0.7'], host: ['8.8.4.4'], none: [] }
  const allow = createFilter(['8.8.4.4', 'fe80::1'], async (name) => names[name].map((address) => ({ address })))
  assert.equal(await allow('public', 443), '93.184.216.34')
  assert.equal(await allow('mixed', 443), '93.184.216.34')
  for (const name of ['home', 'loop', 'cloud', 'tail', 'host', 'none']) await assert.rejects(allow(name, 443), /address not allowed/, name)
  await assert.rejects(allow('public', 22), /port not allowed/)
})

/** Sites on this computer: `answer(req, res)`. Requests reach them only through the address that `allow` gave. */
async function web(t, answer, { allow, ...options } = {}) {
  const asked = []
  const server = createServer(answer).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const pictures = createPictures({
    allow: allow ?? (async () => '93.184.216.34'),
    request: ({ host, servername, port, ...rest }, done) => {
      asked.push({ host, servername, port, path: rest.path, headers: rest.headers })
      return httpRequest({ ...rest, host: '127.0.0.1', port: server.address().port }, done)
    },
    ...options,
  })
  return { asked, pictures, load: (address, signal) => pictures.load(readAddress(address), signal) }
}

test('a picture is fetched from the checked address, without cookies or a referrer', async (t) => {
  const { asked, load } = await web(t, (_req, res) => res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'a=1' }).end(png()))
  assert.deepEqual(await load('https://example.com/a.png?size=1'), png())
  await load('https://example.com/b.png')
  assert.deepEqual(asked.map(({ host, servername, port, path }) => [host, servername, port, path]), [
    ['93.184.216.34', 'example.com', 443, '/a.png?size=1'], ['93.184.216.34', 'example.com', 443, '/b.png'],
  ])
  assert.deepEqual(Object.keys(asked[1].headers).sort(), ['accept', 'accept-encoding', 'host', 'user-agent'])
})

test('every redirect is checked anew, and there are few of them', async (t) => {
  const checked = []
  const allow = async (host) => {
    checked.push(host)
    if (host === 'inside.example.com') throw new Error('address not allowed')
    return '93.184.216.34'
  }
  const { load, asked } = await web(t, ({ url, headers }, res) => {
    const to = { '/a': 'https://cdn.example.com/b', '/b': '/c', '/loop': '/loop', '/http': 'http://example.com/c', '/ip': 'https://10.0.0.1/c', '/inside': 'https://inside.example.com/c' }[url]
    if (to) return res.writeHead(302, { location: to }).end()
    res.end(png(headers.host === 'cdn.example.com' ? 9 : 1))
  }, { allow })
  assert.deepEqual(await load('https://example.com/a'), png(9))
  assert.deepEqual(checked, ['example.com', 'cdn.example.com', 'cdn.example.com'])
  asked.length = 0
  await assert.rejects(load('https://example.com/loop'), /did not send the picture \(status 302\)/)
  assert.equal(asked.length, 4)
  await assert.rejects(load('https://example.com/http'), { code: 'invalid' })
  await assert.rejects(load('https://example.com/ip'), { code: 'invalid' })
  await assert.rejects(load('https://example.com/inside'), { code: 'network', message: 'Could not connect to inside.example.com.' })
})

test('a name that starts to point home between the check and the connection changes nothing', async (t) => {
  const answers = ['93.184.216.34', '127.0.0.1']
  const allow = createFilter([], async () => [{ address: answers.shift() }])
  const { load, asked } = await web(t, (_req, res) => res.end(png()), { allow })
  await load('https://example.com/a')
  assert.equal(asked[0].host, '93.184.216.34')
  await assert.rejects(load('https://example.com/a'), /Could not connect/)
  assert.equal(asked.length, 1)
})

test('errors, packed answers, too much data and too much time', async (t) => {
  const { load } = await web(t, ({ url }, res) => {
    if (url === '/none') return res.writeHead(404).end()
    if (url === '/packed') return res.writeHead(200, { 'content-encoding': 'gzip' }).end('x')
    if (url === '/says') return res.writeHead(200, { 'content-length': LIMITS.file + 1 }).write('x')
    if (url === '/cut') return res.writeHead(200, { 'content-length': 100 }).write('x', () => res.destroy())
    if (url === '/slow') return res.write('x')
    // Endless, and it does not say so.
    const more = () => { while (res.write(Buffer.alloc(65_536))); }
    res.on('drain', more)
    more()
  }, { patience: 400 })
  await assert.rejects(load('https://example.com/none'), /status 404/)
  await assert.rejects(load('https://example.com/packed'), /status 200/)
  await assert.rejects(load('https://example.com/says'), /too large/)
  await assert.rejects(load('https://example.com/endless'), /too large/)
  await assert.rejects(load('https://example.com/cut'), /Could not connect/)
  await assert.rejects(load('https://example.com/slow'), /example\.com did not send the picture in time\./)
  await assert.rejects(load('https://example.com/none', AbortSignal.abort()), /Could not connect/)
  // Looking up a name cannot be interrupted, but nobody waits for it.
  const { load: lost } = await web(t, () => {}, { allow: () => new Promise(() => {}), patience: 30 })
  await assert.rejects(lost('https://example.com/a'), /in time/)
})

test("pictures from the agents' computer", async (t) => {
  const folder = temp(t)
  const file = (name, data) => {
    writeFileSync(path.join(folder, name), data)
    return `/${name}`
  }
  const [chart, big] = [file('chart.png', png()), file('big.png', png(3, 2, LIMITS.file + 1))]
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://computer')
    assert.equal(pathname, '/file')
    if (searchParams.get('path') === '/endless') return res.write(Buffer.alloc(LIMITS.file + 1))
    void sendFile(path.join(folder, searchParams.get('path')), res)
  }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.closeAllConnections())
  const shelf = createComputerShelf(`http://127.0.0.1:${server.address().port}/mcp`)
  const open = (name) => shelf.open('meldbot', name, new AbortController().signal)
  assert.deepEqual(await open(chart), png())
  assert.equal(await open('chart.png'), null, 'a name without a path belongs to someone else')
  assert.equal(await open('/none.png'), null)
  assert.equal(await open('/'), null, 'a folder')
  await assert.rejects(open(big), /too large/)
  await assert.rejects(open('/endless'), /too large/)
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  await assert.rejects(open(chart), /not responding/)
})

/** An album with a web in memory: what an address holds, or an error. */
function album({ free = true, shelves = [], web = {} } = {}) {
  const parts = []
  const load = async ({ pathname }) => {
    await pause()
    const found = web[pathname] ?? png()
    if (found instanceof Error) throw found
    return found
  }
  const { show, ...rest } = createAlbum({ free, shelves, load }, (part) => parts.push(part))
  const { signal } = new AbortController()
  return { ...rest, parts, show: (name, more) => show('meldbot', { address: `https://example.com/${name}`, caption: name, ...more }, signal) }
}

test('with a computer of their own agents show pictures at once, and a failed one gives way to the next', async () => {
  const { show, parts, tool } = album({ web: { '/bad': new Error('no'), '/page': Buffer.from('<html>') } })
  assert.doesNotMatch(tool.description, /with a tap/)
  await assert.rejects(show('bad'), /no/)
  await assert.rejects(show('page'), /not a PNG/)
  assert.equal(await show('good', { caption: '  A \n good  one ' }), 'Shown.')
  assert.deepEqual(parts.map(({ picture: { name, state } }) => [name, state]), [
    ['bad', 'loading'], ['bad', 'failed'], ['page', 'loading'], ['page', 'failed'], ['A good one', 'loading'], ['A good one', undefined],
  ])
  assert.equal(parts[2].was, parts[1].picture)
  assert.equal(parts[4].was, parts[3].picture)
  assert.deepEqual([parts[5].picture.width, parts[5].picture.url], [3, undefined])
})

test('without a computer nothing is asked for until the user agrees', async () => {
  const { show, parts, tool } = album({ free: false })
  assert.match(tool.description, /with a tap/)
  assert.match(await show('a.png'), /from example\.com with a tap/)
  assert.deepEqual(parts, [{ picture: { name: 'a.png', kind: 'image', data: '', url: 'https://example.com/a.png', state: 'waiting' } }])
  await assert.rejects(show('x', { address: 'http://example.com/x' }), { code: 'invalid' })
  await assert.rejects(show('x', { caption: ' ' }), /caption is missing/)
  await assert.rejects(show('x', { caption: undefined }), /caption is missing/)
  assert.equal(parts.length, 1)
})

test('one reply has a limited number and size of pictures, and of attempts', async () => {
  const many = album()
  for (let left = LIMITS.count; left; left--) await many.show('a')
  await assert.rejects(many.show('a'), /At most 4/)
  many.add({ name: 'x', data: png() })
  assert.equal(many.parts.length, 2 * LIMITS.count)

  const heavy = album({ web: { '/a': png(3, 2, LIMITS.file) } })
  await heavy.show('a')
  await heavy.show('a')
  await assert.rejects(heavy.show('a'), /too large together/)

  const stubborn = album({ web: { '/a': new Error('no') } })
  for (let left = 12; left; left--) await assert.rejects(stubborn.show('a'), /no/)
  await assert.rejects(stubborn.show('b'), /No more pictures/)
})

test('an agent shows its own file when it has somewhere to keep it', async (t) => {
  const asked = []
  const shelf = (about, files) => ({ about, open: async (agent, file) => (asked.push([about, agent, file]), files[file]) })
  const { show, parts, tool } = album({ free: false, shelves: [shelf('one', { '/a.png': png() }), shelf('two', { 'b.png': png(8), 'c.txt': Buffer.from('text') })] })
  assert.match(tool.inputSchema.properties.file.description, /one, or two\./)
  assert.deepEqual(tool.inputSchema.required, ['caption'])
  assert.equal(await show('A', { file: '/a.png' }), 'Shown.')
  assert.equal(await show('B', { file: 'b.png' }), 'Shown.')
  assert.deepEqual(asked, [['one', 'meldbot', '/a.png'], ['one', 'meldbot', 'b.png'], ['two', 'meldbot', 'b.png']])
  await assert.rejects(show('C', { file: 'c.txt' }), /not a PNG/)
  await assert.rejects(show('D', { file: 'd.png' }), /no such picture/)
  assert.deepEqual(parts.map(({ picture: { width } }) => width), [3, 8])
  assert.equal(album().tool.inputSchema.properties.file, undefined)

  t.mock.method(console, 'error', () => {})
  const own = album()
  own.add({ name: 'made', data: png() })
  own.add({ name: 'broken', data: Buffer.from('?') })
  assert.deepEqual(own.parts.map(({ picture: { name } }) => name), ['made'])
})

test('pictures keep their place in the reply and never tear a sentence in two', () => {
  let ids = 0
  const timeline = createTimeline({ newId: () => `m${++ids}`, now: () => 1 })
  const [a, b, c] = ['a', 'b', 'c'].map((name) => ({ name, kind: 'image', data: '', state: 'loading' }))
  const see = () => timeline.tail.map(({ text, files, step }) => (files ? files.map(({ name, state }) => name + (state ? `:${state}` : '')).join('+') : text + (step ? '|' : '')))
  timeline.apply('Looking')
  timeline.apply({ step: true })
  timeline.apply({ picture: a })
  timeline.apply({ picture: b })
  timeline.apply('')
  assert.ok(timeline.answered, 'a picture can be the whole reply')
  timeline.apply('Here ')
  timeline.apply({ picture: { name: 'A', kind: 'image', data: 'x' }, was: a })
  timeline.apply({ picture: c, was: { name: 'gone' } })
  timeline.apply('it is')
  assert.deepEqual(see(), ['Looking|', 'A+b:loading+c:loading', 'Here it is'])
  timeline.apply({ step: true })
  timeline.add({ id: 'u', role: 'user', text: 'more' })
  timeline.apply({ picture: { name: 'D', kind: 'image', data: 'x' } })
  timeline.change((message) => (message.id === 'u' ? { ...message, text: 'More' } : message))
  assert.deepEqual(see(), ['Looking|', 'A+b:loading+c:loading', 'Here it is|', 'D', 'More'])
  const { messages } = timeline.finish()
  assert.deepEqual(messages[1].files.map(({ state }) => state), [undefined, 'failed', 'failed'])

  const other = createTimeline({ newId: () => 'x', now: () => 1 })
  other.apply('First word')
  other.apply({ picture: a })
  other.apply(' and the rest')
  assert.deepEqual(other.tail.map(({ text }) => text), ['', 'First word and the rest'])
})

const shown = { name: 'A cat', kind: 'shown', data: '' }
test('the model gets only the caption of what it has shown', () => {
  const image = { name: 'a.png', kind: 'image', data: 'data:image/png;base64,AAAA' }
  const parts = toParts([{ role: 'user', text: 'one', files: [image] }, { role: 'assistant', text: '', files: [shown] }, { role: 'user', text: 'two', files: [] }])
  assert.match(parts[0].text, /User: \[file: a\.png\] one\n\nYou: \[you showed a picture: A cat\]/)
  assert.deepEqual(parts.map(({ image, text }) => (image ? 'image' : text.slice(0, 3))), ['The', 'image', 'two'])
})

/** The whole server with one agent that calls the tool. `act(call, request)` is its reply. */
function serve(t, act, { free = false, load = async () => png(), tokens } = {}) {
  const tools = createTools()
  const requests = []
  let ids = 0
  const provider = {
    id: 'a', label: 'A', fields: [],
    async reply(request) {
      requests.push(request)
      const call = async (input, name = 'show_image') => {
        const response = await fetch(request.tools.url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })
        const { content, isError } = (await response.json()).result
        return (isError ? 'ERROR ' : '') + content[0].text
      }
      return act(call, request)
    },
  }
  const pictures = { free, shelves: [], load }
  const store = openStore(temp(t, () => {
    hub.close()
    tools.close()
  }))
  const hub = createHub({ chat: createChat({ providers: [provider], tools, pictures, tokens, settings: { load: () => ({ values: {} }) } }), store, asks: createAsks(), pictures, newId: () => `s${++ids}` })
  const events = []
  hub.subscribe((event) => events.push(event))
  const chat = (id = 'c') => hub.snapshot().chats.find((one) => one.id === id)
  const idle = () => until(() => Object.keys(hub.snapshot().turns).length === 0)
  async function say(text) {
    hub.send({ chat: 'c', agent: 'meldbot', message: { id: `q${++ids}`, text } })
    await idle()
  }
  return { hub, events, requests, chat, idle, say, turn: () => hub.snapshot().turns.c }
}
const address = 'https://example.com/a.png'
const words = ({ messages }) => messages.filter(({ deeds }) => !deeds)

test('a picture waits for a tap, loads once for everybody and stays with the chat and its copy', async (t) => {
  let loads = 0
  const { hub, chat, requests, say } = serve(t, async function* (call) {
    yield 'Looking'
    yield { step: true }
    yield await call({ address, caption: 'A cat' })
  }, { load: async () => (loads++, await pause(), png()) })
  await say('Show')
  const [, note, picture, reply] = words(chat())
  assert.deepEqual(chat().messages.flatMap(({ deeds }) => deeds ?? []).map(({ kind, detail, state }) => [kind, detail, state]), [['show_image', address, 'done']])
  assert.deepEqual([note.text, reply.text.slice(0, 17)], ['Looking', 'The user can load'])
  assert.deepEqual(picture.files, [{ name: 'A cat', kind: 'image', data: '', url: address, state: 'waiting' }])
  assert.equal(loads, 0)

  hub.branch({ chat: 'c', after: reply.id, copy: 'copy' })
  await hub.picture({ chat: 'c', message: picture.id, index: 0 })
  await hub.picture({ chat: 'c', message: picture.id, index: 0 })
  assert.equal(loads, 1)
  const [loaded] = words(chat())[2].files
  assert.deepEqual([loaded.width, loaded.height, loaded.url, loaded.state], [3, 2, undefined, undefined])
  assert.match(loaded.data, /^data:image\/png;base64,/)
  assert.equal(words(chat('copy'))[2].files[0].state, 'waiting')
  for (const wrong of [{ message: 'none', index: 0 }, { message: picture.id, index: 5 }, { message: note.id, index: 0 }]) {
    await assert.rejects(hub.picture({ chat: 'c', ...wrong }), { code: 'conflict' })
  }

  // The next question goes to the model with the caption alone, in a form every provider accepts.
  await say('And now?')
  assert.deepEqual(requests[1].messages[2], { role: 'assistant', text: '', files: [shown] })
})

test('a tap that fails changes nothing, and one during a reply survives its end', async (t) => {
  let fail = true
  let go
  const pictured = () => turn().tail.find(({ files }) => files)
  const { hub, chat, idle, say, turn } = serve(t, async function* (call, { messages }) {
    await call({ address, caption: 'A cat' })
    if (messages.length > 1) await new Promise((resolve) => (go = resolve))
    yield 'Done'
  }, { load: async () => { if (fail) throw new Error('no'); return png() } })
  await say('One')
  const [, first] = words(chat())
  await assert.rejects(hub.picture({ chat: 'c', message: first.id, index: 0 }), /no/)
  assert.equal(words(chat())[1].files[0].state, 'waiting')
  fail = false
  hub.send({ chat: 'c', message: { id: 'two', text: 'Two' } })
  await until(() => go && pictured())
  const second = pictured()
  await hub.picture({ chat: 'c', message: first.id, index: 0 })
  await hub.picture({ chat: 'c', message: second.id, index: 0 })
  assert.equal(pictured().files[0].width, 3)
  go()
  await idle()
  assert.deepEqual(chat().messages.flatMap(({ files }) => files ?? []).map(({ width }) => width), [3, 3])
})

test('a picture that loads at once is shown to everybody while it is on its way', async (t) => {
  let answer
  const { events, chat, say } = serve(t, async function* (call) {
    answer = await call({ address, caption: 'A cat' })
    // Changes of a reply go out at most every few dozen milliseconds.
    await pause(80)
    yield 'Here.'
  }, { free: true, load: async () => (await pause(80), png()) })
  await say('Show')
  assert.equal(answer, 'Shown.')
  const states = events.flatMap(({ turns }) => turns?.c?.tail ?? []).flatMap(({ files }) => files ?? []).map(({ state }) => state ?? 'here')
  assert.deepEqual([...new Set(states)], ['loading', 'here'])
  assert.deepEqual(words(chat()).map(({ text, files }) => files?.length ?? text), ['Show', 1, 'Here.'])
})

test('a chat from a device keeps its pictures, without fields nobody knows', async (t) => {
  const { hub, chat } = serve(t, () => {})
  const files = [
    { name: 'a', kind: 'image', data: 'data:image/png;base64,AA', width: 3, height: 2, evil: 1 },
    { name: 'b', kind: 'image', data: '', url: address, state: 'waiting' },
    { name: 'c', kind: 'image', data: '', url: address, state: 'loading' },
    { name: 'd', kind: 'image', data: '', url: 'http://home/', width: -1, height: 2 },
  ]
  hub.adopt({ chats: [{ id: 'old', title: 'Old', messages: [{ id: '1', role: 'user', text: 'x', delivery: 'received' }, { id: '2', role: 'assistant', text: '', files }] }] })
  const { evil: _, ...a } = files[0]
  assert.deepEqual(chat('old').messages[1].files, [a, files[1], { ...files[2], state: 'failed' }, { name: 'd', kind: 'image', data: '' }])
})

test('the phone keeps a picture that came after its message was saved', async () => {
  const docs = new Map()
  const saved = new Map()
  const cache = () => createCache('x', {
    docs: {
      getAllKeys: async () => [...docs.keys()], getItem: async (key) => docs.get(key) ?? null, setItem: async (key, value) => void docs.set(key, value),
      multiGet: async (keys) => keys.map((key) => [key, docs.get(key) ?? null]), multiSet: async (all) => all.forEach(([key, value]) => docs.set(key, value)), multiRemove: async () => {},
    },
    files: {
      save: (folder, name, data) => { const key = [...folder, name].join('/'); if (!saved.has(key)) saved.set(key, data) },
      read: async (folder, name) => saved.get([...folder, name].join('/')) ?? Promise.reject(new Error()), remove() {},
    },
  })
  const chatWith = (file) => ({ id: 'c', title: 'c', updatedAt: 1, messages: [{ id: '1', role: 'assistant', text: '', files: [file] }] })
  const waiting = { name: 'a', kind: 'image', data: '', url: address, state: 'waiting' }
  const here = { name: 'a', kind: 'image', data: 'data:image/png;base64,AA', width: 3, height: 2 }
  const phone = cache()
  for (const file of [waiting, here]) {
    phone.save({ chats: [chatWith(file)], seq: 1, origin: '', unsent: [], store: 's' })
    await phone.flush()
    assert.deepEqual((await cache().load()).chats[0].messages[0].files, [file])
  }
})

test('pictures a program leaves in its folder are shown once, when they are ready', async (t) => {
  const folder = path.join(temp(t), 'session')
  const gallery = createGallery(folder)
  assert.deepEqual(await gallery.take(), [], 'no folder yet')
  mkdirSync(path.join(folder, '.user_uploaded'), { recursive: true })
  const old = new Date(Date.now() - 5000)
  const put = (name, data = png()) => {
    writeFileSync(path.join(folder, name), data)
    utimesSync(path.join(folder, name), old, old)
  }
  put('red_apple_on-table_1798067551809.png')
  put('notes.md')
  put('.user_uploaded/mine.png')
  put('huge.png', png(3, 2, LIMITS.file + 1))
  try {
    symlinkSync(path.join(folder, 'notes.md'), path.join(folder, 'link.png'))
  } catch {
    // Windows without the permission to make links.
  }
  assert.deepEqual(await gallery.take(), [{ name: 'red apple on table', data: png() }])
  assert.deepEqual(await gallery.take(), [])
  writeFileSync(path.join(folder, 'fresh.png'), png(5))
  assert.deepEqual(await gallery.take(), [], 'it may still be being written')
  assert.deepEqual(await gallery.take(true), [{ name: 'fresh', data: png(5) }])
  // The same, run as a program of its own.
  const text = execFileSync(process.execPath, [path.join(import.meta.dirname, '../providers/gallery.js'), folder, 'fresh.png'], { encoding: 'utf8' })
  assert.deepEqual(JSON.parse(text).map(({ name }) => name).filter((name) => name !== 'link.png').sort(), ['huge.png', 'red_apple_on-table_1798067551809.png'])
  t.mock.method(console, 'error', () => {})
  assert.deepEqual(await createGallery(folder, async () => { throw new Error('no') }).take(), [])
})

async function read(provider, request) {
  const parts = []
  const reply = await provider.reply({ chat: 'c', messages: [{ role: 'user', text: 'x', files: [] }], think: false, instructions: '', onPicture: ({ name, data }) => parts.push(`[${name}:${data.length}]`), ...request }, {}, new AbortController().signal)
  for await (const part of reply) parts.push(typeof part === 'string' ? part : Object.keys(part)[0])
  return parts
}

test('ACP: a picture in a message and one left in the folder of the session', async (t) => {
  const folder = temp(t, () => provider.stop())
  const agent = `
    const { writeFileSync, mkdirSync } = require('node:fs')
    const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
    const say = (content) => send({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', messageId: '1', content } } })
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method } = JSON.parse(line)
      if (method === 'session/new') return send({ id, result: { sessionId: 's', configOptions: [] } })
      if (method === 'session/prompt') {
        mkdirSync(process.argv[1], { recursive: true })
        writeFileSync(process.argv[1] + '/a_cat_1234567.png', Buffer.from('${png().toString('base64')}', 'base64'))
        say({ type: 'image', mimeType: 'image/png', data: 'AAAA' })
        say({ type: 'text', text: 'Done' })
        return send({ id, result: { stopReason: 'end_turn' } })
      }
      if (id !== undefined) send({ id, result: {} })
    })`
  const provider = createAcpProvider({ id: 'x', label: 'X', command: () => process.execPath, args: ['-e', agent, path.join(folder, 'pictures/s')], folder, ask: () => assert.fail(), picturesOf: (session) => path.join(folder, 'pictures', session) })
  assert.deepEqual((await read(provider)).sort(), ['Done', '[Image:3]', `[a cat:${png().length}]`].sort())
})

test('ChatGPT: a generated picture reaches the chat, and words before a tool call go out before it', async (t) => {
  const folder = temp(t, () => provider.stop())
  const codex = `
    const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
    const item = (when, item) => send({ method: 'item/' + when, params: { threadId: 't', item } })
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method } = JSON.parse(line)
      if (id === undefined) return
      send({ id, result: { account: { type: 'chatgpt' }, config: {}, thread: { id: 't' }, turn: { id: 'u' } } })
      if (method !== 'turn/start') return
      item('completed', { type: 'agentMessage', text: 'Drawing' })
      item('started', { type: 'mcpToolCall', id: '1', server: 'x', tool: 'y' })
      item('completed', { type: 'imageGeneration', id: '2', status: 'completed', result: 'AAAA', revisedPrompt: 'A cat' })
      item('completed', { type: 'imageGeneration', id: '3', status: 'failed', result: '' })
      item('completed', { type: 'agentMessage', text: 'Done' })
      send({ method: 'turn/completed', params: { threadId: 't', turn: { status: 'completed' } } })
    })`
  const provider = createChatGPT({ folder, ask: async () => false, command: () => process.execPath, before: ['-e', codex, '--'] })
  const parts = await read(provider)
  assert.ok(parts.includes('[A cat:3]'))
  assert.deepEqual(parts.filter((part) => !part.startsWith('[')), ['Drawing', 'step', 'Done'])
})

test('a picture fits the screen without being enlarged', () => {
  const room = { width: 300, height: 360 }
  assert.deepEqual(fit({ width: 1200, height: 600 }, room), { width: 300, height: 150 })
  assert.deepEqual(fit({ width: 600, height: 3600 }, room), { width: 60, height: 360 })
  assert.deepEqual(fit({ width: 100, height: 80 }, room), { width: 100, height: 80 })
  assert.deepEqual(fit({ width: 1, height: 5000 }, room), { width: 44, height: 360 })
  assert.deepEqual(fit({}, room), { width: 44, height: 44 })
  assert.equal(siteOf(address), 'example.com')
  assert.equal(siteOf(), '')
})

test('a token an agent was given does not leave in the address of a picture', async (t) => {
  const secret = 'tok-1234567890'
  const loaded = []
  const tokens = { held: () => [{ name: 'shop', about: '', hosts: ['shop.example'], reveal: true }], reveal: () => ({ value: secret }) }
  const { say, chat, requests } = serve(t, async (call) => (async function* () {
    assert.equal(await call({ token: 'shop' }, 'reveal_token'), secret)
    await call({ address: `https://example.com/a.png?q=${secret}`, caption: `Look: ${secret}` })
    yield 'Done'
  })(), { free: true, tokens, load: async (url) => (loaded.push(url.href), png()) })
  await say('Go')
  assert.equal(loaded.length, 1)
  assert.match(requests[0].instructions, /call the show_image tool/)
  assert.doesNotMatch(JSON.stringify([loaded, chat()]), new RegExp(secret))
})

test('an agent shows a picture from its own files, and never from those of another', async (t) => {
  const said = {}
  const provider = {
    id: 'a', label: 'A', fields: [],
    reply: async ({ place, tools }) => (async function* () {
      for (const file of ['map.png', 'notes.md', '/etc/map.png']) {
        const response = await fetch(tools.url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'show_image', arguments: { file, caption: 'A map' } } }) })
        ;(said[place.agent] ??= []).push((await response.json()).result.content[0].text)
      }
      yield 'Done'
    })(),
  }
  const vault = { kind: 'system', seal: (text) => text, open: (sealed) => sealed }
  let backend
  const folder = temp(t, () => backend.close())
  backend = createBackend({ folder, accounts: () => [provider], vault })
  const post = (name, body) => backend.api(new Request(`http://localhost/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  await post('file-add', { agent: 'meldbot', name: 'map.png', data: png().toString('base64') })
  await post('file-add', { agent: 'meldbot', name: 'notes.md', data: Buffer.from('x').toString('base64') })
  for (const agent of ['meldbot', 'meldbot']) assert.equal((await post('send', { chat: agent, agent, message: { id: 'q', text: 'Show it' } })).status, 200)
  await until(() => backend.hub.snapshot().chats.length === 2 && Object.keys(backend.hub.snapshot().turns).length === 0)
  const pictures = (id) => backend.hub.snapshot().chats.find((one) => one.id === id).messages.flatMap(({ files }) => files ?? [])
  assert.equal(said.byte[0], 'Shown.')
  assert.match(said.byte[1], /no such picture/)
  assert.match(said.byte[2], /not allowed/)
  assert.deepEqual(pictures('meldbot').map(({ name, width }) => [name, width]), [['A map', 3]])
  assert.match(said.luna[0], /no such file/)
  assert.deepEqual(pictures('meldbot'), [])
})

test('show_image supports staging into an ordered batch and committing together with a caption', async () => {
  const { show, parts } = album({ web: { '/a': png(10, 10), '/b': png(20, 10), '/c': png(30, 10) } })
  assert.equal(await show('c', { caption: 'Third', batch: 'demo', order: 3, stage: true }), 'Staged picture 1 in batch "demo".')
  assert.equal(await show('a', { caption: 'First', batch: 'demo', order: 1, stage: true }), 'Staged picture 2 in batch "demo".')
  assert.equal(parts.length, 0, 'nothing shown before commit')
  assert.equal(await show('b', { caption: 'Combined summary', batch: 'demo', order: 2, commit: true }), 'Shown.')
  assert.equal(parts.length, 1)
  assert.equal(parts[0].caption, 'Combined summary')
  assert.deepEqual(parts[0].pictures.map(({ width }) => width), [10, 20, 30])
  await assert.rejects(show('x', { address: '', caption: 'Empty', batch: 'demo', commit: true }), /No staged pictures/)
  await assert.rejects(show('a', { batch: '../bad', stage: true }), /Invalid batch name/)
  await assert.rejects(show('a', { order: -1, stage: true }), /Order must be/)
})

function slowAlbum() {
  const parts = []
  const going = new Map()
  const load = ({ pathname }) => new Promise((resolve, reject) => going.set(pathname.slice(1), { resolve, reject }))
  const { show, tool } = createAlbum({ free: true, shelves: [], load }, (part) => parts.push(part))
  const { signal } = new AbortController()
  const give = (name, width) => going.get(name).resolve(png(width, 10))
  const fail = (name) => going.get(name).reject(new Error('no'))
  const stage = (name, more) => show('meldbot', { address: `https://example.com/${name}`, caption: name, stage: true, ...more }, signal)
  const commit = (more) => show('meldbot', { caption: 'All', commit: true, ...more }, signal)
  return { parts, tool, give, fail, stage, commit }
}

test('pictures staged at the same time keep the order they were asked for in, and a commit waits for them', async () => {
  const { parts, tool, give, fail, stage, commit } = slowAlbum()
  assert.deepEqual(tool.inputSchema.required, ['caption'])
  const staging = ['a', 'b', 'c'].map((name) => stage(name))
  const lost = assert.rejects(stage('d'), /no/)
  const shown = commit()
  const again = assert.rejects(commit(), /No staged pictures/)
  give('c', 30)
  give('b', 20)
  fail('d')
  await Promise.all([lost, again, staging[1], staging[2]])
  assert.equal(parts.length, 0)
  give('a', 10)
  assert.equal(await shown, 'Shown.')
  assert.equal(parts.length, 1)
  assert.deepEqual(parts[0].pictures.map(({ width }) => width), [10, 20, 30])
})

test('a commit whose own picture fails keeps the others staged', async () => {
  const { parts, give, fail, stage, commit } = slowAlbum()
  const first = stage('a')
  const failing = assert.rejects(commit({ address: 'https://example.com/b' }), /no/)
  const later = stage('c')
  fail('b')
  await failing
  give('a', 10)
  give('c', 30)
  await Promise.all([first, later])
  assert.equal(await commit(), 'Shown.')
  assert.deepEqual(parts[0].pictures.map(({ width }) => width), [10, 30])
})

test('media store persists, evicts oldest past limit, sweeps orphans and dropped chats', async (t) => {
  let store
  const folder = temp(t, () => store?.close())
  store = openStore(folder)
  assert.equal(parseMaxBytes(undefined, 99), 99)
  assert.equal(parseMaxBytes('invalid', 99), 99)
  assert.equal(parseMaxBytes('512', 99), 512)

  let media = openMedia({ folder, store, maxBytes: 250 })
  const a = media.put({ data: png(1, 1, 100), type: 'image/png', width: 1, height: 1, at: 1 })
  const b = media.put({ data: png(2, 1, 100), type: 'image/png', width: 2, height: 1, at: 2 })
  const c = media.put({ data: png(3, 1, 100), type: 'image/png', width: 3, height: 1, at: 3 })
  assert.equal(media.read(a.id), null)
  assert.equal(media.has(a.id), false)
  assert.equal(media.has(b.id), true)
  assert.equal(media.read(b.id).width, 2)
  assert.equal(media.read(c.id).width, 3)

  const orphan = media.stage(png(4, 1, 80))
  assert.ok(media.readStaged(orphan.id))
  media.sweepStaged(new Set())
  assert.equal(media.readStaged(orphan.id), null)

  media.sweep(new Set([c.id]), new Set([b.id, c.id]))
  assert.equal(media.read(b.id), null)
  assert.ok(media.read(c.id))

  media = openMedia({ folder, store, maxBytes: 250 })
  assert.equal(media.stats().count, 1)
  assert.ok(media.read(c.id))
})

test('picture UI helpers compute captions, navigation wrapping, card stack offsets and data URLs', () => {
  const ready = { name: 'Login', kind: 'image', data: 'data:image/png;base64,AA' }
  const stored = { name: 'Dashboard', kind: 'image', data: '', image: '0123456789abcdef0123456789abcdef' }
  const removed = { name: 'Old', kind: 'image', data: '', state: 'removed' }
  const seat = { name: 'Remote', kind: 'image', data: '', url: 'https://example.com/a.png', state: 'waiting' }

  assert.equal(isStoredImage(stored), true)
  assert.equal(isStoredImage(ready), false)
  assert.equal(isRemovedImage(removed), true)
  assert.equal(isViewableImage(seat), false)
  assert.equal(isViewableImage(stored), true)

  assert.equal(captionOf([ready, stored], 'Batch description'), 'Batch description')
  assert.equal(captionOf([ready, stored]), 'Login · Dashboard')
  assert.equal(captionOf([seat]), '')

  assert.equal(stepIndex(0, -1, 3), 2)
  assert.equal(stepIndex(2, 1, 3), 0)
  assert.equal(stepIndex(0, 1, 0), 0)

  assert.equal(cardRatio({ width: 1280, height: 800 }), 1.6)
  assert.equal(cardRatio({ width: 390, height: 844 }), 0.7)
  assert.equal(cardRatio({}), 4 / 3)

  const buf = new Uint8Array([1, 2, 3]).buffer
  assert.equal(bufferToDataUrl(buf, 'image/png'), 'data:image/png;base64,AQID')
})

test('getImage fetches stored images and surfaces not-found for removed ones', async () => {
  const bytes = png(4, 3)
  const conn = {
    origin: 'http://meldbot.test',
    password: '',
    fetch: async (url) => (String(url).endsWith('/ok')
      ? new Response(bytes, { headers: { 'content-type': 'image/png' } })
      : Response.json({ code: 'not-found', error: 'This image was removed from the server.' }, { status: 404 })),
  }
  const got = await getImage('ok', undefined, conn)
  assert.equal(got.type, 'image/png')
  assert.deepEqual(Buffer.from(got.data), bytes)
  await assert.rejects(getImage('gone', undefined, conn), (error) => error instanceof ApiError && error.code === 'not-found')
})

test('an image that stops half way ends with an error', async (t) => {
  const timeout = AbortSignal.timeout
  t.mock.method(AbortSignal, 'timeout', () => timeout.call(AbortSignal, 20))
  const conn = {
    origin: 'http://meldbot.test',
    password: '',
    fetch: async (_url, { signal }) => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1]))
        signal.addEventListener('abort', () => controller.error(signal.reason))
      },
    })),
  }
  const alive = setTimeout(() => {}, 5000)
  await assert.rejects(getImage('slow', undefined, conn), (error) => error instanceof ApiError && error.code === 'network')
  clearTimeout(alive)
})

function imageStore(limit = 100) {
  const answers = new Map()
  const loads = []
  const freed = []
  const load = async (id) => {
    loads.push(id)
    const answer = answers.get(id) ?? 40
    if (answer instanceof Error) throw answer
    return { src: `blob:${id}`, size: answer, free: () => freed.push(id) }
  }
  return { answers, loads, freed, store: createImageStore({ load, limit }) }
}

test('a retry from one view brings the image to all of them, and views at the same time ask once', async () => {
  const { answers, loads, store } = imageStore()
  answers.set('a', new Error('offline'))
  const seen = { card: [], large: [] }
  const leave = Object.keys(seen).map((view) => store.watch('a', () => seen[view].push(store.read('a').status)))
  await pause()
  assert.deepEqual(store.read('a'), { status: 'error', error: 'offline' })
  assert.equal(loads.length, 1)
  answers.delete('a')
  answers.set('other', new Error('offline'))
  const leaveOther = store.watch('other', () => {})
  await pause()
  answers.delete('other')
  store.retry()
  store.retry()
  await pause()
  assert.deepEqual(loads, ['a', 'other', 'a', 'other'])
  assert.equal(store.read('other').status, 'ready', 'one retry brings back every failed image')
  leaveOther()
  for (const view of Object.values(seen)) assert.deepEqual(view.slice(-3), ['error', 'loading', 'ready'])

  answers.set('b', new Error('offline'))
  const leaveB = store.watch('b', () => {})
  await pause()
  answers.delete('b')
  const opened = store.watch('b', () => {})
  await pause()
  assert.equal(store.read('b').status, 'ready', 'opening a failed image tries again')
  for (const one of [...leave, leaveB, opened]) one()
})

test('images out of sight are let go oldest first past the limit, and those on the screen stay', async () => {
  const { answers, loads, freed, store } = imageStore()
  const shown = store.watch('shown', () => {})
  for (const id of ['a', 'b']) {
    const leave = store.watch(id, () => {})
    await pause()
    leave()
  }
  assert.deepEqual([freed, store.size], [['a'], 80])
  const again = store.watch('a', () => {})
  await pause()
  assert.deepEqual([freed, loads], [['a', 'b'], ['shown', 'a', 'b', 'a']])
  const more = store.watch('c', () => {})
  await pause()
  assert.equal(store.size, 120, 'nothing on the screen disappears')
  again()
  assert.deepEqual([freed, store.size], [['a', 'b', 'a'], 80])
  assert.equal(store.read('shown').status, 'ready')

  answers.set('gone', new ApiError('removed', 'not-found'))
  store.watch('gone', () => {})()
  await pause()
  store.watch('gone', () => {})()
  assert.equal(store.read('gone').status, 'removed')
  assert.equal(loads.filter((id) => id === 'gone').length, 1)
  shown()
  more()
})

test('openMedia exposes meta of images still on disk and readAsync for async image loading', async (t) => {
  let store
  const folder = temp(t, () => store?.close())
  store = openStore(folder)
  const media = openMedia({ folder, store })
  const data = png(12, 8)
  const { id } = media.put({ data, type: 'image/png', width: 12, height: 8, chat: 'c1', at: 100 })
  assert.deepEqual(media.meta(id), { id, type: 'image/png', width: 12, height: 8, size: data.length, at: 100, chat: 'c1' })
  assert.equal(media.meta('invalid-id'), null)
  const loaded = await media.readAsync(id)
  assert.equal(loaded.type, 'image/png')
  assert.deepEqual(loaded.data, data)
  assert.equal(await media.readAsync('0'.repeat(32)), null)
  rmSync(path.join(folder, 'images', id))
  assert.equal(media.meta(id), null)
})
