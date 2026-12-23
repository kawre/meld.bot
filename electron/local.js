// Ten komputer: interfejs z dist/ i wspólny serwer obsługiwane w procesie głównym, bez portu dostępnego z sieci.
import { app, net } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createAccounts } from '../providers/accounts.js'
import { CSP } from '../server/csp.js'
import { createHost, homeFolder } from '../server/host.js'
import { readLegacy } from '../server/legacy.js'
import { systemVault } from './vault.js'

const dist = path.join(import.meta.dirname, '../dist')

export function serveLocal() {
  const folder = homeFolder()
  const host = createHost({
    folder,
    vault: systemVault,
    // net.fetch korzysta z systemowych ustawień proxy i certyfikatów.
    fetch: (url, init) => net.fetch(url, init),
    accounts: (ask) => createAccounts({ folder, ask }),
    legacy: () => readLegacy(app.getPath('userData')),
  })
  app.on('will-quit', host.close)

  return {
    idle: host.idle,
    async handle(request) {
      const { pathname } = new URL(request.url)
      if (pathname.startsWith('/api/')) return host.handle(request)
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
    },
  }
}
