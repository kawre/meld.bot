// Runs local script steps of workflows directly, without spending model tokens.
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import os from 'node:os'
import { ChatError } from '../core/ports.js'
import { killTree } from '../providers/process.js'

const MAX_OUT = 64 * 1024
const MAX_ERR = 8 * 1024
const ERR_TEXT = 500

function identity() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('MELDBOT_')))
  const home = process.env.MELDBOT_AGENT_HOME
  if (!home) return { env }
  const { uid, gid } = statSync(home)
  return { env: { ...env, HOME: home }, uid, gid }
}

function commandFor(script) {
  if (process.platform !== 'win32') return { file: '/bin/sh', args: ['-c', script] }
  const wrapped = [
    '[Console]::InputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
    '$global:LASTEXITCODE = $null',
    script,
    'if ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }',
    'if (-not $?) { exit 1 }',
  ].join('\n')
  const encoded = Buffer.from(wrapped, 'utf16le').toString('base64')
  return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded] }
}

function collect(stream, limit) {
  const chunks = []
  let size = 0
  stream.on('data', (chunk) => {
    if (size >= limit) return
    const part = chunk.length > limit - size ? chunk.subarray(0, limit - size) : chunk
    chunks.push(part)
    size += part.length
  })
  return () => Buffer.concat(chunks).toString('utf8')
}

export function createScriptRunner({ cwd = process.env.MELDBOT_AGENT_HOME || os.homedir(), maxOut = MAX_OUT, maxErr = MAX_ERR } = {}) {
  return ({ command, input = '', env = {} }, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new Error('aborted'))
      const who = identity()
      const { file, args } = commandFor(command)
      const child = spawn(file, args, {
        cwd,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        ...who,
        env: { ...who.env, ...env },
      })
      const readOut = collect(child.stdout, maxOut)
      const readErr = collect(child.stderr, maxErr)
      let done = false
      const onAbort = () => killTree(child)
      const finish = (fn) => {
        if (done) return
        done = true
        signal?.removeEventListener('abort', onAbort)
        fn()
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      child.stdin.on('error', () => {})
      if (input) child.stdin.write(input, 'utf8')
      child.stdin.end()
      child.on('error', () => finish(() => reject(new ChatError('model', 'The script could not be started.'))))
      child.on('close', (code, sig) => finish(() => {
        if (signal?.aborted) return reject(new Error('aborted'))
        const out = readOut()
        const err = readErr()
        if (code !== 0) {
          const exit = code ?? sig ?? 1
          const detail = (err.trim() || out.trim()).slice(0, ERR_TEXT).replace(/[\ud800-\udbff]$/, '')
          return reject(new ChatError('model', detail ? `The script failed (exit ${exit}): ${detail}` : `The script failed (exit ${exit}).`))
        }
        resolve({ text: out.trimEnd() })
      }))
    })
}
