// Lista serwerów Meldbota i okno, w którym się go wybiera. Każdy serwer ma własne, oddzielone dane: logowanie i pamięć.
import { app, BrowserWindow, ipcMain, net } from 'electron'
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const PAGE = 'app://serwery'
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const files = { '/': 'servers.html', '/servers-page.js': 'servers-page.js', '/servers.css': 'servers.css' }

/** Serwer wbudowany w aplikację. */
export const HERE = { id: 'tu', name: 'Ten komputer', url: 'app://meldbot' }

/** Hasło i rozmowy nie mogą iść jawnie przez sieć. Tailscale i ten sam komputer są bezpieczne także bez HTTPS. */
export function readAddress(text) {
  const trimmed = String(text ?? '').trim()
  const url = URL.parse(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
  if (!url || !trimmed || url.username || url.password) throw new Error('To nie wygląda na adres serwera.')
  const [a, b] = url.hostname.split('.').map(Number)
  const isSafe = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.ts.net') || (a === 100 && b >= 64 && b < 128)
  if (url.protocol !== 'https:' && !isSafe) throw new Error('Bez HTTPS połączysz się tylko przez Tailscale. Podaj adres zaczynający się od https://.')
  return url.origin
}

/** @param {(server: typeof HERE) => void} onPick otwiera okno wybranego serwera */
export function createServers(onPick) {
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
  let problem = ''

  async function add(address) {
    const url = readAddress(address)
    const known = all().find((server) => server.url === url)
    if (known) return pick(known.id)
    let info
    try {
      info = await (await net.fetch(`${url}/api/info`, { redirect: 'error', signal: AbortSignal.timeout(10_000) })).json()
    } catch {
      throw new Error('Serwer nie odpowiada. Sprawdź adres i to, czy Meldbot na nim działa.')
    }
    if (info?.app !== 'meldbot') throw new Error('Pod tym adresem nie ma Meldbota.')
    const server = { id: randomUUID(), name: new URL(url).hostname, url }
    save({ current: server.id, list: [...saved.list, server] })
    pick(server.id)
  }
  function pick(id) {
    const server = all().find((one) => one.id === id)
    if (!server) return
    save({ ...saved, current: id })
    onPick(server)
    win?.close()
  }
  /** Znika z listy. Rozmowy zostają na serwerze. */
  function remove(id) {
    if (id === saved.current) throw new Error('To jest otwarty serwer. Najpierw wybierz inny.')
    save({ ...saved, list: saved.list.filter((server) => server.id !== id) })
  }

  const actions = {
    list: () => ({ servers: all(), current: current().id, problem }),
    add,
    pick,
    remove,
  }
  ipcMain.handle('servers', async (event, name, value) => {
    // Strony z serwerów mają dostęp tylko do otwarcia tego okna, nie do listy.
    if (URL.parse(event.senderFrame?.url ?? '')?.host !== 'serwery' || !Object.hasOwn(actions, name)) return { error: 'Brak dostępu.' }
    try {
      return { value: await actions[name](value) }
    } catch (error) {
      return { error: error.message }
    }
  })

  return {
    current,
    /** @param {string} [reason] powód, dla którego okno otwiera się samo */
    open(reason = '') {
      problem = reason
      if (win) {
        win.reload()
        return win.focus()
      }
      win = new BrowserWindow({
        width: 460,
        height: 520,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        autoHideMenuBar: true,
        backgroundColor: '#121212',
        title: 'Serwery',
        icon: path.join(import.meta.dirname, 'icon.png'),
        webPreferences: { preload: path.join(import.meta.dirname, 'servers-preload.cjs') },
      })
      win.on('closed', () => (win = null))
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      win.webContents.on('will-navigate', (event) => event.preventDefault())
      win.loadURL(`${PAGE}/`)
    },
    /** Strona tego okna, z folderu electron/. */
    async serve(request) {
      const name = files[new URL(request.url).pathname]
      if (!name) return new Response(null, { status: 404 })
      const response = await net.fetch(pathToFileURL(path.join(import.meta.dirname, name)).href)
      const headers = new Headers(response.headers)
      headers.set('content-security-policy', CSP)
      return new Response(response.body, { headers })
    },
  }
}
