// Wejście na serwer Meldbota: najpierw adres, potem kod. Wspólne dla okna „Serwery” i telefonu.
import { readLink, readQr } from './link.js'

/**
 * Zwykłe GET bez ciasteczek i bez podążania za przekierowaniem, żeby kod nie trafił gdzie indziej.
 * @typedef {(url: string, headers: Record<string, string>) => Promise<{ status: number, json(): Promise<any> }>} Get
 *   odrzuca, gdy nic nie odpowiada
 */

/**
 * @param {Get} get
 * @param {string} [own] serwer, z którego przyszła aplikacja; tylko on może być w domowej sieci bez HTTPS
 */
export function createEntrance(get, own) {
  function read(/** @type {unknown} */ text) {
    const plain = String(text).trim().replace(/\/+$/, '')
    return own && (plain === own || plain === new URL(own).host) ? { origins: [own], code: '' } : readLink(text)
  }

  /** Czy pod adresem działa Meldbot. Null, gdy nic nie odpowiada. */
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
   * Czy serwer wpuszcza z tym kodem (albo bez żadnego).
   * @param {string} url
   * @param {string} [code]
   */
  async function admits(url, code) {
    let status
    try {
      ;({ status } = await get(`${url}/api/status`, code ? { authorization: `Bearer ${encodeURIComponent(code)}` } : {}))
    } catch {
      throw new Error('Połączenie z serwerem zostało przerwane. Spróbuj ponownie.')
    }
    if (status === 200) return true
    if (status === 401) return false
    throw new Error(status === 403 ? 'Ten serwer nie ma ustawionego kodu dostępu, więc nie wpuszcza innych urządzeń.' : `Serwer zwrócił błąd ${status}.`)
  }

  /** Kod QR z `npm run phone` otwiera aplikację, ale wskazuje też serwer, z którego przyszła. */
  function scanned(/** @type {string} */ text) {
    const [, host, code] = text.match(/^exp:\/\/([^/:]+)\S*[?&]code=([a-z0-9-]+)/) ?? []
    return own && host === new URL(own).hostname ? { origins: [own], code } : readQr(text)
  }

  async function find(/** @type {{ origins: string[], code: string }} */ { origins, code }) {
    const found = (await Promise.all(origins.map(probe))).flatMap((one) => one ?? [])
    const server = found.find(({ version }) => version)
    if (server) return { url: server.url, name: new URL(server.url).host, open: await admits(server.url), code }
    throw new Error(found.length > 0 ? 'Pod tym adresem coś działa, ale to nie jest Meldbot.' : 'Serwer nie odpowiada. Sprawdź adres i to, czy Meldbot na nim działa.')
  }

  return {
    /** Sprawdza wpisany adres. `open` znaczy, że serwer wpuszcza bez kodu, a `code` to kod z wklejonego linku. */
    check: async (/** @type {unknown} */ text) => find(read(text)),
    /** Sprawdza serwer z kodu QR, w którym jest adres i kod. */
    scan: async (/** @type {string} */ text) => find(scanned(text)),
    /** Oddaje adres serwera dopiero wtedy, gdy kod pasuje. */
    async enter(/** @type {string} */ url, /** @type {string} */ code) {
      const [origin] = read(url).origins
      if (!(await admits(origin, code))) throw new Error('Ten kod nie pasuje do tego serwera.')
      return origin
    },
  }
}
