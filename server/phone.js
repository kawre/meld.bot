// `npm run phone`: drzwi do wspólnego serwera dla telefonu w tej samej sieci i serwer Expo, a na koniec kod QR.
import { spawn } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import qr from 'qrcode-terminal'
import { createAccounts } from '../providers/accounts.js'
import { guard, toMiddleware } from './api.js'
import { createHost, homeFolder } from './host.js'
import { readLegacy } from './legacy.js'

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

const host = findHost()
if (!host) {
  console.error('Ten komputer nie jest w żadnej sieci. Połącz go z tym samym Wi-Fi co telefon.')
  process.exit(1)
}
const code = readCode()
const folder = homeFolder()
// Gdy okno Meldbota jest otwarte, serwer działa w nim, a tu tylko przekazujemy żądania.
const meldbot = createHost({ folder, env: process.env, accounts: (ask) => createAccounts({ folder, ask }), legacy: readLegacy })
const api = toMiddleware(guard(meldbot.handle, { password: code }))
const server = createServer((req, res) => void api(req, res, () => res.writeHead(404).end()))
server.on('error', ({ message }) => {
  console.error(`Nie udało się uruchomić serwera dla telefonu: ${message}`)
  stop(1)
})

let expo
function stop(status = 0) {
  meldbot.close()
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
