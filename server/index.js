// Meldbot on a server: files from dist/ and the API at one address, with one database for all devices.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { doorAt, guard, toMiddleware } from './api.js'
import { createBackend } from './backend.js'
import { readBuild } from './build.js'
import { serverOrigin } from './origin.js'
import { CSP } from './csp.js'
import { plainVault } from './settings.js'

const { env } = process
const root = path.join(import.meta.dirname, '..')
const dist = path.join(root, 'dist')
const password = env.MELDBOT_PASSWORD ?? ''
const port = Number(env.PORT || 5173)
const host = env.HOST || '127.0.0.1'

if (password.length < 12) {
  console.error('Set MELDBOT_PASSWORD (at least 12 characters) in the .env file. Without a password anyone could use your chats.')
  process.exit(1)
}

let backend
try {
  backend = createBackend({ folder: env.MELDBOT_DATA || path.join(root, 'data'), env, vault: plainVault, address: serverOrigin(env), build: () => readBuild(dist) })
} catch (error) {
  console.error(`Could not open the database: ${error.message}`)
  process.exit(1)
}
if (!backend.ready()) console.warn('No accounts. To use subscriptions on the server, set MELDBOT_ACCOUNTS=1 in .env.')

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}

const api = toMiddleware(guard(backend.api, { password, devices: backend.devices }), doorAt(env.MELDBOT_PUBLISHED))

async function serveFile(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
  try {
    const { pathname } = new URL(req.url, 'http://localhost')
    const file = path.join(dist, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
    if (!file.startsWith(dist + path.sep)) throw new Error()
    const info = await stat(file)
    if (!info.isFile()) throw new Error()
    res.writeHead(200, {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream',
      'content-length': info.size,
      // Files in assets/ have a hash in their name; the rest (sw.js included) must always be fresh.
      'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found')
  }
}

const server = createServer((req, res) => {
  res.setHeader('content-security-policy', CSP)
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('referrer-policy', 'no-referrer')
  void backend.returns(req, res, () => api(req, res, () => serveFile(req, res)))
})
server.listen(port, host, () => console.log(`Meldbot is running: ${serverOrigin(env) ?? `http://${host}:${port}`}`))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    backend.close()
    server.close(() => process.exit())
    server.closeAllConnections()
  })
}
