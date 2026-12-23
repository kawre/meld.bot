// Ustawienia okna sprzed wspólnej bazy: plik settings.json w jego profilu. Tylko do przeniesienia, plik zostaje.
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const profiles = { win32: process.env.APPDATA, darwin: path.join(os.homedir(), 'Library', 'Application Support') }
const profile = path.join(profiles[process.platform] ?? path.join(os.homedir(), '.config'), 'Meldbot')

/** Klucze są zaszyfrowane przez system, więc przenosimy je bez otwierania. */
export function readLegacy(folder = profile) {
  try {
    const { provider, agents, secret } = JSON.parse(readFileSync(path.join(folder, 'settings.json'), 'utf8'))
    return { provider, agents, secret: { kind: 'system', text: secret } }
  } catch {
    return undefined
  }
}
