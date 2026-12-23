// Adres serwera razem z kodem dostępu: w kodzie QR, w linku i wpisany ręcznie.
import { ChatError } from './ports.js'

const KEY = 'kod'
const invalid = (message) => new ChatError('invalid', message)

/** Link otwarty na innym urządzeniu od razu loguje. Część po # nie jest wysyłana do serwera. */
export const makeLink = (/** @type {string} */ origin, /** @type {string} */ code) => `${origin}/#${KEY}=${encodeURIComponent(code)}`

/** Kod dostępu z części adresu po #. */
export const readCode = (/** @type {string} */ hash) => new URLSearchParams(hash.replace(/^#/, '')).get(KEY) ?? ''

/**
 * Hasło i rozmowy nie mogą iść jawnie przez sieć. Tailscale i ten sam komputer są bezpieczne także bez HTTPS.
 * @param {unknown} text adres serwera albo cały link z kodem
 * @returns {{ origins: string[], code: string }} adresy do sprawdzenia, od najlepszego
 */
export function readLink(text) {
  const trimmed = String(text ?? '').trim()
  const named = /^https?:\/\//i.test(trimmed)
  let url
  try {
    url = new URL(named ? trimmed : `https://${trimmed}`)
  } catch {
    throw invalid('To nie wygląda na adres serwera.')
  }
  if (url.username || url.password) throw invalid('To nie wygląda na adres serwera.')
  const [a, b] = url.hostname.split('.').map(Number)
  const isSafe = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.ts.net') || (a === 100 && b >= 64 && b < 128)
  if (url.protocol === 'http:' && !isSafe) throw invalid('Bez HTTPS połączysz się tylko przez Tailscale. Podaj adres zaczynający się od https://.')
  return { origins: named || !isSafe ? [url.origin] : [url.origin, `http://${url.host}`], code: readCode(url.hash) }
}

/**
 * Link z zeskanowanego kodu QR: jest w nim i adres, i kod dostępu.
 * @param {string} text
 * @returns {{ url: string, code: string }}
 */
export function readQr(text) {
  if (!/^https?:\/\/\S+#kod=./i.test(text.trim())) throw invalid('To nie jest kod QR Meldbota.')
  const { origins, code } = readLink(text)
  return { url: origins[0], code }
}
