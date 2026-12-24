import { readLink } from '../../core/link.js'
import { t } from '../i18n/index.ts'
import type { Chat, Provider, Status } from '../types.ts'

/** What to say about the connection to the model when the settings are kept on the server and not in the app. */
export function summaryOf(ready: boolean, { label, fields }: Provider) {
  if (!ready) {
    const missing = fields.filter(({ required, filled }) => required && !filled).map(({ env }) => env)
    return t('Add {names} to the .env file on the server and restart it.', { names: missing.join(', ') })
  }
  const model = fields.find(({ name }) => name === 'model')?.value
  return t('Connected: {model}. Change the model on the server, in the .env file.', { model: model || label })
}

export const CODE_COMMAND = 'sudo docker exec <meldbot-server-*> node server/code.js'

/** Whether nobody on the way can read what goes to this address: HTTPS, Tailscale or the same computer. */
export function isEncrypted(origin: string) {
  try {
    readLink(origin)
    return true
  } catch {
    return false
  }
}

/**
 * Whether a key or a token may be typed on this device. The server refuses it over an open network too, except in a container,
 * where it cannot tell; then the address says it.
 */
export const maySendSecrets = ({ safe }: Pick<Status, 'safe'>, place: Status['vault'], origin: string) =>
  safe || (place === 'apart' && isEncrypted(origin))

/** Another chat that is waiting to be read or is replying right now. */
export const elsewhereOf = (chats: Chat[], replying: string[], active?: string) =>
  chats.find(({ id, unread }) => unread && id !== active) ?? chats.find(({ id }) => replying.includes(id) && id !== active)
