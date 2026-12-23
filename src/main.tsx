import '@fontsource-variable/onest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { readCode } from '../core/link.js'
import { App } from './App'
import { setPassword } from './lib/api'
import { storage } from './lib/db'
import { openMirror } from './lib/mirror'
import 'virtual:design.css'
import './ui/ui.css'
import './styles.css'

if (window.desktop) document.documentElement.dataset.desktop = window.desktop.platform
// Zainstalowana aplikacja prosi, by system nie czyścił kopii rozmów przy braku miejsca.
else if (matchMedia('(display-mode: standalone)').matches) void navigator.storage?.persist?.()

/** Link z kodu QR loguje od razu. Kod znika z adresu, żeby nie został w historii. */
function takeCode() {
  const code = readCode(location.hash)
  if (!code) return false
  setPassword(code)
  history.replaceState(null, '', location.pathname + location.search)
  return true
}
takeCode()

const root = createRoot(document.getElementById('root')!)
void openMirror(storage).then((mirror) => {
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
