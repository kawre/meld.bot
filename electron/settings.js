// Ustawienia aplikacji desktopowej: plik w profilu użytkownika, szyfrowany przez system.
import { app, safeStorage } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ChatError } from '../core/ports.js'

/** @returns {import('../core/ports.js').Settings} */
export function createFileSettings() {
  const file = path.join(app.getPath('userData'), 'settings.json')
  const decrypt = (text) => safeStorage.decryptString(Buffer.from(text, 'base64'))
  let current = { values: {} }
  try {
    const { provider, agents, secret, key, baseUrl, model } = JSON.parse(readFileSync(file, 'utf8'))
    // `key` to zapis z wersji, która znała tylko Groka.
    current = key
      ? { provider: 'grok', values: { grok: { apiKey: decrypt(key), baseUrl, model } } }
      : { provider, agents, values: JSON.parse(decrypt(secret)) }
  } catch {
    // Pierwsze uruchomienie albo plik zaszyfrowany na innym koncie: użytkownik poda dane ponownie.
  }
  return {
    load: () => current,
    save(next) {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new ChatError('invalid', 'System nie udostępnia bezpiecznego magazynu haseł, więc ustawień nie zapisano.')
      }
      const secret = safeStorage.encryptString(JSON.stringify(next.values)).toString('base64')
      writeFileSync(`${file}.tmp`, JSON.stringify({ provider: next.provider, agents: next.agents, secret }), { mode: 0o600 })
      renameSync(`${file}.tmp`, file)
      current = next
    },
  }
}
