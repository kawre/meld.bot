// Lista serwerów Meldbota i okno, w którym się z nimi łączy. Każdy serwer ma własne, oddzielone dane: logowanie i pamięć.
import { app, BrowserWindow, ipcMain, net } from 'electron'
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { readLink } from '../core/link.js'
import { servePage } from './pages.js'

const HOST = 'serwery'
const PATIENCE = 8000

/** Serwer wbudowany w aplikację. */
export const HERE = { id: 'tu', name: 'Ten komputer', url: 'app://meldbot' }

const request = (url, code) =>
  net.fetch(url, {
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(PATIENCE),
    headers: code ? { authorization: `Bearer ${encodeURIComponent(code)}` } : {},
  })

/** Sprawdza, czy pod adresem działa Meldbot. Null, gdy nic nie odpowiada. */
async function probe(url) {
  try {
    const info = await (await request(`${url}/api/info`)).json().catch(() => null)
    return { url, version: info?.app === 'meldbot' ? String(info.version) : null }
  } catch {
    return null
  }
}

/** Czy serwer wpuszcza z tym kodem (albo bez żadnego). */
async function admits(url, code) {
  let status
  try {
    ;({ status } = await request(`${url}/api/status`, code))
  } catch {
    throw new Error('Połączenie z serwerem zostało przerwane. Spróbuj ponownie.')
  }
  if (status === 200) return true
  if (status === 401) return false
  throw new Error(status === 403 ? 'Ten serwer nie ma ustawionego kodu dostępu, więc nie wpuszcza innych urządzeń.' : `Serwer zwrócił błąd ${status}.`)
}

/**
 * @param {object} options
 * @param {(server: typeof HERE, code?: string) => void} options.onPick otwiera okno wybranego serwera
 * @param {() => Electron.BrowserWindowConstructorOptions} options.look wygląd wspólny z oknem aplikacji
 */
export function createServers({ onPick, look }) {
  const file = path.join(app.getPath('userData'), 'serwery.json')
  let saved = { current: HERE.id, list: [] }
  try {
    saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }
  } catch {
    // Pierwsze uruchomienie: jest tylko ten komputer.
  }
  const save = (next) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
    saved = next
  }
  const all = () => [HERE, ...saved.list]
  const current = () => all().find(({ id }) => id === saved.current) ?? HERE

  let win = null
  /** Dlaczego okno otworzyło się samo: komunikat albo prośba o nowy kod do otwartego serwera. */
  let reason = {}

  async function check(text) {
    const { origins, code } = readLink(text)
    const found = (await Promise.all(origins.map(probe))).filter(Boolean)
    const server = found.find(({ version }) => version)
    if (server) return { ...server, name: new URL(server.url).host, open: await admits(server.url), code }
    throw new Error(found.length > 0 ? 'Pod tym adresem coś działa, ale to nie jest Meldbot.' : 'Serwer nie odpowiada. Sprawdź adres i to, czy Meldbot na nim działa.')
  }
  /** Zapisuje serwer dopiero wtedy, gdy kod pasuje. */
  async function connect({ url, code }) {
    const [origin] = readLink(url).origins
    if (!(await admits(origin, code))) throw new Error('Ten kod nie pasuje do tego serwera.')
    const known = saved.list.find((server) => server.url === origin)
    const server = known ?? { id: randomUUID(), name: new URL(origin).host, url: origin }
    save({ current: server.id, list: known ? saved.list : [...saved.list, server] })
    show(server, code)
  }
  function pick(id) {
    const server = all().find((one) => one.id === id)
    if (!server) return
    save({ ...saved, current: id })
    show(server)
  }
  function show(server, code) {
    onPick(server, code)
    win?.close()
  }
  /** Znika z listy. Rozmowy zostają na serwerze. */
  function remove(id) {
    if (id === saved.current) throw new Error('To jest otwarty serwer. Najpierw wybierz inny.')
    save({ ...saved, list: saved.list.filter((server) => server.id !== id) })
  }

  const actions = { list: () => ({ servers: all(), current: current().id, ...reason }), check, connect, pick, remove }
  ipcMain.handle('servers', async (event, name, value) => {
    // Strony z serwerów mają dostęp tylko do otwarcia tego okna, nie do listy.
    if (URL.parse(event.senderFrame?.url ?? '')?.host !== HOST || !Object.hasOwn(actions, name)) return { error: 'Brak dostępu.' }
    try {
      return { value: await actions[name](value) }
    } catch (error) {
      return { error: error.message }
    }
  })

  return {
    host: HOST,
    current,
    pick,
    /** Lista dla panelu w aplikacji, bez adresów. */
    names: () => all().map(({ id, name }) => ({ id, name, here: id === HERE.id, current: id === current().id })),
    /** Otwarty serwer przedstawia się sam. */
    rename(name) {
      const server = current()
      if (typeof name !== 'string' || !name.trim() || server === HERE || server.name === name.trim().slice(0, 60)) return
      save({ ...saved, list: saved.list.map((one) => (one.id === server.id ? { ...one, name: name.trim().slice(0, 60) } : one)) })
    },
    /** @param {{ problem?: string, renew?: boolean, add?: boolean }} [why] */
    open(why = {}) {
      reason = why
      if (win) {
        win.reload()
        return win.focus()
      }
      win = new BrowserWindow({
        ...look(),
        width: 440,
        height: 580,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        show: false,
        webPreferences: { preload: path.join(import.meta.dirname, 'servers-preload.cjs') },
      })
      const opened = win
      opened.once('ready-to-show', () => opened.show())
      opened.on('closed', () => {
        if (win === opened) win = null
      })
      opened.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      opened.webContents.on('will-navigate', (event) => event.preventDefault())
      opened.loadURL(`app://${HOST}/`)
    },
    serve: (request) => servePage(request, 'serwery.html'),
  }
}
