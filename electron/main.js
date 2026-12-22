import { app, BrowserWindow, ipcMain, nativeTheme, protocol, session, shell } from 'electron'
import path from 'node:path'
import { connect, REMOTE_URL } from './remote.js'

const DEV_URL = 'http://localhost:5173'
const APP_URL = 'app://meldbot'
const isDev = process.argv.includes('--dev')
// Nakładka: okno lokalnie, aplikacja serwowana z VPS-a (patrz remote.js).
const isRemote = process.argv.includes('--remote')
const baseUrl = isRemote ? REMOTE_URL : isDev ? DEV_URL : APP_URL

// Własny protokół zamiast file://, żeby localStorage i ścieżki działały jak w przeglądarce.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

// Ciemny motyw jest domyślny; wybór użytkownika przychodzi z interfejsu.
nativeTheme.themeSource = 'dark'

const colors = () =>
  nativeTheme.shouldUseDarkColors
    ? { color: '#0e0e0e', symbolColor: '#ffffff' }
    : { color: '#fafafa', symbolColor: '#000000' }

// Przezroczyste tło przycisków okna, żeby nie zasłaniały zaokrąglonego panelu.
const overlay = () => ({ color: '#00000000', symbolColor: colors().symbolColor, height: 60 })

function createWindow() {
  const win = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 380,
    minHeight: 480,
    show: false,
    backgroundColor: colors().color,
    icon: path.join(import.meta.dirname, 'icon.png'),
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 18, y: 18 },
    ...(process.platform !== 'darwin' && { titleBarOverlay: overlay() }),
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
  })

  const onTheme = () => {
    win.setBackgroundColor(colors().color)
    if (process.platform !== 'darwin') win.setTitleBarOverlay(overlay())
  }
  nativeTheme.on('updated', onTheme)
  win.on('closed', () => nativeTheme.off('updated', onTheme))

  // Linki otwierają się w przeglądarce, a okno nigdy nie opuszcza aplikacji.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${baseUrl}/`)) event.preventDefault()
  })

  win.once('ready-to-show', () => win.show())
  win.loadURL(`${baseUrl}/`)
}

ipcMain.on('theme', (_event, theme) => {
  if (['system', 'light', 'dark'].includes(theme)) nativeTheme.themeSource = theme
})

const isFirst = app.requestSingleInstanceLock()
if (!isFirst) app.quit()

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows()
  if (win?.isMinimized()) win.restore()
  win?.focus()
})

app.whenReady().then(async () => {
  if (!isFirst) return
  // Aplikacja potrzebuje tylko kopiowania do schowka.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) =>
    allow(permission === 'clipboard-sanitized-write'),
  )
  // Import warunkowy, bo tryb zdalny używa samego folderu electron/.
  if (!isRemote && !isDev) (await import('./local.js')).serveLocal()
  if (isRemote && !(await connect())) return app.quit()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
