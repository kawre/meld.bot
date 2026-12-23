import { app, BrowserWindow, ipcMain, nativeTheme, protocol, session, shell } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { connect, REMOTE_URL } from './remote.js'

const DEV_URL = 'http://localhost:5173'
const isDev = process.argv.includes('--dev')
// Nakładka: okno lokalnie, aplikacja serwowana z VPS-a (patrz remote.js).
const isRemote = process.argv.includes('--remote')
/** Jeden stały adres; bez niego serwer wybiera się z listy. */
const fixed = isRemote ? { id: 'tunel', url: REMOTE_URL } : isDev ? { id: 'dev', url: DEV_URL } : null

// Własny protokół zamiast file://, żeby localStorage i ścieżki działały jak w przeglądarce.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

/** Ustawienia użytkownika: wspólne dla wszystkich serwerów, bo każdy ma w aplikacji osobną pamięć. */
const userFile = path.join(app.getPath('userData'), 'uzytkownik.json')
const THEMES = ['system', 'light', 'dark']
let theme
try {
  theme = THEMES.find((one) => one === JSON.parse(readFileSync(userFile, 'utf8')).theme)
} catch {
  // Pierwsze uruchomienie: motyw poda interfejs.
}
nativeTheme.themeSource = theme ?? 'dark'

const colors = () =>
  nativeTheme.shouldUseDarkColors
    ? { color: '#0e0e0e', symbolColor: '#ffffff' }
    : { color: '#fafafa', symbolColor: '#000000' }

// Przyciski okna leżą na górnym pasku obok kart (ta sama wysokość co --titlebar w styles.css).
const overlay = () => ({ ...colors(), height: 40 })

/** Wygląd wspólny dla okna aplikacji i listy serwerów. */
const look = () => ({
  backgroundColor: colors().color,
  icon: path.join(import.meta.dirname, 'icon.png'),
  titleBarStyle: 'hidden',
  trafficLightPosition: { x: 16, y: 13 },
  ...(process.platform !== 'darwin' && { titleBarOverlay: overlay() }),
})

/** Okno aplikacji, tylko jedno naraz. */
let main = null
let servers = null

/** @param {string} [code] kod dostępu; interfejs serwera zapamięta go sam */
function openWindow(server, code) {
  const previous = main
  const win = new BrowserWindow({
    ...look(),
    width: 1080,
    height: 760,
    minWidth: 380,
    minHeight: 480,
    show: false,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      // Każdy serwer ma osobne logowanie i pamięć, więc jeden nie zobaczy danych drugiego.
      ...(!fixed && !server.url.startsWith('app:') && { partition: `persist:${server.id}` }),
      ...(!fixed && { additionalArguments: ['--meldbot-servers'] }),
    },
  })
  main = win
  protect(win.webContents.session)

  const onTheme = () => {
    win.setBackgroundColor(colors().color)
    if (process.platform !== 'darwin') win.setTitleBarOverlay(overlay())
  }
  nativeTheme.on('updated', onTheme)
  win.on('closed', () => {
    nativeTheme.off('updated', onTheme)
    if (main === win) main = null
  })
  win.on('focus', () => win.flashFrame(false))
  win.webContents.on('before-input-event', (event, { type, key, control, meta, shift }) => {
    if (type !== 'keyDown' || !(control || meta) || !shift || key.toLowerCase() !== 's') return
    event.preventDefault()
    servers?.open()
  })
  win.webContents.on('did-fail-load', (_event, code, _text, _url, isMain) => {
    // -3 to przerwane wczytywanie, np. po szybkim odświeżeniu.
    if (!isMain || code === -3 || !servers) return
    servers.open({ problem: `Nie udało się połączyć z serwerem „${server.name}”.` })
    win.destroy()
  })

  // Linki otwierają się w przeglądarce, a okno nigdy nie opuszcza aplikacji.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${server.url}/`)) event.preventDefault()
  })

  win.once('ready-to-show', () => win.show())
  win.loadURL(code ? makeLink(server.url, code) : `${server.url}/`)
  previous?.close()
}

/** Aplikacja potrzebuje tylko kopiowania do schowka, a okno serwerów kamery do kodów QR. */
const protect = (session) =>
  session.setPermissionRequestHandler((_contents, permission, allow, { requestingUrl, mediaTypes }) =>
    allow(
      permission === 'clipboard-sanitized-write' ||
      (permission === 'media' && servers !== null && URL.parse(requestingUrl)?.host === servers.host && mediaTypes?.join() === 'video')))

ipcMain.on('get-theme', (event) => {
  event.returnValue = theme ?? null
})
ipcMain.on('theme', (event, next) => {
  if (event.sender !== main?.webContents || next === theme || !THEMES.includes(next)) return
  theme = next
  nativeTheme.themeSource = theme
  writeFileSync(userFile, JSON.stringify({ theme }))
})

ipcMain.on('call-user', () => {
  if (main && !main.isFocused()) main.flashFrame(true)
})
// Strona serwera zna nazwy pozostałych i może przełączyć okno, ale nie widzi adresów ani kodów i niczego nie doda.
ipcMain.on('open-servers', (_event, why) => servers?.open({ add: why === 'add', renew: why === 'renew' && !servers.current().url.startsWith('app:') }))
ipcMain.handle('list-servers', () => servers?.names() ?? [])
ipcMain.handle('measure-server', (_event, id) => servers?.measure(id) ?? null)
ipcMain.on('pick-server', (_event, id) => servers?.pick(id))
ipcMain.on('name-server', (event, name) => event.sender === main?.webContents && servers?.rename(name))

const isFirst = app.requestSingleInstanceLock()
if (!isFirst) app.quit()

app.on('second-instance', () => {
  // Zamknięte okno mogło zostawić pracujących agentów; wracamy do nich.
  if (!main) return reopen()
  if (main.isMinimized()) main.restore()
  main.focus()
})

function reopen() {
  if (!app.isReady()) return
  if (servers?.isNew()) return servers.open()
  openWindow(fixed ?? servers.current())
}
let local = null
let makeLink

app.whenReady().then(async () => {
  if (!isFirst) return
  protect(session.defaultSession)
  if (!fixed) {
    // Import warunkowy, bo tryb zdalny używa samego folderu electron/.
    const { hasData, serveLocal } = await import('./local.js')
    const fresh = !hasData()
    local = serveLocal()
    ;({ makeLink } = await import('../core/link.js'))
    servers = (await import('./servers.js')).createServers({ onPick: openWindow, look, fresh })
    protocol.handle('app', (request) => {
      const { host } = new URL(request.url)
      if (host === servers.host) return servers.serve(request)
      return host === 'meldbot' ? local.handle(request) : new Response(null, { status: 404 })
    })
  }
  if (isRemote && !(await connect())) return app.quit()
  reopen()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) reopen()
  })
})

app.on('window-all-closed', async () => {
  if (process.platform === 'darwin') return
  // Agenci kończą to, co zaczęli; dopiero potem program się zamyka.
  await local?.idle()
  if (BrowserWindow.getAllWindows().length === 0) app.quit()
})
