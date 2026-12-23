// Wspólne dla dostawców, którzy uruchamiają program zalogowany na konto użytkownika.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { ChatError } from '../core/ports.js'

/**
 * Nazwa komputera agentów wśród ich narzędzi (MCP). Po niej poznajemy te, które nie wymagają zgody.
 * Z tym komputerem agenci nie dostają poleceń na maszynie, na której działa Meldbot.
 */
export const COMPUTER = 'meldbot_computer'

/** Szuka programu za każdym razem od nowa, żeby świeżo zainstalowany działał bez restartu. */
export function findCommand(name, extra = []) {
  const file = process.platform === 'win32' ? `${name}.exe` : name
  const folders = [...(process.env.PATH ?? '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin'), ...extra]
  return folders.filter(Boolean).map((folder) => path.join(folder, file)).find((full) => existsSync(full)) ?? null
}

/** Folder programów użytkownika w Windows; gdzie indziej pusty. */
export const localApps = (...parts) => process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, ...parts)

/**
 * Program z kontem nie dostaje naszych zmiennych, bo jest wśród nich hasło serwera.
 * W kontenerze (MELDBOT_AGENT_HOME) działa też jako właściciel tego folderu, więc nie przeczyta bazy rozmów.
 */
function identity() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('MELDBOT_')))
  const home = process.env.MELDBOT_AGENT_HOME
  if (!home) return { env }
  const { uid, gid } = statSync(home)
  return { env: { ...env, HOME: home }, uid, gid }
}

/** Uruchamia program w osobnym, pustym folderze. */
export function run({ label, command, args, folder }) {
  const file = command()
  if (!file) throw new ChatError('missing', `Nie znaleziono programu, przez który działa ${label}.`)
  mkdirSync(folder, { recursive: true })
  const child = spawn(file, args, { cwd: folder, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], ...identity() })
  child.stdin.on('error', () => {})
  return child
}

/** Jedno polecenie: oddaje wszystko, co wypisało. Zawieszone kończymy, żeby nikt na nie nie czekał. */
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

/** Pytania zadane jedno po drugim dostają tę samą odpowiedź, żeby każde nie uruchamiało programu od nowa. */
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

/** Kończy program razem z poleceniami, które uruchomił. Windows sam zamyka tylko wskazany proces. */
export function killTree(child) {
  if (process.platform !== 'win32' || child.exitCode !== null || !child.pid) return void child.kill()
  const taskkill = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
  spawn(taskkill, ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill())
}

/** Bez polecenia, gdy do kont loguje się w aplikacji. */
export const signedOut = (label, login) =>
  new ChatError('setup', `${label}: brak logowania. ${login ? `Uruchom w terminalu: ${login}` : 'Zaloguj się w ustawieniach serwera, na liście kont.'}`)

/**
 * JSON-RPC przez stdin/stdout. Jeden proces, uruchamiany przy pierwszym użyciu i ponownie po awarii.
 * @param {object} options
 * @param {string} options.label
 * @param {() => string | null} options.command
 * @param {string[]} options.args
 * @param {string} options.folder
 * @param {(link: object) => Promise<unknown>} options.greet powitanie wymagane przez protokół
 * @param {(method: string, params: object) => void} options.onNotify
 * @param {(method: string, params: object) => Promise<object | undefined>} options.onRequest `undefined` to odmowa
 */
export function createConnection({ label, command, args, folder, greet, onNotify, onRequest }) {
  let current = null

  function start() {
    const child = run({ label, command, args, folder })
    const pending = new Map()
    const stopped = () => new ChatError('model', `${label} przestało działać. Ponów.`)
    const closed = Promise.withResolvers()
    let open = true
    let nextId = 0

    const send = (message) => open && child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
    const link = {
      notify: (method, params) => send({ method, params }),
      kill: () => child.kill(),
      /** Odrzucana, gdy proces się kończy. */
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
        onNotify(method, params)
      } else {
        const answer = await onRequest(method, params).catch(() => undefined)
        send(answer ? { id, result: answer } : { id, error: { code: -32601, message: 'Method not found' } })
      }
    })

    const ready = greet(link).then(() => link)
    return ready
  }

  return {
    get: async () => (current ??= start()),
    stop: () => void current?.then((link) => link.kill(), () => {}),
  }
}
