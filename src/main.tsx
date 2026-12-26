import '@fontsource-variable/onest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { readCode } from '../core/link.js'
import { App } from './App'
import { Splash } from './components/Splash'
import { applyLanguage, readChoice } from './i18n/web'
import { setPassword } from './lib/api'
import { storage } from './lib/db'
import { openMirror } from './lib/mirror'
import 'virtual:design.css'
import './ui/ui.css'
import './styles.css'

if (window.desktop) document.documentElement.dataset.desktop = window.desktop.platform
// An installed app asks the system not to clear the copy of chats when space runs out.
else if (matchMedia('(display-mode: standalone)').matches) void navigator.storage?.persist?.()

/** The link from the QR code signs in right away. The code disappears from the address so that it does not stay in the history. */
function takeCode() {
  const code = readCode(location.hash)
  if (!code) return false
  setPassword(code)
  history.replaceState(null, '', location.pathname + location.search)
  return true
}
takeCode()
applyLanguage(readChoice())
addEventListener('languagechange', () => applyLanguage(readChoice()))

const root = createRoot(document.getElementById('root')!)
root.render(<div className="app"><Splash /></div>)
const stuck = setTimeout(() => root.render(<div className="app"><Splash onReload={() => location.reload()} /></div>), 10_000)
void openMirror(storage).then((mirror) => {
  clearTimeout(stuck)
  mirror.start()
  addEventListener('online', mirror.wake)
  addEventListener('hashchange', () => takeCode() && void mirror.refresh())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && mirror.wake())
  root.render(
    <StrictMode>
      <App mirror={mirror} />
    </StrictMode>,
  )
})
