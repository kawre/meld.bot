import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { chromium } from 'playwright-core'

const WALL = '<title>Just a moment...</title><p>Checking your browser</p>'
const RELOAD = `${WALL}<script>setTimeout(() => location.reload(), 1500)</script>`
const SHOP = '<title>Shop</title><h1>REAL CONTENT</h1>'
const visits = {}
let site, chrome, child, home, origin, address

async function freePort() {
  for (;;) {
    const port = randomInt(20_000, 32_000)
    const server = createServer().listen(port, '127.0.0.1')
    const free = await once(server, 'listening').then(() => true, () => false)
    server.close()
    if (free) return port
  }
}

const WINDOW = `<div style="position:fixed;left:0;right:0;bottom:0;height:300px;background:#fff"><p>We use cookies.</p><button onclick="this.getRootNode().host?.remove();this.parentElement.remove()">Reject all</button></div>`
const COOKIES = {
  '/cookies': `<title>Shop</title><h1>Offer</h1>${WINDOW}`,
  '/cookies/shadow': `<title>Shop</title><h1>Offer</h1><div id="host"></div><script>host.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(WINDOW)}</script>`,
  '/cookies/frame': '<title>Shop</title><h1>Offer</h1><div style="position:fixed;inset:0"><iframe title="Cookie consent" style="position:absolute;top:30%;width:100%;height:50%" srcdoc="<button>Accept</button>"></iframe></div>',
  '/cookies/closed': '<title>Shop</title><h1>Offer</h1><cookie-consent style="position:fixed;inset:0"></cookie-consent><script>document.querySelector("cookie-consent").attachShadow({ mode: "closed" }).innerHTML = "<button>Accept</button>"</script>',
  '/cookies/open': `<title>Shop</title><h1>Offer</h1><cookie-window style="position:fixed;inset:0"></cookie-window><script>document.querySelector('cookie-window').attachShadow({ mode: 'open' }).innerHTML = '<div><p>We use cookies.</p><button>Accept</button></div>'</script>`,
  '/cookies/none': `<title>Recipes</title><nav style="position:fixed;top:0;left:0;right:0;height:120px;background:#eee"><a href="/">Cookies</a> <a href="/allow">Allow</a> <button>Menu</button></nav>
    <p style="margin-top:200px">We use cookies.</p><button>Accept</button><div hidden>${WINDOW}</div>`,
}

function serve({ url }, res) {
  visits[url] = (visits[url] ?? 0) + 1
  const first = visits[url] === 1
  res.setHeader('content-type', 'text/html')
  if (url === '/reload') return res.end(first ? RELOAD : SHOP)
  if (url === '/slow') return first ? res.end(RELOAD) : void setTimeout(() => res.end(SHOP), 2500)
  if (url === '/login') return res.end(`<title>Login</title><h1>Log in</h1><input aria-label="Email">
    <iframe style="position:absolute;left:50px;top:200px;border:0" width="304" height="78" src="/recaptcha/api2/anchor"></iframe>`)
  if (url === '/recaptcha/api2/anchor') return res.end('<body onclick="parent.document.body.innerHTML=\'<h1>REAL CONTENT</h1>\'">box')
  if (url === '/turnstile') return res.end(`<title>Login</title><h1>Log in</h1><div id="host"></div><input type="hidden" name="cf-turnstile-response">
    <script>host.attachShadow({ mode: 'closed' }).innerHTML = '<iframe style="border:0" width="300" height="65" src="https://challenges.cloudflare.com/widget"></iframe>'</script>`)
  if (url === '/invisible') return res.end('<title>Login</title><h1>Log in</h1><input type="hidden" name="cf-turnstile-response">')
  if (url.startsWith('/cookies')) return res.end(COOKIES[url])
  if (url === '/dialog') return res.end('<title>Dialog</title><button autofocus onclick="alert(1)">Go</button>')
  res.end('')
}

before(async () => {
  site = createServer(serve).listen(0, '127.0.0.1')
  await once(site, 'listening')
  origin = `http://127.0.0.1:${site.address().port}`
  const [debug, port] = [await freePort(), await freePort()]
  chrome = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: [`--remote-debugging-port=${debug}`],
  })
  home = await mkdtemp(join(tmpdir(), 'meldbot-verification-'))
  address = `http://127.0.0.1:${port}`
  child = spawn(process.execPath, ['server.js'], {
    cwd: new URL('.', import.meta.url), stdio: 'inherit', windowsHide: true,
    env: { ...process.env, HOME: home, BIND: '127.0.0.1', ALLOWED_HOST: `127.0.0.1:${port}`, PORT: String(port), CDP: `http://127.0.0.1:${debug}` },
  })
  for (let i = 0; i < 80; i++) {
    if (await fetch(`${address}/health`).then((r) => r.ok, () => false)) break
    await wait(100)
  }
  const watcher = await chromium.connectOverCDP(`http://127.0.0.1:${debug}`)
  await watcher.contexts()[0].route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'widget' }))
})

after(async () => {
  child?.kill()
  await chrome?.close()
  site?.close()
  await rm(home, { recursive: true, force: true, maxRetries: 3 })
})

async function agent(t, name) {
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`/mcp?chat=c&agent=${name}`, address)))
  t.after(() => client.close())
  const call = async (tool, args = {}) => (await client.callTool({ name: tool, arguments: args })).content.map(({ text }) => text ?? '').join('\n')
  return { call, open: (path) => call('browser_navigate', { url: origin + path }) }
}

test('in real Chrome', { concurrency: true, timeout: 60_000 }, async (t) => {
  await Promise.all([
    ...['/reload', '/slow'].map((path) => t.test(`the agent gets the page behind the check: ${path}`, async (t) => {
      const text = await (await agent(t, path.slice(1))).open(path)
      assert.match(text, /\(cleared\)/)
      const [, page] = text.split('### Page\n')
      assert.match(page, /REAL CONTENT/)
      assert.doesNotMatch(page, /Just a moment/)
    })),
    t.test('a checkbox in a form waits for the agent, and its click gives the next page', async (t) => {
      const { call, open } = await agent(t, 'login')
      const text = await open('/login')
      assert.match(text, /\(click-once\)/)
      assert.match(await call('browser_snapshot'), /Log in/)
      const [, x, y] = text.match(/x (\d+) and y (\d+)/)
      const after = await call('browser_mouse_click_xy', { x: Number(x), y: Number(y) })
      assert.doesNotMatch(after, /needs-user/)
      assert.match(await call('browser_snapshot'), /REAL CONTENT/)
    }),
    t.test('a Turnstile checkbox in a closed shadow root is offered', async (t) => {
      const text = await (await agent(t, 'turnstile')).open('/turnstile')
      assert.match(text, /\(click-once\)/)
    }),
    t.test('an invisible Turnstile is not a check', async (t) => {
      assert.doesNotMatch(await (await agent(t, 'invisible')).open('/invisible'), /Browser verification/)
    }),
    t.test('a cookie window is closed for the user who watches, and the agent hears of it once', async (t) => {
      const { call, open } = await agent(t, 'cookies')
      const text = await open('/cookies')
      assert.match(text, /cookie window covers/)
      const page = await call('browser_snapshot')
      assert.doesNotMatch(page, /cookie window covers/)
      await call('browser_click', { target: page.match(/button "Reject all".*?\[ref=(\w+)\]/)[1], element: 'Reject all' })
      assert.doesNotMatch(await call('browser_snapshot'), /Reject all/)
      for (const path of ['shadow', 'open', 'closed', 'frame']) assert.match(await open(`/cookies/${path}`), /cookie window covers/, path)
      assert.doesNotMatch(await open('/cookies/none'), /cookie window covers/)
    }),
    t.test('a dialog opened with a key can be closed', async (t) => {
      const { call, open } = await agent(t, 'dialog')
      await open('/dialog')
      assert.match(await call('browser_press_key', { key: 'Enter' }), /dialog/)
      assert.doesNotMatch(await call('browser_handle_dialog', { accept: true }), /Wait for the current/)
      assert.match(await call('browser_snapshot'), /Go/)
    }),
  ])
})
