// Watching the agents' browser: what the computer tells, what the server lets through and what reaches the device.
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createScreens } from '../docker/computer/screens.js'
import { createHandoffs } from '../docker/computer/handoff.js'
import { classify } from '../docker/computer/verification.js'
import { computerOf } from '../providers/process.js'
import { createApi, guard, toMiddleware } from '../server/api.js'
import { createBackend } from '../server/backend.js'
import { createViewer } from '../server/viewer.js'
import { controlBrowser, watchBrowser } from '../src/lib/api.ts'
import { nextPreview, useChatBrowser, isComing, stepText, useBrowser } from '../src/lib/useBrowser.ts'

const JPEG = '/9j/4AAQ'

test('verification notices distinguish waiting, manual checks and denied access', () => {
  assert.equal(classify('Checking your browser...'), 'checking')
  assert.equal(classify('Potwierdź, że jesteś człowiekiem'), 'needs-user')
  assert.equal(classify('403 Forbidden'), 'blocked')
  assert.equal(classify('Verify you are human' + ' news'.repeat(500)), undefined)
  assert.equal(classify('About CAPTCHA'), undefined)
})

test('a handoff belongs to one chat and agent and expires on cancellation, close or timeout', async () => {
  const handoffs = createHandoffs()
  const place = { chat: 'c', agent: 'a' }
  const clicks = []
  const page = Object.assign(new EventEmitter(), {
    isClosed: () => false,
    evaluate: async () => ({ width: 800, height: 600 }),
    mouse: { click: (...args) => clicks.push(args) },
  })
  const screen = { control(value) { this.token = value } }
  const pending = handoffs.start(place, page, screen)
  const click = { action: 'click', token: screen.token, x: 0.25, y: 0.5 }
  assert.equal(await handoffs.input({ ...place, chat: 'd' }, click), false)
  assert.equal(await handoffs.input({ ...place, agent: 'b' }, click), false)
  assert.equal(await handoffs.input(place, { ...click, x: -1 }), false)
  assert.equal(await handoffs.input(place, click), true)
  assert.deepEqual(clicks, [[200, 300]])
  assert.equal(await handoffs.input(place, { ...click, action: 'resume' }), true)
  assert.equal(await pending, 'Returned')
  for (const reason of ['close', 'cancel', 'timeout']) {
    const stop = new AbortController()
    const next = handoffs.start(place, page, screen, stop.signal, 30)
    assert.equal(await handoffs.input(place, click), false)
    if (reason === 'close') page.emit('close')
    if (reason === 'cancel') stop.abort()
    assert.equal(await next, 'Expired')
    assert.equal(screen.token, undefined)
    assert.equal(handoffs.held(place), false)
    assert.equal(page.listenerCount('close'), 0)
  }
})

test('control requires a secure connection and forwards only valid clicks to the computer', async t => {
  const calls = []
  const address = await listen(t, (req, res) => {
    calls.push([req.method, req.url, req.headers['x-handoff']])
    res.writeHead(204).end()
  })
  const handle = createApi({ hub: {}, chat: {}, view: createViewer({ address }) })
  const token = crypto.randomUUID()
  const send = (safe, x) => controlBrowser('c&d', 'a', token, { x, y: 0.25 }, {
    origin: 'https://app.test', password: '', fetch: (url, init) => handle(new Request(url, init), { safe }),
  })
  await assert.rejects(send(false, 0.5), { code: 'forbidden' })
  await assert.rejects(send(true, 2), { code: 'invalid' })
  await send(true, 0.5)
  assert.deepEqual(calls, [['POST', '/control?chat=c%26d&agent=a&action=click&x=0.5&y=0.25', token]])
})

async function listen(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${server.address().port}`
}

/** A browser with the given tabs, where every picture says which tab it shows. */
async function browser(t, tabs, { sockets = [], shot = (tab) => `${JPEG}${tab}` } = {}) {
  const cdp = await listen(t, (_req, res) => res.end(JSON.stringify([...tabs].map(([id, title]) => ({ id, title, url: `https://${id}.example/`, webSocketDebuggerUrl: id })))))
  const real = globalThis.WebSocket
  t.after(() => (globalThis.WebSocket = real))
  globalThis.WebSocket = class extends EventTarget {
    constructor(tab) {
      super()
      this.tab = tab
      this.sent = []
      sockets.push(this)
      setTimeout(() => this.dispatchEvent(new Event('open')))
    }
    send(text) {
      const { id, method, params } = JSON.parse(text)
      this.sent.push({ method, params })
      if (method === 'Page.captureScreenshot') setTimeout(() => this.tell({ id, result: { data: shot(this.tab) } }))
      else assert.match(method, /^Page\.(startScreencast|screencastFrameAck)$/)
    }
    tell(message) {
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }))
    }
    frame(data, sessionId) {
      this.tell({ method: 'Page.screencastFrame', params: { data, sessionId } })
    }
    close() {
      this.dispatchEvent(new Event('close'))
    }
  }
  return cdp
}

test('the computer shows each agent\'s own tab and steps, without the typed text', { timeout: 10_000 }, async (t) => {
  const tabs = new Map([['one', 'First'], ['two', 'Second']])
  const screens = createScreens({ cdp: await browser(t, tabs), pace: 5 })
  const byte = screens.open({ chat: 'c', agent: 'meldbot' })
  const luna = screens.open({ chat: 'c', agent: 'meldbot' })
  screens.open({ chat: 'other', agent: 'meldbot' }).begin('browser_navigate', { url: 'https://private.example/' })
  screens.open({ chat: '' }).begin('browser_navigate', {})(true)

  const gone = new AbortController()
  const events = screens.watch({ chat: 'c' }, gone.signal)
  const next = async () => (await events.next()).value
  assert.deepEqual(await next(), { agent: null, screens: [], image: null })

  byte.begin('browser_navigate', { url: 'https://one.example/' })(true)
  byte.show('one')
  const first = await next()
  assert.equal(first.image, `${JPEG}one`)
  assert.deepEqual(first.screens.map(({ agent, title, url }) => [agent, title, url]), [['meldbot', 'First', 'https://one.example/']])

  // Another agent starts later, but the picture stays with the one being watched.
  luna.show('two')
  const end = luna.begin('browser_type', { element: 'Password', text: 'hunter2' })
  const second = await next()
  assert.equal(second.agent, 'meldbot')
  assert.ok(!('image' in second), 'an unchanged picture is not sent again')
  assert.deepEqual(second.screens[1].steps.map(({ tool, detail, state }) => [tool, detail, state]), [['browser_type', 'Password', 'working']])
  assert.doesNotMatch(JSON.stringify(second), /hunter2|private/)
  end(false)
  assert.equal((await next()).screens[1].steps[0].state, 'failed')

  const other = screens.watch({ chat: 'c', agent: 'meldbot' }, gone.signal)
  assert.equal((await other.next()).value.image, `${JPEG}two`)

  tabs.delete('one')
  const closed = await next()
  assert.equal(closed.image, null)
  assert.equal(closed.screens[0].steps.length, 1, 'the steps outlive the tab')
  gone.abort()
  assert.equal((await events.next()).done, true)
})

test('a moving page is shown from frames, and a still one from a picture', { timeout: 10_000 }, async (t) => {
  const sockets = []
  let still = `${JPEG}still1`
  const screens = createScreens({ cdp: await browser(t, new Map([['one', 'First']]), { sockets, shot: () => still }), pace: 400 })
  screens.open({ chat: 'c', agent: 'meldbot' }).show('one')
  const gone = new AbortController()
  t.after(() => gone.abort())
  const events = screens.watch({ chat: 'c' }, gone.signal)
  const next = async () => (await events.next()).value.image
  assert.equal(await next(), `${JPEG}still1`)
  const [socket] = sockets
  const acks = () => socket.sent.filter(({ method }) => method === 'Page.screencastFrameAck').map(({ params }) => params.sessionId)

  const moving = next()
  socket.frame(`${JPEG}move1`, 1)
  socket.frame(`${JPEG}move2`, 2)
  assert.equal(await moving, `${JPEG}move2`, 'only the newest frame is sent')
  assert.deepEqual(acks(), [1, 2])
  assert.equal(await next(), `${JPEG}still1`, 'the final look is not lost when its frame is')

  const later = next()
  socket.frame(`${JPEG}move2`, 3)
  while (!acks().includes(3)) await new Promise((resolve) => setTimeout(resolve, 5))
  still = `${JPEG}still2`
  assert.equal(await later, `${JPEG}still2`, 'a repeated frame does not replace the picture')
  assert.equal(sockets.length, 1)
})

test('the server lets through only short texts and JPEG pictures', async (t) => {
  const lines = [
    { agent: 'meldbot', screens: [{ agent: 'meldbot', title: 'x'.repeat(5000), url: { evil: 1 }, steps: [{ id: '7', tool: 'browser_click', detail: null, state: 'odd', more: 1 }] }], image: JPEG, extra: 'no' },
    { agent: 5, screens: 'no', image: 'PHN2Zz4=' },
    null,
  ]
  const address = await listen(t, (_req, res) => res.end(lines.map((line) => `${JSON.stringify(line)}\n`).join('')))
  const events = await Array.fromAsync(await createViewer({ address })({ chat: 'c' }, new AbortController().signal))
  assert.deepEqual(events, [
    { agent: 'meldbot', screens: [{ agent: 'meldbot', title: 'x'.repeat(300), url: '', steps: [{ id: 7, tool: 'browser_click', detail: '', state: 'done' }] }], image: JPEG },
    { agent: null, screens: [] },
    { agent: null, screens: [] },
  ])
})

test('the server follows no redirect from the computer and reports one that is down', async (t) => {
  let reached = false
  const secret = await listen(t, (_req, res) => {
    reached = true
    res.end('{}\n')
  })
  const address = await listen(t, (_req, res) => res.writeHead(302, { location: secret }).end())
  const broken = await listen(t, (_req, res) => res.writeHead(500).end())
  for (const one of [address, broken]) {
    await assert.rejects(createViewer({ address: one })({ chat: 'c' }, new AbortController().signal), { code: 'network', message: /not responding/ })
  }
  assert.equal(reached, false)
})

/** The whole server; `computer` is the address of the agents' tools. */
async function serve(t, computer) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-browser-'))
  const backend = createBackend({ folder, env: { MELDBOT_COMPUTER: computer }, accounts: () => [] })
  t.after(async () => {
    backend.close()
    await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const api = toMiddleware(guard(backend.api, { password: 'secret' }))
  return listen(t, (req, res) => api(req, res, () => res.end()))
}

test('a device gets the view with the access code, and leaving ends it on the computer too', { timeout: 10_000 }, async (t) => {
  const asked = Promise.withResolvers()
  const left = Promise.withResolvers()
  const computer = await listen(t, (req, res) => {
    asked.resolve(req.url)
    res.on('close', left.resolve)
    res.write(`${JSON.stringify({ agent: 'meldbot', screens: [], image: JPEG })}\n`)
  })
  const origin = await serve(t, `${computer}/mcp`)
  const get = (path, code) => fetch(origin + path, { headers: code ? { authorization: `Bearer ${code}` } : {} })
  assert.equal((await get('/api/browser?chat=c')).status, 401)
  assert.equal((await (await get('/api/status', 'secret')).json()).browser, true)

  const controller = new AbortController()
  const events = watchBrowser('a&b', 'meldbot', controller.signal, () => {}, { origin, password: 'secret', fetch })
  assert.deepEqual((await events.next()).value, { agent: 'meldbot', screens: [], image: JPEG })
  assert.equal(await asked.promise, '/watch?chat=a%26b&agent=byte')
  controller.abort()
  await assert.rejects(events.next())
  await left.promise
})

test('a server without a computer for the agents has no view', async (t) => {
  const origin = await serve(t)
  const get = (path) => fetch(origin + path, { headers: { authorization: 'Bearer secret' } })
  assert.equal((await (await get('/api/status')).json()).browser, false)
  assert.equal((await get('/api/browser?chat=c')).status, 404)
})

test('the tools\' address says whose work it is', () => {
  assert.equal(computerOf('http://gateway:8931/mcp', { chat: 'a&b', agent: 'meldbot' }), 'http://gateway:8931/mcp?chat=a%26b&agent=byte')
  assert.equal(computerOf('http://gateway:8931/mcp', { chat: 'c', agent: 'editor', browser: false }), 'http://gateway:8931/mcp?chat=c&agent=editor&tools=shell')
  assert.equal(computerOf('http://gateway:8931/mcp', { chat: '', agent: 'meldbot' }), 'http://gateway:8931/mcp')
  assert.equal(computerOf('http://gateway:8931/mcp'), 'http://gateway:8931/mcp')
})

test('every step has a name, also from a tool we do not know', () => {
  assert.equal(stepText({ tool: 'browser_click' }), 'Clicks')
  assert.equal(stepText({ tool: 'constructor' }), 'Works in the browser')
})

test('the panel waits for the first picture, but not when nobody has a browser open', () => {
  const screens = [{ agent: 'meldbot' }]
  assert.equal(isComing(null), true)
  assert.equal(isComing({ agent: 'meldbot', screens }), true)
  assert.equal(isComing({ agent: 'meldbot', screens, image: null }), false)
  assert.equal(isComing({ agent: null, screens: [] }), false)
})

test('chat keeps the browser through other tools, interruptions and reply completion until dismissed', () => {
  const action = { id: '1', at: 1, kind: 'browser', agent: 'meldbot', state: 'working' }
  const done = { ...action, state: 'done' }
  const command = { kind: 'command', state: 'working' }
  const active = nextPreview(undefined, [action])
  assert.equal(active.action, action)
  assert.equal(nextPreview(active, [action, command]), active)
  assert.equal(nextPreview(active, [done, command]).action, done)
  assert.equal(nextPreview(active, [command]), active)
  assert.equal(nextPreview(active), active)
  assert.equal(nextPreview(active, [{ ...action, state: 'failed' }]).action.agent, 'meldbot')
  const dismissed = { ...active, dismissed: true }
  assert.equal(nextPreview(dismissed, [done]), dismissed)
  assert.equal(nextPreview(dismissed, [{ ...action, at: 2 }]).dismissed, undefined)
  assert.equal(nextPreview(dismissed, [{ ...action, id: '2' }]).dismissed, undefined)
  assert.equal(nextPreview(undefined, [{ ...action, state: 'failed' }]), undefined)
  function Preview() {
    const preview = useChatBrowser([action])
    if (preview) preview.onDismiss()
    return null
  }
  renderToStaticMarkup(createElement(Preview))
})

test('one missing tab listing does not interrupt a live picture', { timeout: 5000 }, async t => {
  let calls = 0
  const tabs = {
    *[Symbol.iterator]() {
      calls++
      if (calls !== 2) yield ['one', calls === 1 ? 'First' : 'Updated']
    },
  }
  const screens = createScreens({ cdp: await browser(t, tabs), pace: 5 })
  const screen = screens.open({ chat: 'c', agent: 'meldbot' })
  screen.show('one')
  const events = screens.watch({ chat: 'c' }, new AbortController().signal)
  assert.equal((await events.next()).value.image, JPEG + 'one')
  const updated = (await events.next()).value
  assert.equal(updated.screens[0].title, 'Updated')
  assert.equal(updated.image, undefined)
  await events.return()
})

test('the inline browser starts expanded and waits for a live handoff before allowing control', () => {
  function Preview({ active }) {
    const view = useBrowser('chat', active, undefined, { kind: 'browser', agent: 'meldbot', state: 'working' })
    assert.equal(view.collapsed, false)
    assert.equal(view.loading, active)
    assert.equal(view.image, null)
    assert.equal(view.control, undefined)
    return null
  }
  renderToStaticMarkup(createElement(Preview, { active: true }))
  renderToStaticMarkup(createElement(Preview, { active: false }))
})

test('the preview limits every line even when several arrive together', async () => {
  const view = createViewer({ address: 'https://computer.test', fetch: async () => new Response('{}\n' + ' '.repeat(8_000_001) + '{}\n') })
  const events = await view({ chat: 'c' }, new AbortController().signal)
  await assert.rejects(Array.fromAsync(events), /Too much data/)
})
