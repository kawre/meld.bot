// Shared by providers that run a program signed in to the user's account.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { ChatError } from '../core/ports.js'

/**
 * Name of the agents' computer among their tools (MCP). It tells us which ones need no permission.
 * With that computer, agents get no commands on the machine Meldbot runs on.
 */
export const COMPUTER = 'meldbot_computer'
/** Name of Meldbot's own tools: reading skills and messages between agents. They never need permission. */
export const TEAM = 'meldbot_team'

/** The computer's address with whose work it is, so that the user can watch the right tab. */
export function computerOf(address, { chat, agent, browser } = {}) {
  if (!chat || !agent) return address
  const url = new URL(address)
  url.search = new URLSearchParams({ chat, agent, ...(browser === false && { tools: 'shell' }) })
  return url.href
}

/** Looks for the program anew each time, so a freshly installed one works without a restart. */
export function findCommand(name, extra = []) {
  const file = process.platform === 'win32' ? `${name}.exe` : name
  const folders = [...(process.env.PATH ?? '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin'), ...extra]
  return folders.filter(Boolean).map((folder) => path.join(folder, file)).find((full) => existsSync(full)) ?? null
}

/** The user's programs folder on Windows; empty elsewhere. */
export const localApps = (...parts) => process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, ...parts)

/**
 * The account program does not get our variables, because the server password is among them.
 * In the container (MELDBOT_AGENT_HOME) it also runs as that folder's owner, so it cannot read the chat database.
 */
function identity() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('MELDBOT_')))
  const home = process.env.MELDBOT_AGENT_HOME
  if (!home) return { env }
  const { uid, gid } = statSync(home)
  return { env: { ...env, HOME: home }, uid, gid }
}

/** Runs the program in a separate, empty folder. `env` is for what must not be in `args`, which every program on the computer can read. */
export function run({ label, command, args, folder, env }) {
  const file = command()
  if (!file) throw new ChatError('missing', `The program ${label} works through was not found.`)
  mkdirSync(folder, { recursive: true })
  const who = identity()
  const child = spawn(file, args, { cwd: folder, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], ...who, env: { ...who.env, ...env } })
  child.stdin.on('error', () => {})
  return child
}

/** A single command: returns everything it printed. A hung one is killed, so that nobody waits for it. */
export async function output(options, patience = 9_000) {
  const child = run(options)
  child.on('error', () => {})
  child.stdin.end()
  const timer = setTimeout(killTree, patience, child)
  let text = ''
  try {
    for await (const chunk of child.stdout.setEncoding('utf8')) text += chunk
  } finally {
    clearTimeout(timer)
  }
  return text
}

/** Requests made one after another get the same answer, so that each does not start the program afresh. */
export function shared(ask, fresh = 10_000) {
  let last
  let until = 0
  return () => {
    if (Date.now() > until) {
      until = Infinity
      last = ask()
      last.then(() => (until = Date.now() + fresh), () => (until = 0))
    }
    return last
  }
}

/** Ends the program together with the commands it started. Windows itself closes only the given process. */
export function killTree(child) {
  if (process.platform !== 'win32' || child.exitCode !== null || !child.pid) return void child.kill()
  const taskkill = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
  spawn(taskkill, ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill())
}

/** No command when accounts are signed in to inside the app. */
export const signedOut = (label, login) =>
  new ChatError('setup', `${label}: not signed in. ${login ? `Run in a terminal: ${login}` : 'Sign in from the account list in the server settings.'}`)

/**
 * JSON-RPC over stdin/stdout. One process, started on first use and again after a crash.
 * @param {object} options
 * @param {string} options.label
 * @param {() => string | null} options.command
 * @param {string[]} options.args
 * @param {string} options.folder
 * @param {(link: object) => Promise<unknown>} options.greet the greeting required by the protocol
 * @param {(method: string, params: object) => void} options.onNotify
 * @param {(method: string, params: object) => Promise<object | undefined>} options.onRequest `undefined` is a refusal
 */
export function createConnection({ label, command, args, folder, greet, onNotify, onRequest }) {
  let current = null

  function start() {
    const child = run({ label, command, args, folder })
    const pending = new Map()
    const stopped = () => new ChatError('model', `${label} stopped working. Try again.`)
    const closed = Promise.withResolvers()
    let open = true
    let nextId = 0

    const send = (message) => open && child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
    const link = {
      notify: (method, params) => send({ method, params }),
      kill: () => child.kill(),
      /** Rejected when the process ends. */
      closed: closed.promise,
      call: (method, params) =>
        new Promise((resolve, reject) => {
          if (!open) return reject(stopped())
          const id = ++nextId
          pending.set(id, { resolve, reject })
          send({ id, method, params })
        }),
    }
    closed.promise.catch(() => {})

    const fail = () => {
      open = false
      if (current === ready) current = null
      for (const { reject } of pending.values()) reject(stopped())
      pending.clear()
      closed.reject(stopped())
    }
    child.on('error', fail)
    child.on('close', fail)

    createInterface({ input: child.stdout }).on('line', async (line) => {
      let message
      try {
        message = JSON.parse(line)
      } catch {
        return
      }
      const { id, method, params, result, error } = message
      if (method === undefined) {
        const waiting = pending.get(id)
        pending.delete(id)
        if (error) waiting?.reject(Object.assign(new ChatError('model', `${label}: ${error.message}`), { rpc: error.code }))
        else waiting?.resolve(result)
      } else if (id === undefined) {
        try {
          onNotify(method, params)
        } catch (error) {
          console.error(error)
        }
      } else {
        const answer = await onRequest(method, params).catch(() => undefined)
        send(answer ? { id, result: answer } : { id, error: { code: -32601, message: 'Method not found' } })
      }
    })

    const ready = greet(link).then(() => link, (error) => {
      if (current === ready) current = null
      child.kill()
      throw error
    })
    return ready
  }

  return {
    get: async () => (current ??= start()),
    stop: () => void current?.then((link) => link.kill(), () => {}),
  }
}
