import { app, BrowserWindow, ipcMain, nativeImage, nativeTheme, Notification, protocol, session, shell } from 'electron'
import { desktopIcon } from './notification.js'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { coverLoading } from './connecting.js'
import { userFile } from './files.js'
import { connect, REMOTE_URL } from './remote.js'

const isDev = process.argv.includes('--dev')
// The shell: a local window for an app served from a VPS (see remote.js).
const isRemote = process.argv.includes('--remote')
/** A single fixed address; without it the server is picked from the list. */
const fixed = isRemote ? { id: 'tunnel', url: REMOTE_URL } : null

// Our own protocol instead of file://, so that localStorage and paths work as in a browser.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

/** User settings: shared by all servers, because each has separate storage in the app. */
const settingsFile = userFile('user.json')
const THEMES = ['system', 'light', 'dark']
let theme
let language
try {
  const saved = JSON.parse(readFileSync(settingsFile, 'utf8'))
  theme = THEMES.find((one) => one === saved.theme)
  language = isLanguage(saved.language) ? saved.language : undefined
} catch {
  // First run: the interface will provide the theme.
}
/** `system` or a language code. Interfaces of other versions may know other languages than this app. */
function isLanguage(value) {
  return typeof value === 'string' && /^(system|[a-z]{2})$/.test(value)
}
const saveUser = () => writeFileSync(settingsFile, JSON.stringify({ theme, language }))
nativeTheme.themeSource = theme ?? 'dark'

const colors = () =>
  nativeTheme.shouldUseDarkColors
    ? { color: '#0e0e0e', symbolColor: '#ffffff' }
    : { color: '#fafafa', symbolColor: '#000000' }

// The window buttons sit on the top bar next to the tabs (same height as --titlebar in styles.css).
const overlay = () => ({ ...colors(), height: 40 })

/** The look shared by the app window and the server list. */
const look = () => ({
  backgroundColor: colors().color,
  icon: path.join(import.meta.dirname, 'icon.png'),
  titleBarStyle: 'hidden',
  trafficLightPosition: { x: 16, y: 13 },
  ...(process.platform !== 'darwin' && { titleBarOverlay: overlay() }),
})

/** The app window, only one at a time. */
let main = null
let servers = null

/** @param {string} [code] the access code; the server's interface remembers it by itself */
function openWindow(server, code) {
  const previous = main
  const isHere = server.id === 'here'
  const win = new BrowserWindow({
    ...look(),
    width: 1080,
    height: 760,
    minWidth: 380,
    minHeight: 480,
    show: false,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      // Each server has its own sign-in and storage, so one cannot see another's data.
      ...(!fixed && !isHere && { partition: `persist:${server.id}` }),
      ...(!fixed && { additionalArguments: ['--meldbot-servers', ...(isHere ? ['--meldbot-here'] : [])] }),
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

  // Links open in the browser, and the window never leaves the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url)
    if (!url.startsWith('blob:')) return { action: 'deny' }
    // A PDF from a message, in the system's own closed viewer: a plain window that knows nothing about Meldbot.
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 900, height: 1000, titleBarStyle: 'default', titleBarOverlay: false, autoHideMenuBar: true,
        webPreferences: { preload: undefined, additionalArguments: [], plugins: true, sandbox: true },
      },
    }
  })
  win.webContents.on('did-create-window', (viewer) => {
    viewer.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) shell.openExternal(url)
      return { action: 'deny' }
    })
    viewer.webContents.on('will-navigate', (event) => event.preventDefault())
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${server.url}/`)) event.preventDefault()
  })

  const link = code ? makeLink(server.url, code) : `${server.url}/`
  if (servers) {
    coverLoading(win, {
      server,
      link,
      host: servers.host,
      background: () => colors().color,
      onChoose: () => servers.open(),
      onLost: () => {
        servers.open({ problem: `Could not connect to "${server.name}".` })
        win.destroy()
      },
    })
  } else win.once('ready-to-show', () => win.show())
  const leave = () => previous && !previous.isDestroyed() && previous.close()
  win.once('show', leave)
  win.once('closed', leave)
  win.loadURL(link)
  return win
}

/** Deletes the sign-in and storage of a removed server, once its window can no longer write there. */
async function forget(id) {
  const gone = session.fromPartition(`persist:${id}`)
  if (main?.webContents.session === gone) await once(main, 'closed')
  await gone.clearStorageData()
}

/** The app only needs copying to the clipboard and the microphone for dictation, and the servers window needs the camera for QR codes. */
const protect = (session) =>
  session.setPermissionRequestHandler((contents, permission, allow, { requestingUrl, mediaTypes }) =>
    allow(
      permission === 'clipboard-sanitized-write' ||
      (permission === 'media' && contents === main?.webContents && mediaTypes?.join() === 'audio') ||
      (permission === 'media' && servers !== null && URL.parse(requestingUrl)?.host === servers.host && mediaTypes?.join() === 'video')))

ipcMain.on('get-theme', (event) => {
  event.returnValue = theme ?? null
})
ipcMain.on('theme', (event, next) => {
  if (event.sender !== main?.webContents || next === theme || !THEMES.includes(next)) return
  theme = next
  nativeTheme.themeSource = theme
  saveUser()
})
ipcMain.on('get-language', (event) => {
  event.returnValue = language ?? null
})
ipcMain.on('language', (event, next) => {
  if (event.sender !== main?.webContents || next === language || !isLanguage(next)) return
  language = next
  saveUser()
})

ipcMain.on('call-user', () => {
  if (main && !main.isFocused()) main.flashFrame(true)
})
const notices = new Map()
ipcMain.on('notify', (event, { title, body, chat, icon, again } = {}) => {
  const win = main
  if (!win || event.sender !== win.webContents || !Notification.isSupported()) return
  if (typeof title !== 'string' || typeof body !== 'string') return
  const key = typeof chat === 'string' ? chat : ''
  notices.get(key)?.close()
  const notice = new Notification({ title: title.slice(0, 100), body: body.slice(0, 300), icon: desktopIcon(icon, nativeImage), silent: again === true })
  const forget = () => notices.get(key) === notice && notices.delete(key)
  notices.set(key, notice)
  notice.on('close', forget)
  notice.on('failed', forget)
  notice.on('click', () => {
    forget()
    if (win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (key) win.webContents.send('open-chat', key)
  })
  notice.show()
})
// A server's page knows the names of the others and can switch the window, but it cannot see addresses or codes and cannot add anything.
ipcMain.on('open-servers', (_event, why) => servers?.open({ add: why === 'add', renew: why === 'renew' && servers.active().id !== 'here' }))
ipcMain.handle('list-servers', () => servers?.names() ?? [])
ipcMain.handle('measure-server', (_event, id) => servers?.measure(id) ?? null)
ipcMain.on('pick-server', (_event, id) => servers?.pick(id))
ipcMain.on('name-server', (event, name) => event.sender === main?.webContents && servers?.rename(name))

if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId('app.meldbot.desktop')

const isFirst = app.requestSingleInstanceLock()
if (!isFirst) app.quit()

app.on('second-instance', () => {
  // A closed window may have left agents working; we go back to them.
  if (!main) return reopen()
  if (main.isMinimized()) main.restore()
  main.focus()
})

function reopen() {
  if (!app.isReady()) return
  if (!isDev && servers?.isNew()) return servers.open()
  openWindow(fixed ?? (isDev ? servers.active() : servers.current()))
}
let local = null
let devServer = null
const closeDev = () => {
  const server = devServer
  devServer = null
  return server?.close()
}
let makeLink

app.whenReady().then(async () => {
  if (!isFirst) return
  protect(session.defaultSession)
  if (!fixed) {
    // Conditional import, because remote mode uses the electron/ folder alone.
    const { hasData, serveLocal } = await import('./local.js')
    const fresh = !hasData()
    local = serveLocal()
    let hereUrl
    if (isDev) {
      const { createServer } = await import('vite')
      const { toMiddleware } = await import('../server/api.js')
      const api = toMiddleware(local.api, () => ({ safe: true }))
      let devUrl = ''
      devServer = await createServer({
        root: path.join(import.meta.dirname, '..'),
        server: { host: '127.0.0.1', port: 5173 },
        plugins: [
          {
            name: 'meldbot-desktop-api',
            configureServer(server) {
              server.middlewares.use((req, res, next) => {
                if (req.url?.startsWith('/api/') && req.headers.origin && req.headers.origin !== devUrl) {
                  res.writeHead(403, { 'content-type': 'application/json' }).end('{"code":"forbidden","error":"Access denied."}')
                  return
                }
                return api(req, res, next)
              })
            },
          },
        ],
      })
      await devServer.listen()
      devUrl = `http://127.0.0.1:${devServer.httpServer.address().port}`
      hereUrl = devUrl
    }
    ;({ makeLink } = await import('../core/link.js'))
    servers = (await import('./servers.js')).createServers({ onPick: openWindow, onRemove: (id) => void forget(id).catch(() => {}), look, fresh, hereUrl })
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

app.on('will-quit', () => void closeDev())

app.on('window-all-closed', async () => {
  if (process.platform === 'darwin') return
  // Agents finish what they started; only then does the program quit.
  await local?.idle()
  if (BrowserWindow.getAllWindows().length === 0) {
    await closeDev()
    app.quit()
  }
})
