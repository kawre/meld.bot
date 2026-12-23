import { app, dialog } from 'electron'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

// A fixed and unusual port: chat history is tied to the address, and 5173 may be taken on your machine.
const LOCAL_PORT = 47173
export const REMOTE_URL = `http://localhost:${LOCAL_PORT}`

let tunnel = null
let quitting = false

function readConfig() {
  const file = path.join(import.meta.dirname, 'remote.json')
  const { ssh, port } = JSON.parse(readFileSync(file, 'utf8'))
  if (!ssh || ssh.startsWith('-') || ssh.includes('ADDRESS')) {
    throw new Error(`Enter the VPS address in the "ssh" field of the file:\n${file}`)
  }
  return { ssh, port }
}

function openTunnel({ ssh, port }) {
  const child = spawn(
    'ssh',
    [
      '-N',
      '-o', 'ExitOnForwardFailure=yes',
      '-o', 'ServerAliveInterval=15',
      '-L', `127.0.0.1:${LOCAL_PORT}:localhost:${port}`,
      ssh,
    ],
    { stdio: 'inherit' },
  )
  tunnel = child
  child.on('error', () => {})
  child.on('close', () => {
    if (tunnel === child) tunnel = null
  })
}

async function answers() {
  try {
    return (await fetch(REMOTE_URL.replace('localhost', '127.0.0.1'), { signal: AbortSignal.timeout(3000) })).ok
  } catch {
    return false
  }
}

async function tryConnect() {
  const config = readConfig()
  openTunnel(config)
  // A minute leaves time for a key passphrase or a host confirmation in the terminal.
  for (const end = Date.now() + 60_000; Date.now() < end; await wait(400)) {
    if (!tunnel) throw new Error(`The SSH connection to ${config.ssh} failed. The details are in the terminal.`)
    if (await answers()) return config
    // The tunnel is up, but nobody is listening on the other side.
  }
  tunnel?.kill()
  throw new Error(`Nothing responds on port ${config.port} of the VPS. Run there: npm start`)
}

/** Sets up the tunnel. Returns false when the user gave up. */
export async function connect() {
  for (;;) {
    try {
      keepAlive(await tryConnect())
      return true
    } catch (error) {
      if (quitting) return false
      const { response } = await dialog.showMessageBox({
        type: 'error',
        title: 'Meldbot',
        message: 'No connection to the VPS',
        detail: error.message,
        buttons: ['Reconnect', 'Close'],
        cancelId: 1,
      })
      if (response === 1) return false
    }
  }
}

/** After a network drop it restores the tunnel in the background, without touching the window. */
async function keepAlive(config) {
  while (!quitting) {
    await wait(2000)
    if (!tunnel && !quitting) openTunnel(config)
  }
}

app.on('will-quit', () => {
  quitting = true
  tunnel?.kill()
})
