import { app, dialog } from 'electron'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

// Stały i nietypowy port: historia rozmów jest przypisana do adresu, a 5173 może być u Ciebie zajęty.
const LOCAL_PORT = 47173
export const REMOTE_URL = `http://localhost:${LOCAL_PORT}`

let tunnel = null
let quitting = false

function readConfig() {
  const file = path.join(import.meta.dirname, 'remote.json')
  const { ssh, port } = JSON.parse(readFileSync(file, 'utf8'))
  if (!ssh || ssh.startsWith('-') || ssh.includes('ADRES')) {
    throw new Error(`Wpisz adres VPS-a w polu "ssh" w pliku:\n${file}`)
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
  // Minuta zostawia czas na hasło klucza albo potwierdzenie hosta w terminalu.
  for (const end = Date.now() + 60_000; Date.now() < end; await wait(400)) {
    if (!tunnel) throw new Error(`Połączenie SSH z ${config.ssh} nie powiodło się. Szczegóły są w terminalu.`)
    if (await answers()) return config
    // Tunel stoi, ale po drugiej stronie nikt nie słucha.
  }
  tunnel?.kill()
  throw new Error(`Na VPS-ie nic nie odpowiada na porcie ${config.port}. Uruchom tam: npm start`)
}

/** Zestawia tunel. Zwraca false, gdy użytkownik zrezygnował. */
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
        message: 'Brak połączenia z VPS-em',
        detail: error.message,
        buttons: ['Połącz ponownie', 'Zamknij'],
        cancelId: 1,
      })
      if (response === 1) return false
    }
  }
}

/** Po zerwaniu sieci wznawia tunel w tle, bez ruszania okna. */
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
