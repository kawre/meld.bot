// Runs script steps of workflows directly, without spending model tokens.
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import os from 'node:os'
import { ChatError } from '../core/ports.js'
import { killTree } from '../providers/process.js'

/** More than a step keeps, so that a cut is always noticed and mentioned there. */
const MAX_OUT = 128 * 1024
const MAX_ERR = 8 * 1024
const ERR_TEXT = 500
const windows = process.platform === 'win32'

export function shellOf(computer) {
  if (computer) return 'bash on Linux, with curl, jq and Python 3'
  return windows ? 'Windows PowerShell 5.1' : '/bin/sh'
}

function identity() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('MELDBOT_')))
  const home = process.env.MELDBOT_AGENT_HOME
  if (!home) return { env }
  const { uid, gid } = statSync(home)
  return { env: { ...env, HOME: home }, uid, gid }
}

function commandFor(script) {
  if (!windows) return { file: '/bin/sh', args: ['-c', script] }
  // As in other shells, a script ends the way its last command did.
  const wrapped = [
    '[Console]::InputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
    "$ProgressPreference = 'SilentlyContinue'",
    '$global:LASTEXITCODE = $null',
    script,
    '$meldbotOk = $?',
    'if ($meldbotOk) { exit 0 }',
    'if ($LASTEXITCODE) { exit $LASTEXITCODE }',
    'exit 1',
  ].join('\n')
  const encoded = Buffer.from(wrapped, 'utf16le').toString('base64')
  return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded] }
}

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }
/** PowerShell writes its errors as XML when a program reads them. The end may be cut off. */
function readErrors(text) {
  const at = text.indexOf('#< CLIXML')
  if (at < 0) return text
  const lines = text.slice(at).matchAll(/<S S="Error">([^<]*)/g)
  const errors = [...lines].map(([, line]) => line
    .replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ENTITIES[name])
    .replace(/_x([0-9A-F]{4})_/g, (_, code) => String.fromCharCode(parseInt(code, 16)))).join('')
  return `${text.slice(0, at)}${errors}`.replaceAll('\r\n', '\n')
}

function collect(stream, limit) {
  const chunks = []
  let size = 0
  stream.on('data', (chunk) => {
    if (size < limit) chunks.push(chunk.subarray(0, limit - size))
    size += chunk.length
  })
  return () => new TextDecoder().decode(Buffer.concat(chunks), { stream: true })
}

/** Ends the script together with what it started. */
function stop(child) {
  if (windows || !child.pid) return killTree(child)
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    // Already finished.
  }
}

/** On the computer Meldbot runs on. */
const runHere = ({ cwd, maxOut, maxErr }) => ({ command, program, input, env }, signal) =>
  new Promise((resolve, reject) => {
    const who = identity()
    const { file, args } = program ? { file: program[0], args: program.slice(1) } : commandFor(command)
    const child = spawn(file, args, { cwd, windowsHide: true, detached: !windows, stdio: ['pipe', 'pipe', 'pipe'], ...who, env: { ...who.env, ...env } })
    const [out, err] = [collect(child.stdout, maxOut), collect(child.stderr, maxErr)]
    const abort = () => stop(child)
    signal?.addEventListener('abort', abort, { once: true })
    child.on('close', () => signal?.removeEventListener('abort', abort))
    child.stdin.on('error', () => {}).end(input, 'utf8')
    child.on('error', () => reject(new ChatError('model', 'The script could not be started.')))
    child.on('close', (code, killed) => resolve({ code, signal: killed, out: out(), err: windows ? readErrors(err()) : err() }))
  })

/**
 * On the agents' separate computer. The server has the sign-ins of the accounts next to it, so with that computer
 * nothing agents had a hand in runs here.
 */
const runThere = (computer, fetch) => async (task, signal) => {
  const response = await fetch(new URL('/script', computer), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(task), redirect: 'error', signal,
  }).catch(() => {
    throw new ChatError('model', "The agents' computer is not responding. Try again in a moment.")
  })
  if (!response.ok) {
    await response.body?.cancel()
    // It refuses addresses it does not know.
    throw new ChatError('model', response.status === 403 ? "The agents' computer is older than Meldbot and cannot run scripts yet. Update the whole server." : 'The script could not be started.')
  }
  const ended = await response.json().catch(() => {
    throw new ChatError('model', "The agents' computer stopped responding during this script.")
  })
  if (ended.failed) throw new ChatError('model', 'The script could not be started.')
  return ended
}

/**
 * @param {object} [options]
 * @param {string} [options.computer] address of the agents' separate computer, if they have one
 */
export function createScriptRunner({ computer, cwd = process.env.MELDBOT_AGENT_HOME || os.homedir(), maxOut = MAX_OUT, maxErr = MAX_ERR, fetch = globalThis.fetch } = {}) {
  const run = computer ? runThere(computer, fetch) : runHere({ cwd, maxOut, maxErr })
  return async ({ command, program, input = '', env = {} }, signal) => {
    if (signal?.aborted) throw new Error('aborted')
    // No system lets a zero character into a variable.
    const safe = Object.fromEntries(Object.entries(env).map(([name, value]) => [name, String(value).replaceAll('\0', '')]))
    const { code, signal: killed, out, err } = await run({ command, ...(program && { program }), input, env: safe }, signal).catch((error) => {
      throw signal?.aborted ? new Error('aborted') : error
    })
    if (signal?.aborted) throw new Error('aborted')
    if (code === 0) return { text: out.trimEnd() }
    const exit = code ?? killed ?? 1
    const detail = (err.trim() || out.trim()).slice(0, ERR_TEXT).replace(/[\ud800-\udbff]$/, '')
    throw new ChatError('model', detail ? `The script failed (exit ${exit}): ${detail}` : `The script failed (exit ${exit}).`)
  }
}
