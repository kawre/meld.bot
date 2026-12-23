// Sejf na klucze: szyfruje je system, a otworzy tylko to samo konto użytkownika.
import { safeStorage } from 'electron'
import { ChatError } from '../core/ports.js'

/** @type {import('../core/ports.js').Vault} */
export const systemVault = {
  kind: 'system',
  seal(text) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new ChatError('invalid', 'System nie udostępnia bezpiecznego magazynu haseł, więc klucza nie zapisano.')
    }
    return safeStorage.encryptString(text).toString('base64')
  },
  open: (sealed) => safeStorage.decryptString(Buffer.from(sealed, 'base64')),
}
