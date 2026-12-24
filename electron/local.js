// This computer: the interface from dist/ and the shared server handled in the main process, with no port open to the network.
import { app, net } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { createAccounts } from '../providers/accounts.js'
import { createHost, homeFolder } from '../server/host.js'
import { readLegacy } from '../server/legacy.js'
import { userFile } from './files.js'
import { servePage } from './pages.js'
import { systemVault } from './vault.js'

/** Whether Meldbot has run on this computer before. */
export const hasData = () => existsSync(path.join(homeFolder(), 'meldbot.db')) || existsSync(userFile('user.json'))

export function serveLocal() {
  const folder = homeFolder()
  const host = createHost({
    folder,
    vault: systemVault,
    // net.fetch uses the system proxy and certificate settings.
    fetch: (url, init) => net.fetch(url, init),
    accounts: (ask) => createAccounts({ folder, ask }),
    legacy: () => readLegacy(app.getPath('userData')),
  })
  app.on('will-quit', host.close)

  return {
    idle: host.idle,
    api: host.handle,
    handle: (request) => (new URL(request.url).pathname.startsWith('/api/') ? host.handle(request) : servePage(request, 'index.html')),
  }
}
