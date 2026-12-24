// Runs a script step of a workflow here, on the agents' computer, for the Meldbot server.
import { spawn } from 'node:child_process'

const MAX_BODY = 4 * 1024 * 1024
/** Longer than the server waits in silence for the rest of an answer. */
const PULSE = 30_000

async function read(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    if ((size += chunk.length) > MAX_BODY) return undefined
    chunks.push(chunk)
  }
  try {
    const { command, input = '', env = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof command === 'string' && typeof input === 'string' && Object.values(env).every((value) => typeof value === 'string') ? { command, input, env } : undefined
  } catch {
    return undefined
  }
}

/** Keeps the beginning, as bytes, so that no character is torn between two parts. */
function collect(stream, limit) {
  const chunks = []
  let size = 0
  stream.on('data', (chunk) => {
    if (size < limit) chunks.push(chunk.subarray(0, limit - size))
    size += chunk.length
  })
  return () => new TextDecoder().decode(Buffer.concat(chunks), { stream: true })
}

/** Answers with JSON: how the script ended and what it printed. When the server hangs up, everything the script started ends. */
export async function sendScript(req, res, { cwd, env, maxOut = 128 * 1024, maxErr = 8 * 1024 }) {
  const task = await read(req)
  if (!task) return void res.writeHead(400).end()
  const child = spawn('bash', ['-c', task.command], { cwd, detached: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...env, ...task.env } })
  const stop = () => {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      // Already finished.
    }
  }
  const [out, err] = [collect(child.stdout, maxOut), collect(child.stderr, maxErr)]
  // The headers leave at once, and spaces before JSON mean nothing: both only show that the work goes on.
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).flushHeaders()
  const pulse = setInterval(() => res.write(' '), PULSE)
  res.on('close', () => {
    clearInterval(pulse)
    if (!res.writableFinished) stop()
  })
  if (res.destroyed) stop()
  child.stdin.on('error', () => {}).end(task.input)
  child.on('error', () => res.end(JSON.stringify({ failed: true })))
  // Not "close": a program left in the background may hold the output open.
  child.on('exit', (code, signal) => setTimeout(() => res.end(JSON.stringify({ code, signal, out: out(), err: err() })), 50))
}
