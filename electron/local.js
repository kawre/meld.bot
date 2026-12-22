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

/** Agent potrafi zmieniać pliki i uruchamiać polecenia, więc o każde takie działanie pytamy. */
async function askPermission({ title, detail }, signal) {
  const options = {
    type: 'question',
    title: 'Meldbot',
    message: `Prośba o zgodę\n${title}`,
    detail,
    buttons: ['Odmów', 'Zezwól raz'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    signal,
  }
  const [win] = BrowserWindow.getAllWindows()
  const { response } = await (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options))
  return response === 1
}

export function serveLocal() {
  const folder = (name) => path.join(app.getPath('userData'), name)
  const accounts = [
    createChatGPT({ folder: folder('chatgpt') }),
    createClaude({ folder: folder('claude') }),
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
