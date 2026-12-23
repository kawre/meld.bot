// Składa wspólny serwer z rdzenia, bazy i dostawców. Drzwi do niego (hasło, okno, telefon) dodaje ten, kto go uruchamia.
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createProviders } from '../providers/index.js'
import { createApi } from './api.js'
import { createSettings } from './settings.js'
import { openStore } from './store.js'

/**
 * @param {object} options
 * @param {string} options.folder folder z bazą
 * @param {(ask: import('../providers/consent.js').Ask) => import('../core/ports.js').Provider[]} [options.accounts]
 * @param {typeof globalThis.fetch} [options.fetch]
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {Record<string, string | undefined>} [options.env]
 * @param {() => object | undefined} [options.legacy]
 */
export function createBackend({ folder, accounts = () => [], fetch, vault, env, legacy }) {
  const store = openStore(folder)
  const asks = createAsks()
  const own = accounts(asks.ask)
  const providers = [...createProviders({ fetch }), ...own]
  const chat = createChat({ providers, settings: createSettings({ store, providers, vault, env, legacy: legacy?.() }) })
  const hub = createHub({ chat, store, asks })
  return {
    hub,
    ready: () => chat.status().ready,
    api: createApi({ hub, chat }),
    close() {
      hub.close()
      own.forEach((account) => account.stop?.())
    },
  }
}
