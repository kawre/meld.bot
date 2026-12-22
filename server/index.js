// Serwer PWA: pliki z dist/ i API czatu pod jednym adresem.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { createChat } from '../core/chat.js'
import { createProviders } from '../providers/index.js'
import { createApi, toMiddleware } from './api.js'
import { CSP } from './csp.js'
import { createEnvSettings } from './env.js'

const { env } = process
const dist = path.join(import.meta.dirname, '../dist')
const password = env.MELDBOT_PASSWORD ?? ''
const port = Number(env.PORT || 5173)
const host = env.HOST || '127.0.0.1'

if (password.length < 12) {
  console.error('Ustaw MELDBOT_PASSWORD (co najmniej 12 znaków) w pliku .env. Bez hasła każdy mógłby korzystać z Twojego klucza.')
  process.exit(1)
}

const providers = createProviders()
const chat = createChat({ providers, settings: createEnvSettings(env, providers) })
if (!chat.status().ready) console.warn('Brak klucza do modelu w .env: aplikacja działa, ale model nie odpowie.')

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

const api = toMiddleware(createApi({ chat, password }))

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
      // Pliki w assets/ mają skrót w nazwie, reszta (w tym sw.js) musi być zawsze świeża.
      'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nie znaleziono')
  }
}

const server = createServer((req, res) => {
  res.setHeader('content-security-policy', CSP)
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('referrer-policy', 'no-referrer')
  void api(req, res, () => serveFile(req, res))
})
server.listen(port, host, () => console.log(`Meldbot działa: http://${host}:${port}`))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit())
    server.closeAllConnections()
  })
}
