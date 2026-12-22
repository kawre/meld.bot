// Tryb lokalny: interfejs z dist/ i API czatu obsługiwane w procesie głównym, bez serwera.
import { app, net, protocol, safeStorage } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createApi, DEFAULTS } from '../server/api.js'
import { CSP } from '../server/csp.js'

const dist = path.join(import.meta.dirname, '../dist')

function openSettings() {
  const file = path.join(app.getPath('userData'), 'settings.json')
  let config = { apiKey: '', ...DEFAULTS }
  try {
    const { key, baseUrl, model } = JSON.parse(readFileSync(file, 'utf8'))
    config = { ...config, baseUrl, model }
    config.apiKey = safeStorage.decryptString(Buffer.from(key, 'base64'))
  } catch {
    // Pierwsze uruchomienie albo klucz zaszyfrowany na innym koncie: użytkownik poda go ponownie.
  }
  return {
    getConfig: () => config,
    saveConfig(next) {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('System nie udostępnia bezpiecznego magazynu haseł, więc klucza nie zapisano.')
      }
      const key = safeStorage.encryptString(next.apiKey).toString('base64')
      writeFileSync(`${file}.tmp`, JSON.stringify({ key, baseUrl: next.baseUrl, model: next.model }), { mode: 0o600 })
      renameSync(`${file}.tmp`, file)
      config = next
    },
  }
}

export function serveLocal() {
  // net.fetch korzysta z systemowych ustawień proxy i certyfikatów.
  const api = createApi({ ...openSettings(), fetch: (url, init) => net.fetch(url, init) })

  protocol.handle('app', async (request) => {
    const { host, pathname } = new URL(request.url)
    if (host !== 'meldbot') return new Response(null, { status: 404 })
    if (pathname.startsWith('/api/')) return api(request)
    try {
      const file = path.join(dist, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
      if (!file.startsWith(dist + path.sep)) return new Response(null, { status: 404 })
      const response = await net.fetch(pathToFileURL(file).href)
      const headers = new Headers(response.headers)
      headers.set('content-security-policy', CSP)
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}
