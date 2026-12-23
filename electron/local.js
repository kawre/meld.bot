// Ten komputer: interfejs z dist/ i wspólny serwer obsługiwane w procesie głównym, bez portu dostępnego z sieci.
import { app, net } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { createAccounts } from '../providers/accounts.js'
import { createHost, homeFolder } from '../server/host.js'
import { readLegacy } from '../server/legacy.js'
import { servePage } from './pages.js'
import { systemVault } from './vault.js'

/** Czy Meldbot działał już na tym komputerze. */
export const hasData = () => existsSync(path.join(homeFolder(), 'meldbot.db')) || existsSync(path.join(app.getPath('userData'), 'uzytkownik.json'))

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
    handle: (request) => (new URL(request.url).pathname.startsWith('/api/') ? host.handle(request) : servePage(request, 'index.html')),
  }
}
