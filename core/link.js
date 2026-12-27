// The server address together with the access code: in a QR code, in a link and typed by hand.
import { ChatError } from './ports.js'

/** Not translated: servers and apps of different versions read each other's links. */
const KEY = 'kod'
const invalid = (message) => new ChatError('invalid', message)

/** Opening the link on another device signs in right away. The part after # is not sent to the server. */
export const makeLink = (/** @type {string} */ origin, /** @type {string} */ code) => `${origin}/#${KEY}=${encodeURIComponent(code)}`

/** The access code from the part of the address after #. */
export const readCode = (/** @type {string} */ hash) => new URLSearchParams(hash.replace(/^#/, '')).get(KEY) ?? ''

/**
 * The password and chats must not cross the network in the clear. Tailscale and the same computer are safe without HTTPS too.
 * @param {unknown} text the server address or the whole link with the code
 * @returns {{ origins: string[], code: string }} addresses to try, best first
 */
export function readLink(text) {
  const trimmed = String(text ?? '').trim()
  const named = /^https?:\/\//i.test(trimmed)
  let url
  try {
    url = new URL(named ? trimmed : `https://${trimmed}`)
  } catch {
    throw invalid('This does not look like a server address.')
  }
  if (url.username || url.password) throw invalid('This does not look like a server address.')
  const tailscaleIp = /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(url.hostname)
  const isSafe = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.ts.net') || tailscaleIp
  if (url.protocol === 'http:' && !isSafe) throw invalid('Without HTTPS you can connect only through Tailscale. Enter an address starting with https://.')
  return { origins: named || !isSafe ? [url.origin] : [url.origin, `http://${url.host}`], code: readCode(url.hash) }
}

/**
 * The link from a scanned QR code: it holds both the address and the access code.
 * @param {string} text
 * @returns {{ url: string, code: string }}
 */
export function readQr(text) {
  if (!/^https?:\/\/\S+#kod=./i.test(text.trim())) throw invalid('This is not a Meldbot QR code.')
  const { origins, code } = readLink(text)
  return { url: origins[0], code }
}
