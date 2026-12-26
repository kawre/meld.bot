import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { chromium } from 'playwright-core'
import { createViewer } from '../../server/viewer.js'

const PAGE = `<!doctype html><title>Page</title><style>body{margin:0}textarea{position:fixed;inset:0;width:100vw;height:100vh;font-size:30px}</style><textarea aria-label="Note" placeholder="Write"></textarea><script>new PerformanceObserver((list) => { if (list.getEntriesByName("first-contentful-paint").length) navigator.sendBeacon("/drawn") }).observe({ type: "paint", buffered: true })</script>`
const MOVING = '<!doctype html><title>Moving</title><body style="font-size:90px"><script>setInterval(() => (document.body.textContent = performance.now()), 16)</script>'
const DEVICE = 'device-0001'

async function freePort() {
  for (;;) {
    const port = randomInt(20_000, 32_000)
    const server = createServer().listen(port, '127.0.0.1')
    const free = await once(server, 'listening').then(() => true, () => false)
    server.close()
    if (free) return port
  }
}

async function until(check) {
  for (let i = 0; i < 100; i++) {
    const value = await check()
    if (value) return value
    await wait(50)
  }
  assert.fail('It did not happen in time')
}

test('the user takes the screen, types, and gives it back to an agent that waited', { timeout: 60_000 }, async (t) => {
  const display = `:${90 + process.pid % 900}`
  const x = spawn('Xvfb', [display, '-screen', '0', '1366x850x24', '-nolisten', 'tcp'], { stdio: 'ignore' })
  t.after(() => x.kill())
  await until(() => existsSync(`/tmp/.X11-unix/X${display.slice(1)}`))
  const env = { ...process.env, DISPLAY: display }
  const openbox = spawn('openbox', { env, stdio: 'ignore' })
  t.after(() => openbox.kill())
  let drawn = false
  const site = createServer((req, res) => {
    if (req.url === '/drawn') drawn = true
    res.setHeader('content-type', 'text/html').end(req.url === '/moving' ? MOVING : PAGE)
  }).listen(0, '127.0.0.1')
  await once(site, 'listening')
  t.after(() => site.close())
  const [debug, port] = [await freePort(), await freePort()]
  const home = await mkdtemp(join(tmpdir(), 'meldbot-desktop-'))
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 3 }))
  const chrome = await chromium.launch({
    ...(process.env.CHROME_WINDOW ? { executablePath: process.env.CHROME_WINDOW } : { channel: 'chrome' }),
    headless: false, env, args: [`--remote-debugging-port=${debug}`, '--start-maximized'],
  })
  t.after(() => chrome.close())
  const child = spawn(process.execPath, ['server.js'], {
    cwd: new URL('.', import.meta.url), stdio: 'inherit',
    env: { ...env, HOME: home, BIND: '127.0.0.1', ALLOWED_HOST: `127.0.0.1:${port}`, PORT: String(port), CDP: `http://127.0.0.1:${debug}`, DESKTOP: display },
  })
  t.after(() => child.kill())
  const address = `http://127.0.0.1:${port}`
  await until(() => fetch(`${address}/health`).then((r) => r.ok, () => false))
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp?chat=c&agent=a', address)))
  t.after(() => client.close())
  const call = async (name, args = {}) => (await client.callTool({ name, arguments: args })).content.map(({ text }) => text ?? '').join('\n')
  const view = createViewer({ address })
  const { desktop, input } = view
  const act = (one) => input({ ...one, device: DEVICE })

  const mover = new Client({ name: 'mover', version: '1' })
  await mover.connect(new StreamableHTTPClientTransport(new URL('/mcp?chat=m&agent=a', address)))
  t.after(() => mover.close())
  await mover.callTool({ name: 'browser_navigate', arguments: { url: `http://127.0.0.1:${site.address().port}/moving` } })
  async function pictures(count) {
    const stop = new AbortController()
    const events = await view({ chat: 'm' }, stop.signal)
    const seen = new Set()
    let start
    while (seen.size < count) {
      const { image } = (await events.next()).value
      if (image) seen.add(image)
      start ??= performance.now()
    }
    const time = performance.now() - start
    stop.abort()
    await events.next().catch(() => {})
    return time
  }
  const time = await pictures(16)
  t.diagnostic(`${(15_000 / time).toFixed(1)} pictures a second`)
  assert.ok(time < 5000, `15 new pictures took ${Math.round(time)} ms`)

  await call('browser_navigate', { url: `http://127.0.0.1:${site.address().port}/` })
  await pictures(2)
  await assert.rejects(act({ action: 'click', x: 0.5, y: 0.6 }), { code: 'conflict' })
  await act({ action: 'take' })
  const gone = new AbortController()
  t.after(() => gone.abort())
  const first = (await (await desktop({}, gone.signal)).next()).value
  assert.equal(first.holder, DEVICE)
  assert.ok(first.image.length > 1000)

  const waiting = call('browser_snapshot')
  let done = false
  void waiting.then(() => (done = true))
  assert.match(await call('shell', { command: 'echo works' }), /user is controlling[\s\S]*works/)
  await until(() => drawn)
  await act({ action: 'click', x: 0.5, y: 0.6 })
  await act({ action: 'type', text: 'Za\u017c\u00f3\u0142\u0107 g\u0119\u015bl\u0105 ja\u017a\u0144 5€ {ok}\nnext' })
  await act({ action: 'key', key: 'Backspace' })
  await act({ action: 'type', text: '\n\u0430\u0431\u0432\u0433\u0434\u0435\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f\u0440\u0441\u0442\u0443 \u{1f600}' })
  assert.equal(done, false)
  await act({ action: 'release' })
  assert.match(await waiting, /has given it back/)
  let text = ''
  await until(async () => /\u0430\u0431\u0432\u0433\u0434\u0435\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f\u0440\u0441\u0442\u0443 \u{1f600}/u.test(text = await call('browser_snapshot')))
  assert.match(text, /Za\u017c\u00f3\u0142\u0107 g\u0119\u015bl\u0105 ja\u017a\u0144 5€ \{ok\}[\s\S]*nex/)
  assert.doesNotMatch(text, /next|has given it back/)
})
