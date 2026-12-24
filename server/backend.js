// Assembles the shared server from the core, database and providers. Whoever runs it adds the doors (password, window, phone).
import { createAsks } from '../core/asks.js'
import { createChat, OWN_COMPUTER } from '../core/chat.js'
import { createHub } from '../core/hub.js'
import { createAccounts } from '../providers/accounts.js'
import { createFilter } from './addresses.js'
import { createApi } from './api.js'
import { createComputerShelf, createPictures } from './pictures.js'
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
  const pictures = createPictures({
    allow: createFilter(env?.MELDBOT_HOST_ADDRESSES?.split(/[\s,]+/).filter(Boolean)),
    // An address can carry text from the chat out. With a computer of their own agents can open any address anyway; without it the user decides.
    free: Boolean(computer),
    shelves: computer ? [createComputerShelf(computer)] : [],
  })
  const chat = createChat({ providers, tools, pictures, setting: computer ? OWN_COMPUTER : undefined, settings: createSettings({ store, providers, vault, env, legacy: legacy?.() }) })
  const hub = createHub({ chat, store, asks, pictures })
  return {
    hub,
    ready: () => chat.status().ready,
    api: createApi({
      hub, chat,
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
