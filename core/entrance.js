// Getting into a Meldbot server: first the address, then the code. Shared by the "Servers" window and the phone.
import { readLink, readQr } from './link.js'

/**
 * A plain request without cookies and without following redirects, so the code cannot end up elsewhere.
 * @typedef {(url: string, headers: Record<string, string>, body?: string) => Promise<{ status: number, json(): Promise<any> }>} Get
 *   rejects when nothing responds
 */

/**
 * @param {Get} get
 * @param {string} [own] the server the app came from; only this one may be on the home network without HTTPS
 * @param {string} [deviceName]
 */
export function createEntrance(get, own, deviceName) {
  function read(/** @type {unknown} */ text) {
    const plain = String(text).trim().replace(/\/+$/, '')
    return own && (plain === own || plain === new URL(own).host) ? { origins: [own], code: '' } : readLink(text)
  }

  /** Whether Meldbot is running at the address. Null when nothing responds. */
  async function probe(/** @type {string} */ url) {
    try {
      const response = await get(`${url}/api/info`, {})
      const info = await response.json().catch(() => null)
      return { url, version: info?.app === 'meldbot' ? String(info.version) : null }
    } catch {
      return null
    }
  }

  /**
   * Whether the server lets you in with this code (or without any).
   * @param {string} url
   * @param {string} [code]
   */
  async function admits(url, code) {
    let status
    try {
      ;({ status } = await get(`${url}/api/status`, code ? { authorization: `Bearer ${encodeURIComponent(code)}` } : {}))
    } catch {
      throw new Error('The connection to the server was interrupted. Try again.')
    }
    if (status === 200) return true
    if (status === 401) return false
    throw new Error(status === 403 ? 'This server has no access code set, so it does not let other devices in.' : `The server returned error ${status}.`)
  }

  return {
    /** Checks a typed address. `open` means the server lets you in without a code, and `code` is the code from a pasted link. */
    async check(/** @type {unknown} */ text) {
      const { origins, code } = read(text)
      const found = (await Promise.all(origins.map(probe))).flatMap((one) => one ?? [])
      const server = found.find(({ version }) => version)
      if (server) return { url: server.url, name: new URL(server.url).host, open: await admits(server.url), code }
      throw new Error(found.length > 0 ? 'Something is running at this address, but it is not Meldbot.' : 'The server is not responding. Check the address and whether Meldbot is running there.')
    },
    /** The address and code from a QR code, without connecting yet. The code from `npm run phone` opens the app, but also points at the server it came from. */
    scan(/** @type {string} */ text) {
      const [, host, code] = text.match(/^exp:\/\/([^/:]+)\S*[?&]code=([a-z0-9-]+)/) ?? []
      return own && host === new URL(own).hostname ? { url: own, code } : readQr(text)
    },
    /** How many milliseconds the server takes to respond. Null when it does not. */
    async measure(/** @type {string} */ url) {
      let best = Infinity
      // The first request can take longer just because of connecting, so the better of two results counts.
      for (let i = 0; i < 2; i++) {
        const start = performance.now()
        if (!(await probe(url))?.version) return null
        best = Math.min(best, performance.now() - start)
      }
      return Math.round(best)
    },
    /** Returns the server address only once the code matches. */
    async enter(/** @type {string} */ url, /** @type {string} */ code) {
      const [origin] = read(url).origins
      if (!code || code.startsWith('mdb_')) {
        if (!(await admits(origin, code))) throw new Error('This code does not match this server.')
        return { origin, token: code ?? '' }
      }
      let response
      try {
        response = await get(`${origin}/api/device-connect`, {
          authorization: `Bearer ${encodeURIComponent(code)}`,
          'content-type': 'application/json',
        }, JSON.stringify({ name: deviceName }))
      } catch {
        throw new Error('The connection to the server was interrupted. Try again.')
      }
      if (response.status === 200) {
        const { token } = await response.json().catch(() => ({}))
        if (typeof token === 'string' && token) return { origin, token }
      }
      if (response.status === 401) throw new Error('This code does not match this server.')
      if (response.status === 403) throw new Error('This server has no access code set, so it does not let other devices in.')
      if (response.status === 404 || response.status === 405) {
        if (!(await admits(origin, code))) throw new Error('This code does not match this server.')
        return { origin, token: code }
      }
      throw new Error(`The server returned error ${response.status}.`)
    },
  }
}
