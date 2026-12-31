// The way to the vault with private tokens: a separate container on a server, or this very program on a computer.
import path from 'node:path'
import { ChatError } from '../core/ports.js'
import { createAppStore } from '../vault/apps.js'
import { createComposio } from '../vault/composio.js'
import { createSender } from '../vault/request.js'
import { openStorage } from '../vault/storage.js'
import { createVault } from '../vault/vault.js'
import { createFilter } from './addresses.js'

/** Longer than the vault itself waits for a website. */
const PATIENCE = 40_000
/** Longer than Composio may take for all the steps of one use of an app. */
const APP_PATIENCE = 120_000

function connect({ address, access }) {
  const silent = () => new ChatError('missing', 'The vault is not responding. Try again in a moment.')
  return (name, patience = 5000) => async (body = {}, signal) => {
    const stop = AbortSignal.any([AbortSignal.timeout(patience), ...(signal ? [signal] : [])])
    let response
    let data
    try {
      response = await fetch(new URL(name, address), {
        method: 'POST', redirect: 'error', signal: stop,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` },
        body: JSON.stringify(body),
      })
      data = await response.json()
    } catch {
      // Without the reason, which could quote what was sent.
      throw silent()
    }
    if (response.ok) return data
    if (response.status === 401) throw silent()
    throw new ChatError(data.code, data.error)
  }
}

/** @returns {import('../core/ports.js').TokenVault} */
export function connectVault(to) {
  const call = connect(to)
  return { show: call('show'), save: call('save'), remove: call('remove'), reset: call('reset'), held: call('held'), use: call('use', PATIENCE), reveal: call('reveal'), unlock: call('unlock') }
}

const APP_CALLS = ['show', 'names', 'key', 'search', 'connect', 'disconnect', 'allow', 'held', 'find', 'prepare', 'drop', 'run']
/** The connected apps live in the same container, because their key has to stay away from agents as well. @returns {import('../core/ports.js').AppStore} */
export function connectApps(to) {
  const call = connect(to)
  return Object.fromEntries(APP_CALLS.map((name) => [name, call(`apps-${name}`, ['names', 'held', 'drop'].includes(name) ? undefined : APP_PATIENCE)]))
}

/**
 * `apart` when agents cannot get to the vault, `here` when it runs in this program and only the system's password store protects it.
 * Without either there is none: the key would lie open next to the tokens.
 * @param {{folder: string, vault?: import('../core/ports.js').Vault, env?: Record<string, string | undefined>}} options
 * @returns {{place: 'apart' | 'here' | 'off', tokens?: import('../core/ports.js').TokenVault, apps?: import('../core/ports.js').AppStore}}
 */
export function openTokens({ folder, vault, env }) {
  if (env?.MELDBOT_VAULT) {
    const to = { address: env.MELDBOT_VAULT, access: env.MELDBOT_VAULT_ACCESS ?? '' }
    return { place: 'apart', tokens: connectVault(to), apps: connectApps(to) }
  }
  if (vault?.kind !== 'system') return { place: 'off' }
  const storage = openStorage({ folder: path.join(folder, 'vault'), ...vault })
  return { place: 'here', tokens: createVault({ storage, send: createSender({ allow: createFilter() }) }), apps: createAppStore({ storage, composio: createComposio() }) }
}
