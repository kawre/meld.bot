// Assembles the shared server from the core, database and providers. Whoever runs it adds the doors (password, window, phone).
import { createAsks } from '../core/asks.js'
import { createChat, OWN_COMPUTER } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createPapers } from '../core/papers.js'
import { createAccounts } from '../providers/accounts.js'
import { createApi } from './api.js'
import { createPdfReader } from './pdf.js'
import { createSettings } from './settings.js'
import { openStore } from './store.js'
import { createTools } from './tools.js'
import { createUpdates } from './updates.js'
import { createViewer } from './viewer.js'

/**
 * @param {object} options
 * @param {string} options.folder the database folder
 * @param {(ask: import('../providers/consent.js').Ask) => import('../core/ports.js').Provider[]} [options.accounts]
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {Record<string, string | undefined>} [options.env]
 * @param {() => object | undefined} [options.legacy]
 */
export function createBackend({ folder, accounts, vault, env, legacy }) {
  const store = openStore(folder)
  const asks = createAsks()
  const computer = env?.MELDBOT_COMPUTER
  const providers = accounts
    ? accounts(asks.ask)
    : env?.MELDBOT_ACCOUNTS === '1' ? createAccounts({
        folder: env.MELDBOT_AGENT_WORK || folder, ask: asks.ask, computer, programs: env.MELDBOT_PROGRAMS,
      }) : []
  const tools = createTools()
  const papers = createPapers({ store, reader: createPdfReader() })
  const chat = createChat({ providers, tools, papers, setting: computer ? OWN_COMPUTER : undefined, settings: createSettings({ store, providers, vault, env, legacy: legacy?.() }) })
  const hub = createHub({ chat, store, asks, papers })
  return {
    hub,
    ready: () => chat.status().ready,
    api: createApi({
      hub, chat, papers,
      view: computer ? createViewer({ address: computer }) : undefined,
      updates: env?.MELDBOT_UPDATES ? createUpdates({ folder, status: env.MELDBOT_UPDATES }) : undefined,
    }),
    close() {
      hub.close()
      tools.close()
      providers.forEach((account) => account.stop?.())
    },
  }
}
