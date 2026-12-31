// Assembles the shared server from the core, database and providers. Whoever runs it adds the doors (password, window, phone).
import { createAdapters } from '../core/adapters.js'
import { createApps } from '../core/apps.js'
import { createAsks } from '../core/asks.js'
import { createChat } from '../core/chat.js'
import { createControl, reach } from '../core/control.js'
import { createFiles } from '../core/files.js'
import { createFlows } from '../core/flows.js'
import { createFlowTools } from '../core/flow-tools.js'
import { createHub } from '../core/hub.js'
import { createMemory } from '../core/memory.js'
import { createLocked, MAX_LOCKED } from '../core/locked.js'
import { createPapers } from '../core/papers.js'
import { createRecall } from '../core/recall.js'
import { createScheduler } from '../core/scheduler.js'
import { createUnion } from '../core/unite.js'
import app from '../package.json' with { type: 'json' }
import { createAccounts } from '../providers/accounts.js'
import { openAdapters } from './adapters.js'
import { serverOrigin } from './origin.js'
import { createFilter } from './addresses.js'
import { createApi } from './api.js'
import { createDevices } from './devices.js'
import { openDictation } from './dictation.js'
import { openSpeech } from './speech.js'
import { openShelf } from './files.js'
import { openMedia, parseMaxBytes } from './media.js'
import { createPdfReader } from './pdf.js'
import { createComputerShelf, createDisk, createDownload, createPictures, LOCKED_FILE } from './pictures.js'
import { createPush } from './push.js'
import { createReturns } from './returns.js'
import { createSettings } from './settings.js'
import { createPipeline } from './pipeline.js'
import { openStore } from './store.js'
import { createTools } from './tools.js'
import { createUpdates } from './updates.js'
import { openTokens } from './vault.js'
import { createViewer } from './viewer.js'
import { createUnzip } from './zip.js'

/**
 * @param {object} options
 * @param {string} options.folder the database folder
 * @param {(ask: import('../providers/consent.js').Ask) => import('../core/ports.js').Provider[]} [options.accounts]
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {Record<string, string | undefined>} [options.env]
 * @param {() => object | undefined} [options.legacy]
 */
export function createBackend({ folder, accounts, vault, env, legacy, address, build }) {
  const store = openStore(folder)
  const asks = createAsks()
  /** What an agent wants to do may contain a token it was given. */
  const ask = (tool, signal) => asks.ask(chat.hide(tool), signal)
  const computer = env?.MELDBOT_COMPUTER
  const providers = accounts
    ? accounts(ask)
    : env?.MELDBOT_ACCOUNTS === '1' ? createAccounts({
        folder: env.MELDBOT_AGENT_WORK || folder, ask, computer, programs: env.MELDBOT_PROGRAMS,
      }) : []
  const tools = createTools()
  const reader = createPdfReader()
  const papers = createPapers({ store, reader })
  const media = openMedia({ folder, store, maxBytes: parseMaxBytes(env?.MELDBOT_IMAGES_MAX_BYTES) })
  // Without a system vault the key lies next to the files, so agents' programs must run as another user (or the owner accepts the risk).
  const apart = vault?.kind !== 'plain' || env?.MELDBOT_AGENT_HOME || env?.MELDBOT_PLAIN_FILES === '1'
  const shelf = openShelf({ folder, store, vault: apart ? vault : undefined })
  const files = createFiles({ shelf, agents: () => chat.agents() })
  const allow = createFilter(env?.MELDBOT_HOST_ADDRESSES?.split(/[\s,]+/).filter(Boolean))
  const pictures = createPictures({
    allow,
    // An address can carry text from the chat out. With a computer of their own agents can open any address anyway; without it the user decides.
    free: Boolean(computer),
    shelves: [
      ...(computer ? [createComputerShelf(computer)] : []),
      ...(files.state() === 'on' ? [{ about: 'the name of one of your own files', open: async (agent, name) => files.call(agent, 'read_file', { name }).image?.data }] : []),
    ],
  })
  const vaulted = openTokens({ folder, vault, env })
  const locked = createLocked({
    reader, unzip: createUnzip({ limit: MAX_LOCKED }), load: createDownload({ allow, patience: 60_000 }, LOCKED_FILE),
    shelves: computer ? [createComputerShelf(computer, undefined, LOCKED_FILE)] : vaulted.place === 'here' ? [createDisk(LOCKED_FILE)] : [],
  })
  const updates = env?.MELDBOT_UPDATES ? createUpdates({ folder, status: env.MELDBOT_UPDATES }) : undefined
  // Only names, and a vault that is down must not hide the other settings.
  const connected = async () => vaulted.apps && await Promise.resolve(vaulted.apps.names()).catch(() => undefined)
  const facts = async () => ({ apps: await connected(), version: app.version, updates: Boolean(updates?.available()), code: Boolean(env?.MELDBOT_PASSWORD), computer: Boolean(computer), vault: vaulted.place, files: files.state() === 'on', dictation: dictation.ready(), speech: speech.ready() })
  const control = createControl({ app: () => reach({ chat, hub, facts }), ask })
  const flows = createFlows({ store, chat: () => chat, pipeline: createPipeline({ computer }) })
  const schedules = createScheduler({ store, jobs: { workflow: flows.job } })
  const flowTools = createFlowTools({ flows: () => flows, hub: () => hub, store, schedules, status: () => chat.status(), reach: () => chat.reach(), ask })
  const links = openAdapters({ store, vault })
  const dictation = openDictation({ store, vault, env })
  const speech = openSpeech({ store, vault, dictation })
  const adapters = createAdapters({ adapters: links, ask, hub: () => hub, store, files, papers, media, address })
  const recall = createRecall({ store, chat: () => chat, read: (id) => hub.look(id), chats: () => hub.titles(), papers })
  const settings = createSettings({ store, providers, vault, env, legacy: legacy?.() })
  const chat = createChat({ ask, providers, recall, tools, papers, files, tokens: vaulted.tokens, locked, connected: vaulted.apps && createApps({ apps: vaulted.apps, ask }), adapters, control, flows: flowTools, pictures, contained: Boolean(computer), settings })
  const memory = createMemory({ store, chat: () => chat, files })
  const union = createUnion({ store, settings, shelf, memory, tokens: vaulted.tokens, apps: vaulted.apps, adapters: links })
  void union.begin()
  const hub = createHub({ chat, store, asks, papers, media, files, pictures, flows, flowTools, schedules, adapters, memory, recall })
  const devices = createDevices(store)
  const push = createPush({ store, isKnown: devices.has, allow })
  hub.subscribe((event) => event?.notice && void push.send(event.notice))
  return {
    hub,
    devices,
    returns: createReturns(adapters),
    ready: () => chat.status().ready,
    api: createApi({
      hub, chat, memory, papers, media, files, vaulted, flows, schedules, devices, adapters: vault && links, dictation, speech, push,
      serverUrl: serverOrigin(env ?? {}),
      serverName: env?.MELDBOT_NAME || undefined,
      view: computer ? createViewer({ address: computer }) : undefined,
      updates,
      build,
      modes: !computer,
    }),
    close() {
      union.close()
      adapters.close()
      hub.close()
      tools.close()
      providers.forEach((account) => account.stop?.())
    },
  }
}
