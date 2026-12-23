// Shared server settings: in the database, with keys additionally in the vault. Environment variables fill in what was not saved.
import { ChatError } from '../core/ports.js'

/** A server without a system password store: only the database file's permissions protect the keys. */
export const plainVault = { kind: 'plain', seal: (text) => text, open: (text) => text }

/**
 * @param {object} options
 * @param {import('../core/ports.js').Store} options.store
 * @param {import('../core/ports.js').Provider[]} options.providers
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {Record<string, string | undefined>} [options.env]
 * @param {{provider?: string, agents?: object, secret?: {kind: string, text: string}}} [options.legacy] the settings saved before the shared database
 * @returns {import('../core/ports.js').Settings}
 */
export function createSettings({ store, providers, vault, env = {}, legacy }) {
  const fromEnv = Object.fromEntries(providers.map(({ id, fields }) => [
    id,
    Object.fromEntries(fields.filter((field) => field.env).map((field) => [field.name, env[field.env] ?? ''])),
  ]))
  let doc = store.readDoc('settings')
  if (!doc) {
    doc = legacy ?? {}
    if (legacy) store.writeDoc('settings', doc)
  }

  function unseal({ secret }) {
    try {
      return secret && vault?.kind === secret.kind ? JSON.parse(vault.open(secret.text)) : {}
    } catch {
      // Encrypted under another account: the user will enter the key again.
      return {}
    }
  }
  let saved = unseal(doc)
  let current
  const merge = () => {
    current = { provider: doc.provider ?? env.MELDBOT_PROVIDER, rev: doc.rev, agents: doc.agents, shared: doc.shared, values: { ...fromEnv, ...saved } }
  }
  merge()

  return {
    load: () => current,
    save({ provider, rev, agents, shared, values }) {
      const next = { ...doc, provider, rev, agents, shared }
      const own = Object.fromEntries(Object.entries(values).filter(([id, value]) => value !== fromEnv[id]))
      if (values !== current.values) {
        if (!vault) throw new ChatError('invalid', 'The server is now run by "npm run phone", which has no safe place for keys. Close it, save the key in the Meldbot window and start it again.')
        next.secret = { kind: vault.kind, text: vault.seal(JSON.stringify(own)) }
      }
      store.writeDoc('settings', next)
      doc = next
      saved = own
      merge()
    },
  }
}
