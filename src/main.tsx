import '@fontsource-variable/onest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { loadChats } from './lib/db'
import './styles.css'

if (window.desktop) document.documentElement.dataset.desktop = window.desktop.platform
// Zainstalowana aplikacja prosi, by system nie czyścił rozmów przy braku miejsca.
else if (matchMedia('(display-mode: standalone)').matches) void navigator.storage?.persist?.()

const root = createRoot(document.getElementById('root')!)
void loadChats().then((chats) =>
  root.render(
    <StrictMode>
      <App initial={chats} />
    </StrictMode>,
  ),
)
