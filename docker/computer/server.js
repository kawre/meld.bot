// The agents' computer as MCP tools: a shell and a browser. Reached only through the gateway.
import { AsyncLocalStorage } from 'node:async_hooks'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import playwright from '@playwright/mcp'
import { chromium } from 'playwright-core'
import { sendFile } from './file.js'
import { createScreens } from './screens.js'
import { sendScript } from './script.js'
import { advise, createHandoffs, inspectPage, takeover } from './handoff.js'

const { HOME, PORT = 8931, PROXY = '', CDP = 'http://127.0.0.1:9222', ALLOWED_HOST = 'gateway:8931', BIND = '0.0.0.0' } = process.env
const MAX_TEXT = 20_000
const MAX_OUTPUT = 4_000_000
const IDLE = 30 * 60_000
const MAX_TABS = 12
const CHALLENGE_POLL_MS = 1_000
const CHALLENGE_WAIT_MS = 15_000
const CHALLENGE_CLICK_WAIT_MS = 6_000
const TURNSTILE_SELF_PASS_MS = 3_000
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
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
  DISPLAY: ':1',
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
const handoffs = createHandoffs()
const browsing = new Set()

/** One session per answer. The browser is shared and keeps running, so tabs and logins survive. */
async function openSession(place) {
  const [near, far] = InMemoryTransport.createLinkedPair()
  const screen = screens.open(place)
  let link
  const connect = async () => {
    await link?.close().catch(() => {})
    link = await chromium.connectOverCDP(CDP, { noDefaults: true })
    return link.contexts()[0]
  }
  const driver = await playwright.createConnection({ browser: { cdpEndpoint: CDP }, outputDir: `${HOME}/browser-files` }, connect)
  const browser = new Client({ name: 'computer', version: '1.0.0' })
  await driver.connect(far)
  await browser.connect(near)
  const { tools } = await browser.listTools()

  // Agents work at the same time, so each answer starts in a tab of its own. Older tabs stay for the next answer.
  let tab
  const tabs = (action, index) => browser.callTool({ name: 'browser_tabs', arguments: { action, index } })
  async function openTab() {
    const { content } = await tabs('list')
    if ((content[0]?.text?.match(/^- \d+:/gm) ?? []).length >= MAX_TABS) await tabs('close', 0)
    await tabs('new')
  }
  let check = { document: '', waitedMs: 0, clicked: false, afterTakeover: false }
  const stopped = (page, signal) => Boolean(signal?.aborted) || page.isClosed() || handoffs.held(place)
  /** Tells the people watching which tab the agent is in. Only the driver knows, by the number on its list. */
  async function point({ signal, manage = true } = {}) {
    try {
      const { content } = await tabs('list')
      const page = link.contexts()[0].pages()[content[0].text.match(/^- (\d+): \(current\)/m)[1]]
      const session = await page.context().newCDPSession(page)
      const { targetInfo } = await session.send('Target.getTargetInfo')
      await session.detach()
      const sync = (current) => {
        if (!current || current.document === check.document) return
        check = { document: current.document, waitedMs: 0, clicked: false, afterTakeover: false }
      }
      const refresh = async () => {
        const next = await inspectPage(page)
        if (next) sync(next)
        return next
      }
      let current = await refresh()
      if (!current) return
      let waited = false
      let checkingExpired = false
      const waitWhile = async (predicate, budget) => {
        const started = Date.now()
        while (current.detected && predicate(current.detected) && Date.now() - started < budget && !stopped(page, signal)) {
          waited = true
          await pause(Math.min(CHALLENGE_POLL_MS, budget - (Date.now() - started)))
          if (stopped(page, signal)) break
          const document = current.document
          current = await refresh()
          if (!current) return Date.now() - started
          if (current.document !== document) {
            sync(current)
            break
          }
        }
        return Date.now() - started
      }
      if (manage) {
        if (current.detected?.kind === 'non-interactive') {
          const budget = Math.max(0, CHALLENGE_WAIT_MS - check.waitedMs)
          const document = current.document
          const spent = await waitWhile((challenge) => challenge.kind === 'non-interactive', budget)
          if (current.document === document && check.document === document) check.waitedMs += spent
          if (current.detected?.kind === 'non-interactive' && CHALLENGE_WAIT_MS - check.waitedMs <= CHALLENGE_POLL_MS)
            checkingExpired = true
        }
        if (
          !current.detected &&
          waited
        ) {
          if (check.afterTakeover) check.afterTakeover = false
        } else if (
          current.detected?.vendor === 'turnstile' &&
          current.detected.checkbox &&
          !current.detected.puzzle &&
          !check.clicked &&
          !check.afterTakeover &&
          !stopped(page, signal)
        ) {
          const document = current.document
          await waitWhile((challenge) => challenge.vendor === 'turnstile' && !challenge.puzzle, TURNSTILE_SELF_PASS_MS)
          if (current.document === document) sync(current)
        }
        if (
          current.detected?.checkbox &&
          !current.detected.puzzle &&
          current.detected.kind !== 'block' &&
          !check.clicked &&
          !check.afterTakeover &&
          !stopped(page, signal)
        ) {
          check.clicked = true
          try {
            const { x, y } = current.detected.checkbox
            await page.mouse.move(Math.max(0, x - 24), Math.max(0, y + 4))
            await page.mouse.move(x, y)
            await page.mouse.click(x, y, { delay: 40 })
            await waitWhile((challenge) => challenge.kind !== 'block' && !challenge.puzzle, CHALLENGE_CLICK_WAIT_MS)
          } catch {}
        }
      }
      let state = current.state
      let note
      if (state === 'checking' && checkingExpired) state = 'needs-user'
      if (check.afterTakeover && state && state !== 'blocked') {
        state = 'blocked'
        note = 'after-takeover'
      } else if (state === 'needs-user' && check.clicked) note = 'click-failed'
      else if (!state && waited) state = 'cleared'
      if (!current.detected && state !== 'blocked' && check.afterTakeover) check.afterTakeover = false
      screen.show(targetInfo.targetId, state === 'cleared' ? undefined : state)
      return { page, state, note }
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
    let done = false
    try {
      let result
      const signal = callers.getStore()
      if (params.name === takeover.name) {
        const current = tab && await point({ signal, manage: false })
        const status = await handoffs.start(place, current?.page, screen, signal)
        if (status === 'Returned') {
          if (current?.state && current.state !== 'blocked') check.afterTakeover = true
          const after = await point({ signal, manage: false })
          result = advise(message('Control returned. Read a fresh snapshot.'), after?.state, after?.note)
        } else result = message('No handoff completed. Stop and ask the user.')
      } else result = await act(params, signal)
      done = !result.isError
      return result
    } finally {
      browsing.delete(owner)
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
      const current = await point({ signal })
      return advise(result, current?.state, current?.note)
    }
    return result
  }

  const server = new Server({ name: 'computer', version: '1.0.0' }, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [SHELL, ...tools, takeover] }))
  server.setRequestHandler(CallToolRequestSchema, ({ params }) =>
    params.name === SHELL.name ? shell(params.arguments ?? {}, callers.getStore()) : browse(params))
  async function close() {
    await browser.close().catch(() => {})
    await link?.close().catch(() => {})
  }
  return { server, close }
}

const sessions = new Map()

/** Streams what happens on the agents' screens, one JSON object per line. */
async function show(place, res) {
  const gone = new AbortController()
  res.on('close', () => gone.abort())
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
  for await (const event of screens.watch(place, gone.signal)) {
    // The next picture is taken only when this one has left, so a slow connection gets fewer of them.
    if (!res.write(`${JSON.stringify(event)}\n`)) await once(res, 'drain', { signal: gone.signal }).catch(() => {})
  }
  res.end()
}

async function handle(req, res) {
  if (req.url === '/health') return res.writeHead(200).end('ok')
  const { pathname, searchParams } = new URL(req.url, 'http://computer')
  // Pages opened in the browser can reach this port too; only the Meldbot server uses this name and sends no Origin.
  if (!['/mcp', '/watch', '/control', '/file', '/script'].includes(pathname) || req.headers.host !== ALLOWED_HOST || req.headers.origin) return res.writeHead(403).end()
  const place = { chat: searchParams.get('chat') ?? '', agent: searchParams.get('agent') ?? undefined }
  if (pathname === '/control') {
    if (req.method !== 'POST') return res.writeHead(405).end()
    const ok = await handoffs.input(place, {
      token: req.headers['x-handoff'], action: searchParams.get('action'),
      x: Number(searchParams.get('x') ?? NaN), y: Number(searchParams.get('y') ?? NaN),
    })
    return res.writeHead(ok ? 204 : 409).end()
  }
  if (pathname === '/file') return req.method === 'GET' ? sendFile(searchParams.get('path'), res) : res.writeHead(405).end()
  if (pathname === '/script') return req.method === 'POST' ? sendScript(req, res, { cwd: HOME, env: shellEnv }) : res.writeHead(405).end()
  if (pathname === '/watch') return req.method === 'GET' ? show(place, res) : res.writeHead(405).end()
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
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit())
