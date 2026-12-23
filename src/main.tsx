import '@fontsource-variable/onest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { storage } from './lib/db'
import { openMirror } from './lib/mirror'
import './styles.css'

if (window.desktop) document.documentElement.dataset.desktop = window.desktop.platform
// Zainstalowana aplikacja prosi, by system nie czyścił kopii rozmów przy braku miejsca.
else if (matchMedia('(display-mode: standalone)').matches) void navigator.storage?.persist?.()

const root = createRoot(document.getElementById('root')!)
void openMirror(storage).then((mirror) => {
  mirror.start()
  addEventListener('online', mirror.wake)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && mirror.wake())
  root.render(
    <StrictMode>
      <App mirror={mirror} />
    </StrictMode>,
  )
})
