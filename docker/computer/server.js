// The agents' computer as MCP tools: a shell and a browser. Reached only through the gateway.
import { AsyncLocalStorage } from 'node:async_hooks'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import playwright from '@playwright/mcp'

const { HOME, PORT = 8931, PROXY = '', CDP = 'http://127.0.0.1:9222', ALLOWED_HOST = 'gateway:8931', BIND = '0.0.0.0' } = process.env
const MAX_TEXT = 20_000
const MAX_OUTPUT = 4_000_000
const IDLE = 30 * 60_000
const MAX_TABS = 12
const SHELL = {
  name: 'shell',
  description:
    'Runs a bash command on your own computer (Debian, no root). Files in the home folder stay between answers. Internet works over HTTP and HTTPS. To keep a program running after the call: setsid nohup ... >log 2>&1 &',
  inputSchema: {
    type: 'object',
    properties: {
      command: { type: 'string' },
      timeout: { type: 'number', description: 'Seconds before the command is stopped. Default 60, at most 600.' },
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

/** One session per answer. The browser is shared and keeps running, so tabs and logins survive. */
async function openSession() {
  const [near, far] = InMemoryTransport.createLinkedPair()
  const driver = await playwright.createConnection({ browser: { cdpEndpoint: CDP }, outputDir: `${HOME}/browser-files` })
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
  async function browse(params) {
    // Listing and choosing tabs means the agent wants an older one.
    if (params.name === 'browser_tabs') tab ??= Promise.resolve()
    await (tab ??= openTab())
    // Closing only lets go of the browser; coming back must not land in somebody else's tab.
    if (params.name === 'browser_close') tab = undefined
    return browser.callTool(params, undefined, { timeout: 120_000 })
  }

  const server = new Server({ name: 'computer', version: '1.0.0' }, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [SHELL, ...tools] }))
  server.setRequestHandler(CallToolRequestSchema, ({ params }) =>
    params.name === SHELL.name ? shell(params.arguments ?? {}, callers.getStore()) : browse(params))
  return { server, close: () => browser.close().catch(() => {}) }
}

const sessions = new Map()

async function handle(req, res) {
  if (req.url === '/health') return res.writeHead(200).end('ok')
  // Pages opened in the browser can reach this port too; only the Meldbot server uses this name and sends no Origin.
  if (req.url !== '/mcp' || req.headers.host !== ALLOWED_HOST || req.headers.origin) return res.writeHead(403).end()
  const id = req.headers['mcp-session-id']
  let session = sessions.get(id)
  if (id && !session) return res.writeHead(404).end()
  if (!session) {
    const { server, close } = await openSession()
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
