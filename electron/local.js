// Tryb lokalny: interfejs z dist/ i API czatu obsługiwane w procesie głównym, bez serwera.
import { app, BrowserWindow, dialog, net, protocol } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createChat } from '../core/chat.js'
import { createAntigravity } from '../providers/antigravity.js'
import { createChatGPT } from '../providers/chatgpt.js'
import { createClaude } from '../providers/claude.js'
import { createProviders } from '../providers/index.js'
import { createApi } from '../server/api.js'
import { CSP } from '../server/csp.js'
import { createFileSettings } from './settings.js'

const dist = path.join(import.meta.dirname, '../dist')

const MAX_LINES = 24
const MAX_LENGTH = 1500

/** Okno mieści tylko początek długiego polecenia, więc mówimy wprost, że reszty nie widać. */
function shorten(text) {
  const short = text.split('\n').slice(0, MAX_LINES).join('\n').slice(0, MAX_LENGTH)
  return short === text ? text : `${short}\n\n⚠ To nie wszystko: ukryte znaki: ${text.length - short.length}.`
}

/** Agent potrafi zmieniać pliki i uruchamiać polecenia, więc o każde takie działanie pytamy. Ostatni przycisk zwalnia z pytań tylko tego agenta i tylko w tej odpowiedzi. */
async function showQuestion({ title, detail }, signal) {
  if (signal.aborted) return false
  const options = {
    type: 'question',
    title: 'Meldbot',
    message: `Prośba o zgodę\n${title}`,
    detail: shorten(detail),
    buttons: ['Odmów', 'Zezwól raz', 'Zezwalaj do końca tej odpowiedzi'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    signal,
  }
  const [win] = BrowserWindow.getAllWindows()
  const { response } = await (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options))
  return [false, 'once', 'all'][response] ?? false
}

// Zespół może pytać naraz, a okna mają się pokazywać po kolei.
let last = Promise.resolve()
function askPermission(tool, signal) {
  const answer = last.then(() => showQuestion(tool, signal))
  last = answer.catch(() => {})
  return answer
}

export function serveLocal() {
  const folder = (name) => path.join(app.getPath('userData'), name)
  const accounts = [
    createChatGPT({ folder: folder('chatgpt'), ask: askPermission }),
    createClaude({ folder: folder('claude'), ask: askPermission }),
    createAntigravity({ folder: folder('antigravity'), ask: askPermission }),
  ]
  app.on('will-quit', () => accounts.forEach((account) => account.stop?.()))

  // net.fetch korzysta z systemowych ustawień proxy i certyfikatów.
  const providers = [...createProviders({ fetch: (url, init) => net.fetch(url, init) }), ...accounts]
  const api = createApi({ chat: createChat({ providers, settings: createFileSettings() }), trusted: true })

  protocol.handle('app', async (request) => {
    const { host, pathname } = new URL(request.url)
    if (host !== 'meldbot') return new Response(null, { status: 404 })
    if (pathname.startsWith('/api/')) return api(request)
    try {
      const file = path.join(dist, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
      if (!file.startsWith(dist + path.sep)) return new Response(null, { status: 404 })
      const response = await net.fetch(pathToFileURL(file).href)
      const headers = new Headers(response.headers)
      headers.set('content-security-policy', CSP)
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}
