// The key vault: encrypted by the system, and only the same user account can open it.
import { safeStorage } from 'electron'
import { ChatError } from '../core/ports.js'

/** @type {import('../core/ports.js').Vault} */
export const systemVault = {
  kind: 'system',
  seal(text) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new ChatError('invalid', 'The system offers no secure password store, so the key was not saved.')
    }
    return safeStorage.encryptString(text).toString('base64')
  },
  open: (sealed) => safeStorage.decryptString(Buffer.from(sealed, 'base64')),
}
