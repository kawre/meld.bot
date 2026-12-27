// The list of Meldbot servers and the window for connecting to them. Each server has its own separate data: sign-in and storage.
import { app, BrowserWindow, ipcMain, net } from 'electron'
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createEntrance } from '../core/entrance.js'
import { userFile } from './files.js'
import { servePage } from './pages.js'

const HOST = 'servers'
const PATIENCE = 8000

/** The server built into the app. */
export const HERE = { id: 'here', name: 'This computer', url: 'app://meldbot' }

const deviceName = `Meldbot ${process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'Linux'}`
const { check, enter, measure } = createEntrance((url, headers, body) =>
  net.fetch(url, { method: body === undefined ? 'GET' : 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(PATIENCE), headers, body }), undefined, deviceName)

/**
 * @param {object} options
 * @param {(server: typeof HERE, code?: string) => Electron.BrowserWindow} options.onPick opens the window of the picked server
 * @param {() => Electron.BrowserWindowConstructorOptions} options.look the look shared with the app window
 * @param {(id: string) => void} options.onRemove the server is gone from the list, and its sign-in should go too
 * @param {boolean} [options.fresh] there is no Meldbot data on this computer yet
 */
export function createServers({ onPick, onRemove, look, fresh = false, hereUrl }) {
  const file = userFile('servers.json')
  /** `labels`: names given by the user, by server id. They win over how the servers introduce themselves. */
  let saved = { current: HERE.id, list: [], labels: {} }
  try {
    saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }
  } catch {
    // First run: there is only this computer.
    saved.setup = fresh
  }
  const save = (next) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
    saved = next
  }
  // The question of where Meldbot should run comes back on every start until someone chooses.
  if (saved.setup) save(saved)
  const here = hereUrl ? { ...HERE, url: hereUrl } : HERE
  const all = () => [here, ...saved.list].map((server) => ({ ...server, label: saved.labels[server.id] }))
  const current = () => all().find(({ id }) => id === saved.current) ?? all()[0]
  let activeId = hereUrl ? here.id : current().id
  const active = () => all().find(({ id }) => id === activeId) ?? all()[0]

  let win = null
  /** Why the window opened by itself: a message, or a request for a new code to the open server. */
  let reason = {}

  /** Saves the server only once the code matches. */
  async function connect({ url, code }) {
    const { origin, token } = await enter(url, code)
    const known = saved.list.find((server) => server.url === origin)
    const server = known ?? { id: randomUUID(), name: new URL(origin).host, url: origin }
    save({ current: server.id, list: known ? saved.list : [...saved.list, server], labels: saved.labels })
    activeId = server.id
    show(active(), token)
  }
  function pick(id) {
    const server = all().find((one) => one.id === id)
    if (!server) return
    save({ current: id, list: saved.list, labels: saved.labels })
    activeId = id
    show(server)
  }
  function show(server, code) {
    const mine = win
    onPick({ ...server, name: server.label ?? server.name }, code).once('show', () => mine && !mine.isDestroyed() && mine.close())
  }
  /** Disappears from the list. The chats stay on the server. When it is open, this computer takes its place. */
  function remove(id) {
    if (!saved.list.some((server) => server.id === id)) return
    const { [id]: _label, ...labels } = saved.labels
    save({ ...saved, current: saved.current === id ? here.id : saved.current, list: saved.list.filter((server) => server.id !== id), labels })
    onRemove(id)
    if (id === activeId) pick(here.id)
  }
  /** The user's own name for a server, only in this app. An empty one brings back the server's name. */
  function label({ id, name }) {
    if (!all().some((server) => server.id === id)) return
    const { [id]: _label, ...labels } = saved.labels
    const text = String(name).trim().slice(0, 60)
    save({ ...saved, labels: text ? { ...labels, [id]: text } : labels })
  }

  const actions = { list: () => ({ servers: all(), current: active().id, setup: Boolean(saved.setup), ...reason }), check, connect, pick, remove, label }
  ipcMain.handle('servers', async (event, name, value) => {
    // Pages from servers can only open this window; they have no access to the list.
    if (URL.parse(event.senderFrame?.url ?? '')?.host !== HOST || !Object.hasOwn(actions, name)) return { error: 'Access denied.' }
    try {
      return { value: await actions[name](value) }
    } catch (error) {
      return { error: error.message }
    }
  })

  return {
    host: HOST,
    current,
    active,
    pick,
    /** It has yet to be chosen where Meldbot should run. */
    isNew: () => Boolean(saved.setup),
    /** The list for the panel in the app, without addresses. */
    names: () => all().map(({ id, name, label }) => ({ id, name: label ?? name, label, here: id === here.id, current: id === active().id })),
    /** Response time of a server from the list. */
    async measure(id) {
      const server = saved.list.find((one) => one.id === id)
      return server ? measure(server.url) : null
    },
    /** The open server introduces itself. */
    rename(name) {
      const server = active()
      if (typeof name !== 'string' || !name.trim() || server.id === here.id || server.name === name.trim().slice(0, 60)) return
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
    serve: (request) => servePage(request, 'servers.html'),
  }
}
