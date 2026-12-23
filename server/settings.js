// Ustawienia wspólnego serwera: w bazie, a klucze dodatkowo w sejfie. Zmienne środowiskowe uzupełniają to, czego nie zapisano.
import { ChatError } from '../core/ports.js'

/** Serwer bez systemowego magazynu haseł: kluczy pilnują same uprawnienia do pliku bazy. */
export const plainVault = { kind: 'plain', seal: (text) => text, open: (text) => text }

/**
 * @param {object} options
 * @param {import('../core/ports.js').Store} options.store
 * @param {import('../core/ports.js').Provider[]} options.providers
 * @param {import('../core/ports.js').Vault} [options.vault]
 * @param {Record<string, string | undefined>} [options.env]
 * @param {{provider?: string, agents?: object, secret?: {kind: string, text: string}}} [options.legacy] zapis sprzed wspólnej bazy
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
      // Zaszyfrowane na innym koncie: użytkownik poda klucz ponownie.
      return {}
    }
  }
  let saved = unseal(doc)
  let current
  const merge = () => {
    current = { provider: doc.provider ?? env.MELDBOT_PROVIDER, rev: doc.rev, agents: doc.agents, values: { ...fromEnv, ...saved } }
  }
  merge()

  return {
    load: () => current,
    save({ provider, rev, agents, values }) {
      const next = { ...doc, provider, rev, agents }
      const own = Object.fromEntries(Object.entries(values).filter(([id, value]) => value !== fromEnv[id]))
      if (values !== current.values) {
        if (!vault) throw new ChatError('invalid', 'Serwer prowadzi teraz „npm run phone”, a ten nie ma bezpiecznego miejsca na klucze. Zamknij go, zapisz klucz w oknie Meldbota i uruchom go ponownie.')
        next.secret = { kind: vault.kind, text: vault.seal(JSON.stringify(own)) }
      }
      store.writeDoc('settings', next)
      doc = next
      saved = own
      merge()
    },
  }
}
