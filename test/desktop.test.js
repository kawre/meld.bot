import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { commandOf, createDesktop } from '../docker/computer/desktop.js'
import { createKeyboard, spareKeys } from '../docker/computer/keyboard.js'
import { createApi } from '../server/api.js'
import { createViewer } from '../server/viewer.js'
import { sendDesktop, watchDesktop } from '../src/lib/api.ts'
import { createSender, inputOfKey, pointIn, textInputs } from '../src/lib/desktop.ts'
import { followLive } from '../src/lib/live.ts'

const JPEG = '/9j/4AAQ'
const PHONE = 'phone-0001'
const LAPTOP = 'laptop-0001'
const size = { width: 1000, height: 500 }

async function listen(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${server.address().port}`
}

function fake(options) {
  const calls = []
  const screen = { picture: 'one', broken: false }
  const desktop = createDesktop({
    pace: 5, settle: 0, ...options,
    run: async (command, args, text) => {
      if (command === 'xmodmap') return Buffer.from('keycode 8 =\nkeycode 9 = Escape\n')
      if (command === 'bash') return Buffer.from(screen.picture)
      if (args[0] === 'getdisplaygeometry') return Buffer.from('1000 500\n')
      calls.push(text === undefined ? args.join(' ') : `${args.join(' ')}: ${text}`)
      if (screen.broken) throw new Error('broken')
      return Buffer.alloc(0)
    },
  })
  return { calls, screen, desktop }
}

test('only known input becomes a command for the screen', () => {
  const args = (input) => commandOf(input, size)?.args.join(' ')
  assert.equal(args({ action: 'click', x: 0.5, y: 0.5 }), 'mousemove 500 250 click 1')
  assert.equal(args({ action: 'click', x: 0, y: 0.999, button: 'right' }), 'mousemove 0 499 click 3')
  assert.equal(args({ action: 'move', x: 0.1, y: 0.1 }), 'mousemove 100 50')
  assert.equal(args({ action: 'scroll', x: 0, y: 0, steps: -3 }), 'mousemove 0 0 click --repeat 3 --delay 10 4')
  assert.equal(args({ action: 'key', key: 'T', with: ['ctrl', 'shift', 'ctrl'] }), 'key --clearmodifiers ctrl+shift+t')
  assert.equal(args({ action: 'key', key: 'PageDown' }), 'key --clearmodifiers Next')
  assert.match(args({ action: 'drag', x: 0, y: 0, toX: 0.5, toY: 0.5 }), /^mousemove 0 0 mousedown 1 .*mousemove 500 250 sleep 0.02 mouseup 1$/)
  assert.deepEqual(commandOf({ action: 'type', text: '--file /etc/passwd' }, size), { text: '--file /etc/passwd' })
  for (const input of [
    null, {}, { action: 'exec' }, { action: 'click', x: 1, y: 0 }, { action: 'click', x: '0', y: 0 }, { action: 'click', x: 0, y: 0, button: 'constructor' },
    { action: 'scroll', x: 0, y: 0, steps: 21 }, { action: 'scroll', x: 0, y: 0, steps: 0 }, { action: 'drag', x: 0, y: 0 },
    { action: 'key', key: 'constructor' }, { action: 'key', key: 'a', with: ['super'] }, { action: 'key', key: 5 }, { action: 'type', text: '' }, { action: 'type', text: 'x'.repeat(101) },
  ]) assert.equal(commandOf(input, size), undefined, JSON.stringify(input))
})

test('only the device in control can act, and another one can take over', async () => {
  const { calls, desktop } = fake()
  const click = { action: 'click', x: 0, y: 0 }
  assert.equal(await desktop.act({ ...click, device: PHONE }), 409)
  assert.equal(await desktop.act({ action: 'take', device: 'x' }), 400)
  assert.equal(await desktop.act({ action: 'take', device: PHONE }), 204)
  assert.equal(await desktop.act({ ...click, device: PHONE }), 204)
  assert.equal(await desktop.act({ action: 'exec', device: PHONE }), 400)
  assert.equal(await desktop.act({ action: 'take', device: LAPTOP }), 204)
  assert.equal(await desktop.act({ action: 'keep', device: PHONE }), 409)
  assert.equal(await desktop.act({ action: 'keep', device: LAPTOP }), 204)
  assert.equal(await desktop.act({ action: 'release', device: PHONE }), 204)
  assert.equal(desktop.held(), true)
  await desktop.act({ action: 'release', device: LAPTOP })
  assert.equal(desktop.held(), false)
  assert.equal(desktop.turns(), 2)
  assert.deepEqual(calls, ['mousemove 0 0 click 1'])
})

test('a broken drag lets go of the button', async () => {
  const { calls, screen, desktop } = fake()
  await desktop.act({ action: 'take', device: PHONE })
  screen.broken = true
  assert.equal(await desktop.act({ action: 'drag', x: 0, y: 0, toX: 0.5, toY: 0, device: PHONE }), 503)
  assert.equal(calls.at(-1), 'mouseup 1')
})

test('agents wait for the user, who also gives control back by going silent', async () => {
  const { desktop } = fake({ lease: 60 })
  assert.equal(await desktop.free(0), true)
  await desktop.act({ action: 'take', device: PHONE })
  assert.equal(await desktop.free(5), false)
  assert.equal(await desktop.free(5000, AbortSignal.abort()), false)
  const waiting = desktop.free(5000)
  await desktop.act({ action: 'release', device: PHONE })
  assert.equal(await waiting, true)
  await desktop.act({ action: 'take', device: PHONE })
  const alive = setTimeout(() => {}, 5000)
  assert.equal(await desktop.free(5000), true)
  clearTimeout(alive)
})

test('watching tells about new pictures and who is in control', async () => {
  const { screen, desktop } = fake()
  const gone = new AbortController()
  const events = desktop.watch(gone.signal)
  const next = async () => (await events.next()).value
  const base64 = (text) => Buffer.from(text).toString('base64')
  assert.deepEqual(await next(), { holder: null, image: base64('one') })
  await desktop.act({ action: 'take', device: PHONE })
  assert.deepEqual(await next(), { holder: PHONE })
  screen.picture = 'two'
  assert.deepEqual(await next(), { holder: PHONE, image: base64('two') })
  gone.abort()
  assert.equal((await events.next()).done, true)
})

test('the screen goes through the server, and control needs a secure connection', { timeout: 10_000 }, async (t) => {
  const { calls, desktop } = fake()
  const address = await listen(t, async (req, res) => {
    assert.equal(req.url, '/desktop')
    if (req.method === 'POST') return desktop.receive(req, res)
    res.write(`${JSON.stringify({ holder: PHONE, image: JPEG, more: 1 })}\n`)
    res.end(`${JSON.stringify({ holder: '<b>', image: 'PHN2Zz4=' })}\n`)
  })
  const handle = createApi({ hub: {}, chat: { status: () => ({}) }, view: createViewer({ address }) })
  const to = (safe) => ({ origin: 'https://app.test', password: '', fetch: (url, init) => handle(new Request(url, init), { safe }) })
  assert.deepEqual(await Array.fromAsync(watchDesktop(new AbortController().signal, () => {}, to(false))), [{ holder: PHONE, image: JPEG }, { holder: null }])
  await assert.rejects(sendDesktop(PHONE, { action: 'take' }, to(false)), { code: 'forbidden' })
  await assert.rejects(sendDesktop(PHONE, { action: 'type', text: 'a' }, to(true)), { code: 'conflict' })
  await sendDesktop(PHONE, { action: 'take' }, to(true))
  await sendDesktop(PHONE, { action: 'type', text: 'caf\u00e9' }, to(true))
  await assert.rejects(sendDesktop(PHONE, { action: 'type', text: 'x'.repeat(9000) }, to(true)), { code: 'invalid' })
  await assert.rejects(sendDesktop(PHONE, { action: 'key', key: 'x', with: 'no' }, to(true)), { code: 'invalid' })
  assert.deepEqual(calls, ['type --delay 8 --file -: caf\u00e9'])
})

test('an older computer asks for an update, and one that is down says so', async (t) => {
  const view = async (status) => createViewer({ address: await listen(t, (_req, res) => res.writeHead(status).end()) })
  const signal = new AbortController().signal
  await assert.rejects((await view(403)).desktop({}, signal), { code: 'missing', message: /Update the whole server/ })
  await assert.rejects((await view(403)).input({}), { code: 'missing' })
  await assert.rejects((await view(500)).desktop({}, signal), { code: 'network' })
  await assert.rejects((await view(503)).input({}), { code: 'network' })
  await assert.rejects((await view(403))({ chat: 'c' }, signal), { code: 'network' })
})

test('the computer refuses what is not JSON', async (t) => {
  const { desktop } = fake()
  const address = await listen(t, desktop.receive)
  assert.equal((await fetch(address, { method: 'POST', body: '{' })).status, 400)
  assert.equal((await fetch(address, { method: 'POST', body: 'null' })).status, 400)
})

test('keys become text or shortcuts', () => {
  const key = (name, more) => inputOfKey({ key: name, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...more })
  assert.deepEqual(key('A', { shiftKey: true }), { action: 'type', text: 'A' })
  assert.deepEqual(key('\u0105', { ctrlKey: true, altKey: true, getModifierState: () => true }), { action: 'type', text: '\u0105' })
  assert.deepEqual(key('å', { altKey: true }), { action: 'type', text: 'å' })
  assert.deepEqual(key('c', { metaKey: true }), { action: 'key', key: 'c', with: ['ctrl'] })
  assert.deepEqual(key('Tab', { altKey: true, shiftKey: true }), { action: 'key', key: 'Tab', with: ['alt', 'shift'] })
  assert.deepEqual(key('Enter'), { action: 'key', key: 'Enter' })
  for (const [name, more] of [['v', { ctrlKey: true }], ['Shift'], ['Dead'], ['\u017c', { ctrlKey: true }], ['a', { isComposing: true }]]) assert.equal(key(name, more), undefined, name)
})

test('long text is cut between signs', () => {
  const parts = textInputs(`${'x'.repeat(99)}😀\r\nend\0`)
  assert.deepEqual(parts.map(({ text }) => text), ['x'.repeat(99), '😀\nend'])
  assert.deepEqual(textInputs(''), [])
})

test('a tap finds its place on a picture that is zoomed and moved', () => {
  const box = { width: 400, height: 400 }
  assert.deepEqual(pointIn({ x: 200, y: 200 }, box, 2), { x: 0.5, y: 0.5 })
  assert.deepEqual(pointIn({ x: 100, y: 150 }, box, 2), { x: 0.25, y: 0.25 })
  assert.equal(pointIn({ x: 200, y: 50 }, box, 2), undefined)
  assert.deepEqual(pointIn({ x: 300, y: 200 }, box, 2, { scale: 2, left: 100, top: 0 }), { x: 0.5, y: 0.5 })
})

test('input is sent in order, joined while it waits, and dropped after a problem', async () => {
  const sent = []
  const problems = []
  let gate = Promise.withResolvers()
  const sender = createSender(async (input) => {
    sent.push(input)
    await gate.promise
  }, (message) => problems.push(message))
  sender.send({ action: 'key', key: 'Enter' })
  sender.send({ action: 'move', x: 0, y: 0 }, { action: 'move', x: 0.5, y: 0 }, { action: 'type', text: 'a' }, { action: 'type', text: 'b' })
  sender.send({ action: 'scroll', x: 0, y: 0, steps: 15 }, { action: 'scroll', x: 0, y: 0, steps: 15 }, { action: 'key', key: 'Tab' })
  sender.send({ action: 'scroll', x: 0, y: 0, steps: 1 }, { action: 'scroll', x: 0, y: 0, steps: -1 })
  gate.resolve()
  await wait(5)
  assert.deepEqual(sent.slice(1), [{ action: 'move', x: 0.5, y: 0 }, { action: 'type', text: 'ab' }, { action: 'scroll', x: 0, y: 0, steps: 20 }, { action: 'key', key: 'Tab' }])
  gate = Promise.withResolvers()
  sender.send({ action: 'key', key: 'Enter' }, { action: 'key', key: 'Escape' })
  gate.reject(new Error('no'))
  await wait(5)
  assert.equal(problems.at(-1), 'no')
  assert.equal(sent.at(-1).key, 'Enter')
  sender.close()
  sender.send({ action: 'key', key: 'Tab' })
  assert.equal(sent.at(-1).key, 'Enter')
})

test('a live view tells what went wrong and stops when left', async () => {
  const seen = []
  const lost = Promise.withResolvers()
  const leave = followLive(async function* () {
    yield 1
    throw new Error('gone')
  }, (event) => seen.push(event), lost.resolve)
  assert.equal((await lost.promise).message, 'gone')
  leave()
  assert.deepEqual(seen, [1])
})

test('the settings of the ad blocker are for the folder it is loaded from', async () => {
  const read = (name) => readFile(new URL(`../docker/computer/${name}`, import.meta.url), 'utf8')
  const folder = (await read('start.sh')).match(/--load-extension=(\S+)/)[1]
  const id = createHash('sha256').update(folder).digest('hex').slice(0, 32).replace(/./g, (digit) => 'abcdefghijklmnop'[parseInt(digit, 16)])
  assert.deepEqual(Object.keys(JSON.parse(await read('policy.json'))['3rdparty'].extensions), [id])
  assert.ok((await read('Dockerfile')).includes(` -d ${folder} `))
})

test('signs outside the keyboard get keys of their own before the text is typed', async () => {
  const map = 'keycode   8 =\nkeycode   9 = Escape NoSymbol Escape\nkeycode 166 = XF86Back NoSymbol\nkeycode 200 = NoSymbol\n'
  assert.deepEqual(spareKeys(map), ['8', '200'])
  const calls = []
  let broken = false
  const type = createKeyboard({ settle: 0, reuse: 0, run: async (command, args, text) => {
    if (args[0] === '-pke') return Buffer.from(map)
    if (broken) throw new Error('broken')
    calls.push(`${command} ${text.trim()}`)
    return Buffer.alloc(0)
  } })
  await type('plain\n')
  await type('\u00e9a\u20ac\u00e9')
  await type('\u20ac')
  broken = true
  await assert.rejects(type('\u{1f600}'))
  broken = false
  await type('\u{1f600}x\u20ac\u00e9')
  await type('\u0416')
  await type('\u{1f600}')
  await type('\u0429')
  await type('\u0429\u{1f600}\u0416\u00e9\u20ac')
  assert.deepEqual(calls, [
    'xdotool plain',
    'xmodmap keycode 200 = U00E9 NoSymbol\nkeycode 8 = U20AC NoSymbol', 'xdotool \u00e9a\u20ac\u00e9', 'xdotool \u20ac',
    'xmodmap keycode 200 = U00E9 U1F600', 'xdotool \u{1f600}x\u20ac\u00e9',
    'xmodmap keycode 8 = U20AC U0416', 'xdotool \u0416', 'xdotool \u{1f600}',
    'xmodmap keycode 8 = U0429 U0416', 'xdotool \u0429',
    'xdotool \u0429\u{1f600}\u0416\u00e9', 'xmodmap keycode 8 = U20AC U0416', 'xdotool \u20ac',
  ])
  await assert.rejects(createKeyboard({ settle: 0, run: async () => Buffer.from('keycode 9 = Escape\n') })('\u00e9'), /no spare keys/)
})
