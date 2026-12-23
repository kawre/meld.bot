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
 * Kod z zeskanowanego linku. Kodu od innego serwera nie wysyłamy pod wpisany adres.
 * @param {string} text
 * @param {string} origin serwer, z którym jest połączenie
 */
export function codeFor(text, origin) {
  let link
  try {
    link = readLink(text)
  } catch {
    // Pusty kod niżej daje ten sam komunikat.
  }
  if (!link?.code) throw invalid('To nie jest kod QR Meldbota.')
  if (!link.origins.includes(origin)) {
    throw invalid(`Ten kod QR jest od innego serwera: ${new URL(link.origins[0]).host}. Aby się z nim połączyć, zmień adres.`)
  }
  return link.code
}
