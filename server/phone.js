// `npm run phone`: API z Twoimi kontami dla telefonu w tej samej sieci i serwer Expo, a na koniec kod QR.
import { spawn } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import qr from 'qrcode-terminal'
import { createChat } from '../core/chat.js'
import { createAntigravity } from '../providers/antigravity.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createClaude } from '../providers/claude.js'
import { createProviders } from '../providers/index.js'
import { createApi, toMiddleware } from './api.js'
import { createEnvSettings } from './env.js'

const API_PORT = 5190
const EXPO_PORT = 8081
const root = path.join(import.meta.dirname, '..')
const home = path.join(os.homedir(), '.meldbot-phone')
mkdirSync(home, { recursive: true })

/** Losowy kod parowania. Zostaje między uruchomieniami, żeby telefon nie pytał za każdym razem. */
function readCode() {
  const file = path.join(home, 'code.txt')
  if (existsSync(file)) return readFileSync(file, 'utf8').trim()
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789'
  const code = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join('')).join('-')
  writeFileSync(file, code, { mode: 0o600 })
  return code
}

/** Adres komputera w domowej sieci; VPN i maszyny wirtualne telefon zwykle nie widzi. */
function findHost() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    list.filter(({ family, internal }) => family === 'IPv4' && !internal).map(({ address }) => ({ name, address })))
  const isHome = ({ name, address }) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(address) && !/vethernet|wsl|virtual|vmware|docker/i.test(name)
  return process.env.MELDBOT_HOST || (all.find(isHome) ?? all[0])?.address
}

/** Agenci i ich konta z aplikacji na komputerze. Zaszyfrowanych kluczy nie czytamy. */
function desktopSettings() {
  const folder = { win32: process.env.APPDATA, darwin: path.join(os.homedir(), 'Library', 'Application Support') }[process.platform]
  try {
    const { provider, agents } = JSON.parse(readFileSync(path.join(folder ?? path.join(os.homedir(), '.config'), 'Meldbot', 'settings.json'), 'utf8'))
    return { provider, agents }
  } catch {
    return { provider: 'claude' }
  }
}

const host = findHost()
if (!host) {
  console.error('Ten komputer nie jest w żadnej sieci. Połącz go z tym samym Wi-Fi co telefon.')
  process.exit(1)
}
const code = readCode()
// Telefon nie ma okna zgody, a jego sieć nie jest szyfrowana, więc na każde polecenie odpowiadamy odmową.
const ask = async () => false
const accounts = [
  createClaude({ folder: path.join(home, 'claude'), ask }),
  createChatGPT({ folder: path.join(home, 'chatgpt'), ask }),
  createAntigravity({ folder: path.join(home, 'antigravity'), ask }),
]
const providers = [...accounts, ...createProviders()]
const env = createEnvSettings(process.env, providers)
const chat = createChat({
  providers,
  settings: { load: () => ({ ...env.load(), ...desktopSettings() }) },
  setting: 'Użytkownik pisze z telefonu. Uruchamianie poleceń i zmiany w plikach są tu wyłączone; gdy o nie prosi, powiedz, że zrobisz to w aplikacji na komputerze.',
})

const api = toMiddleware(createApi({ chat, password: code }))
const server = createServer((req, res) => void api(req, res, () => res.writeHead(404).end()))
server.on('error', ({ message }) => {
  console.error(`Nie udało się uruchomić serwera dla telefonu: ${message}`)
  stop(1)
})

let expo
function stop(status = 0) {
  accounts.forEach((account) => account.stop?.())
  expo?.kill()
  process.exit(status)
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())

server.listen(API_PORT, host, () => {
  const link = `exp://${host}:${EXPO_PORT}/--/?code=${code}`
  const cli = path.join(root, 'mobile/node_modules/expo/bin/cli')
  if (!existsSync(cli)) {
    console.error('Najpierw zainstaluj aplikację mobilną: npm install --prefix mobile')
    return stop(1)
  }
  expo = spawn(process.execPath, [cli, 'start', '--port', String(EXPO_PORT)], {
    cwd: path.join(root, 'mobile'),
    env: { ...process.env, REACT_NATIVE_PACKAGER_HOSTNAME: host },
    // Expo pokazałoby własny kod QR, bez parowania.
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  expo.on('exit', (status) => stop(status ?? 0))
  qr.generate(link, { small: true }, (image) => {
    console.log(`\nZeskanuj telefonem w tej samej sieci Wi-Fi (iPhone: Aparat, Android: Expo Go):\n\n${image}\n${link}\nKod do wpisania ręcznie: ${code}\n`)
  })
})
