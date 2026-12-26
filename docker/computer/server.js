// The agents' computer as MCP tools: a shell and a browser. Reached only through the gateway.
import { AsyncLocalStorage } from 'node:async_hooks'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { createDesktop } from './desktop.js'
import { sendFile } from './file.js'
import { createPower, startMachine } from './power.js'
import { createScreens } from './screens.js'
import { sendScript } from './script.js'
import { createHandoffs, takeover } from './handoff.js'
import { advise, createVerification } from './verification.js'

const { HOME, PORT = 8931, PROXY = '', CDP = 'http://127.0.0.1:9222', ALLOWED_HOST = 'gateway:8931', BIND = '0.0.0.0', ON_DEMAND, BROWSER_IDLE = 5 * 60_000 } = process.env
const MAX_TEXT = 20_000
const MAX_OUTPUT = 4_000_000
const IDLE = 30 * 60_000
const MAX_TABS = ON_DEMAND ? 4 : 12
const SHELL = {
  name: 'shell',
  description:
    'Runs a bash command on your own computer (Debian, no root), which is not the computer of the user, and returns its output with the errors and the exit code. Each call starts anew in the home folder: files there stay between answers, but `cd` and variables do not. Nobody can type into a command, so use options that ask nothing. Of an output over 20,000 characters you get only the start and the end, so filter it or save it to a file. Internet works over HTTP and HTTPS. To keep a program running after the call: setsid nohup ... >log 2>&1 &',
  inputSchema: {
    type: 'object',
    properties: {
      command: { type: 'string', description: 'What bash runs; it can have several lines.' },
      timeout: { type: 'number', description: 'Seconds before the command is stopped. Default 60, at most 600. Give more for downloads and builds.' },
    },
    required: ['command'],
  },
}

/** Keeps the start and the end, where the important part usually is. */
const shorten = (text) =>
  text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT / 2)}\n[... ${text.length - MAX_TEXT} characters skipped ...]\n${text.slice(-MAX_TEXT / 2)}`

const shellEnv = {
  ...process.env,
  DISPLAY: process.env.DESKTOP ?? ':1',
  ...(PROXY && {
    http_proxy: PROXY, https_proxy: PROXY, HTTP_PROXY: PROXY, HTTPS_PROXY: PROXY,
    no_proxy: 'localhost,127.0.0.1', NO_PROXY: 'localhost,127.0.0.1', NODE_USE_ENV_PROXY: '1',
  }),
}

/** @param {AbortSignal} [gone] the caller hung up, so nobody waits for the result any more */
function shell({ command, timeout }, gone) {
  return new Promise((resolve) => {
    const seconds = Math.min(Math.max(Number(timeout) || 60, 1), 600)
    const child = spawn('bash', ['-c', String(command)], { cwd: HOME, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: shellEnv })
    let text = ''
    let note
    const stop = (why) => {
      note ??= why
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        // Already finished.
      }
    }
    const add = (chunk) => (text.length < MAX_OUTPUT ? (text += chunk) : stop('stopped: too much output'))
    child.stdout.setEncoding('utf8').on('data', add)
    child.stderr.setEncoding('utf8').on('data', add)
    const timer = setTimeout(stop, seconds * 1000, `stopped after ${seconds} s`)
    const cancel = () => stop('stopped: the caller left')
    gone?.addEventListener('abort', cancel, { once: true })
    if (gone?.aborted) cancel()
    const finish = (last) => {
      clearTimeout(timer)
      gone?.removeEventListener('abort', cancel)
      resolve({ content: [{ type: 'text', text: `${shorten(text)}\n[${note ?? last}]`.trim() }], isError: (note ?? last) !== 'exit code 0' })
    }
    child.on('error', (error) => finish(error.message))
    // Not "close": a program left in the background may hold the output open.
    child.on('exit', (code) => setTimeout(finish, 50, `exit code ${code}`))
  })
}

const callers = new AsyncLocalStorage()
const screens = createScreens({ cdp: CDP })
const desktop = createDesktop({ env: shellEnv })
const handoffs = createHandoffs()
const opened = new Set()
const power = ON_DEMAND
  ? createPower({
      idle: Number(BROWSER_IDLE),
      start: () => startMachine({ env: shellEnv, home: HOME, cdp: CDP, proxy: PROXY, tabs: MAX_TABS }),
      onSleep: () => Promise.all([...opened].map((forget) => forget())),
    })
  : { wake: async () => {}, hold: () => () => {}, off: async () => {} }
let listed
const browsing = new Set()
const HUMAN_PATIENCE = 45_000
const human = {
  busy: 'The user is controlling this computer now, so browser tools are paused. Do not touch its screen or browser in any other way either. If your task needs the browser, tell the user that you are waiting until they give control back, and end your reply.',
  shell: 'The user is controlling the screen of this computer now. Commands still work, but do not touch the screen, the browser or the files they may be using.',
  back: 'The user controlled this computer since your last browser action and has given it back. Pages and tabs may have changed, so do not rely on earlier snapshots.',
}
const say = (result, text) => ({ ...result, content: [{ type: 'text', text }, ...result.content] })

/** One session per answer. The browser is shared and keeps running, so tabs and logins survive. */
async function openSession(place) {
  const screen = screens.open(place)
  let link
  let browser
  let starting
  const ready = () => (starting ??= (async () => {
    const [{ default: playwright }, { chromium }] = await Promise.all([import('@playwright/mcp'), import('playwright-core')])
    const connect = async () => {
      await link?.close().catch(() => {})
      link = await chromium.connectOverCDP(CDP, { noDefaults: true })
      return link.contexts()[0]
    }
    const [near, far] = InMemoryTransport.createLinkedPair()
    const driver = await playwright.createConnection({ browser: { cdpEndpoint: CDP }, outputDir: `${HOME}/browser-files`, capabilities: ['vision'] }, connect)
    const client = new Client({ name: 'computer', version: '1.0.0' })
    await driver.connect(far)
    await client.connect(near)
    browser = client
  })().catch((error) => {
    starting = undefined
    throw error
  }))
  const tools = await (listed ??= readFile(new URL('tools.json', import.meta.url), 'utf8').then(JSON.parse, async () => {
    await ready()
    return (await browser.listTools()).tools
  }))
  async function forget() {
    const old = [browser, link]
    browser = link = starting = tab = undefined
    for (const one of old) await one?.close().catch(() => {})
  }
  opened.add(forget)

  // Agents work at the same time, so each answer starts in a tab of its own. Older tabs stay for the next answer.
  let tab
  const tabs = (action, index) => browser.callTool({ name: 'browser_tabs', arguments: { action, index } })
  async function openTab() {
    const { content } = await tabs('list')
    if ((content[0]?.text?.match(/^- \d+:/gm) ?? []).length >= MAX_TABS) await tabs('close', 0)
    await tabs('new')
  }
  let turns = desktop.turns()
  const verification = createVerification({ held: () => handoffs.held(place) || desktop.held() })
  /** Tells the people watching which tab the agent is in. Only the driver knows, by the number on its list. */
  async function point(options) {
    try {
      const { content } = await tabs('list')
      const page = link.contexts()[0].pages()[content[0].text.match(/^- (\d+): \(current\)/m)[1]]
      const session = await page.context().newCDPSession(page)
      const { targetInfo } = await session.send('Target.getTargetInfo')
      await session.detach()
      const verdict = await verification.settle(page, options)
      screen.show(targetInfo.targetId, verdict?.shown)
      return verdict && { page, ...verdict }
    } catch {
      // Nothing is open, or the page is just closing. The work itself must not suffer from it.
    }
  }
  async function browse(params) {
    const message = (text) => ({ content: [{ type: 'text', text }] })
    const owner = place.chat && place.agent ? JSON.stringify([place.chat, place.agent]) : place
    if (browsing.has(owner)) return message('Wait for the current browser action to finish.')
    browsing.add(owner)
    const end = screen.begin(params.name, params.arguments)
    const letGo = power.hold()
    let done = false
    try {
      let result
      const signal = callers.getStore()
      if (!await desktop.free(HUMAN_PATIENCE, signal)) return message(human.busy)
      await power.wake()
      await ready()
      const before = desktop.turns()
      const changed = before !== turns
      turns = before
      if (params.name === takeover.name) {
        const current = tab && await point({ signal, wait: false })
        let status = await handoffs.start(place, current?.page, screen, signal)
        if (status === 'Expired' && desktop.turns() !== before && !signal?.aborted && !current.page.isClosed()) {
          if (!await desktop.free(HUMAN_PATIENCE, signal)) return message(human.busy)
          turns = desktop.turns()
          status = 'Returned'
        }
        if (status === 'Returned') {
          verification.returned(current.page)
          result = advise(message('Control returned. Read a fresh snapshot.'), await point({ signal }))
        } else result = message('No handoff completed. Stop and ask the user.')
      } else result = await act(params, signal)
      done = !result.isError
      return changed ? say(result, human.back) : result
    } finally {
      browsing.delete(owner)
      letGo()
      end(done)
    }
  }
  async function act(params, signal) {
    // Listing and choosing tabs means the agent wants an older one.
    if (params.name === 'browser_tabs') tab ??= Promise.resolve()
    await (tab ??= openTab())
    // Closing only lets go of the browser; coming back must not land in somebody else's tab.
    if (params.name === 'browser_close') tab = undefined
    const result = await browser.callTool(params, undefined, { timeout: 120_000 })
    if (params.name !== 'browser_close') {
      const verdict = await point({ signal, action: params })
      if (verdict?.state !== 'cleared') return advise(result, verdict)
      const fresh = await renew(params, result, verdict.page)
      const next = fresh ? 'Continue with the last result below.' : 'Call browser_snapshot before you continue.'
      return advise(fresh ?? result, { ...verdict, note: `${verdict.note} ${next}` })
    }
    return result
  }
  async function renew(params, result, page) {
    await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {})
    const again = ['browser_snapshot', 'browser_take_screenshot'].includes(params.name)
    const fresh = await browser.callTool(again ? params : { name: 'browser_snapshot', arguments: {} }, undefined, { timeout: 30_000 }).catch(() => {})
    if (!fresh || fresh.isError) return
    const replaced = again || ['browser_navigate', 'browser_navigate_back'].includes(params.name)
    return replaced ? fresh : { ...result, content: [...result.content, ...fresh.content] }
  }

  const server = new Server({ name: 'computer', version: '1.0.0' }, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [SHELL, ...tools, takeover] }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    if (params.name !== SHELL.name) return browse(params)
    const result = await shell(params.arguments ?? {}, callers.getStore())
    return desktop.held() ? say(result, human.shell) : result
  })
  async function close() {
    opened.delete(forget)
    await forget()
  }
  return { server, close }
}

const sessions = new Map()

/** Streams what happens on the agents' screens, one JSON object per line. */
async function show(watch, res) {
  const gone = new AbortController()
  const letGo = power.hold()
  res.on('close', () => {
    letGo()
    gone.abort()
  })
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
  for await (const event of watch(gone.signal)) {
    // The next picture is taken only when this one has left, so a slow connection gets fewer of them.
    if (!res.write(`${JSON.stringify(event)}\n`)) await once(res, 'drain', { signal: gone.signal }).catch(() => {})
  }
  res.end()
}

async function handle(req, res) {
  if (req.url === '/health') return res.writeHead(200).end('ok')
  const { pathname, searchParams } = new URL(req.url, 'http://computer')
  // Pages opened in the browser can reach this port too; only the Meldbot server uses this name and sends no Origin.
  if (!['/mcp', '/watch', '/control', '/desktop', '/file', '/script'].includes(pathname) || req.headers.host !== ALLOWED_HOST || req.headers.origin) return res.writeHead(403).end()
  const place = { chat: searchParams.get('chat') ?? '', agent: searchParams.get('agent') ?? undefined }
  if (pathname === '/control') {
    if (req.method !== 'POST') return res.writeHead(405).end()
    const ok = await handoffs.input(place, {
      token: req.headers['x-handoff'], action: searchParams.get('action'),
      x: Number(searchParams.get('x') ?? NaN), y: Number(searchParams.get('y') ?? NaN),
    })
    return res.writeHead(ok ? 204 : 409).end()
  }
  if (pathname === '/desktop') {
    if (req.method === 'GET') {
      await power.wake()
      return show(desktop.watch, res)
    }
    return req.method === 'POST' ? desktop.receive(req, res) : res.writeHead(405).end()
  }
  if (pathname === '/file') return req.method === 'GET' ? sendFile(searchParams.get('path'), res) : res.writeHead(405).end()
  if (pathname === '/script') return req.method === 'POST' ? sendScript(req, res, { cwd: HOME, env: shellEnv }) : res.writeHead(405).end()
  if (pathname === '/watch') return req.method === 'GET' ? show((gone) => screens.watch(place, gone), res) : res.writeHead(405).end()
  const id = req.headers['mcp-session-id']
  let session = sessions.get(id)
  if (id && !session) return res.writeHead(404).end()
  if (!session) {
    const { server, close } = await openSession(place)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: (id) => sessions.set(id, session),
    })
    session = { transport, busy: 0, used: 0 }
    transport.onclose = () => {
      sessions.delete(transport.sessionId)
      void close()
    }
    await server.connect(transport)
    // Anything but a proper greeting leaves no session behind.
    res.on('close', () => transport.sessionId || transport.close())
  }
  const gone = new AbortController()
  session.busy++
  res.on('close', () => {
    session.busy--
    session.used = Date.now()
    gone.abort()
  })
  await callers.run(gone.signal, () => session.transport.handleRequest(req, res))
}

setInterval(() => {
  for (const { transport, busy, used } of sessions.values()) if (!busy && Date.now() - used > IDLE) void transport.close()
}, 60_000).unref()

createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error)
    if (!res.headersSent) res.writeHead(500).end()
  })
}).listen(PORT, BIND)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => power.off().catch(console.error).finally(() => process.exit()))
