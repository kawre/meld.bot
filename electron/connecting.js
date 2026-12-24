import { WebContentsView } from 'electron'
import path from 'node:path'
import { followLoading } from './loading.js'

const SOON = 300
const LEAST = 500
const PAINT = 50

export function coverLoading(win, { server, link, host, background, onChoose, onLost }) {
  let cover = null
  let isPainted = false
  let isOpened = false
  let begunAt = 0

  const loading = followLoading(win.webContents, (state) => {
    if (win.isDestroyed()) return
    if (state.phase === 'ready') return finish()
    if (!cover) open()
    clearTimeout(cover.leaving)
    cover.leaving = null
    if (state.phase === 'connecting' && !state.arrived) begunAt = Date.now()
    clearTimeout(cover.telling)
    if (state.phase === 'failed' && cover.shownAt) cover.telling = setTimeout(tell, Math.max(0, begunAt + LEAST - Date.now()))
    else tell()
    settle()
  })
  const describe = (state) => ({ ...state, here: server.id === 'here', name: server.name, url: server.url })

  function tell() {
    const page = cover?.view.webContents
    if (page && !page.isDestroyed()) page.send('connection', describe(loading.read()))
  }

  function open() {
    const view = new WebContentsView({ webPreferences: { preload: path.join(import.meta.dirname, 'connecting-preload.cjs') } })
    const mine = { view, isDrawn: false, isMissing: false, isLate: false, shownAt: 0, leaving: null, telling: null }
    cover = mine
    view.setBackgroundColor(background())
    const { webContents: page } = view
    page.ipc.handle('connection', () => describe(loading.read()))
    page.ipc.on('connection-drawn', () => {
      mine.isDrawn = true
      settle()
    })
    page.ipc.on('connection-retry', () => loading.read().phase !== 'ready' && win.loadURL(isOpened ? `${server.url}/` : link))
    page.ipc.on('connection-choose', onChoose)
    page.setWindowOpenHandler(() => ({ action: 'deny' }))
    page.on('will-navigate', (event) => event.preventDefault())
    page.on('did-navigate', (_event, _url, status) => {
      mine.isMissing = status >= 400
      settle()
    })
    page.loadURL(`app://${host}/connecting.html`)
    mine.late = setTimeout(() => {
      mine.isLate = true
      settle()
    }, SOON)
  }

  function settle() {
    if (!cover || cover.shownAt || win.isDestroyed()) return
    const isFailed = loading.read().phase === 'failed'
    if (cover.isMissing) return isFailed && onLost()
    if (!cover.isDrawn || !(cover.isLate || isFailed)) return
    cover.shownAt = Date.now()
    win.contentView.addChildView(cover.view)
    fit()
    if (!win.isVisible()) win.show()
    if (win.isFocused()) cover.view.webContents.focus()
  }

  function fit() {
    if (!cover?.shownAt) return
    const [width, height] = win.getContentSize()
    cover.view.setBounds({ x: 0, y: 0, width, height })
  }

  function finish() {
    isOpened = true
    if (cover?.shownAt) cover.leaving = setTimeout(close, Math.max(PAINT, cover.shownAt + LEAST - Date.now()))
    else {
      close()
      reveal()
    }
  }
  function reveal() {
    if (isPainted && !win.isVisible() && loading.read().phase === 'ready') win.show()
  }

  function close() {
    if (!cover) return
    const { view, late, leaving, telling, shownAt } = cover
    cover = null
    clearTimeout(late)
    clearTimeout(leaving)
    clearTimeout(telling)
    const hadFocus = view.webContents.isFocused()
    if (shownAt && !win.isDestroyed()) win.contentView.removeChildView(view)
    if (hadFocus && !win.isDestroyed()) win.webContents.focus()
    view.webContents.close()
  }

  win.once('ready-to-show', () => {
    isPainted = true
    reveal()
  })
  win.on('resize', fit)
  win.on('closed', close)
}
