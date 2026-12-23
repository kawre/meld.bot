// Okno „Serwery” aplikacji na komputer. Interfejsy samych serwerów nie mają do niego dostępu.
import '@fontsource-variable/onest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'virtual:design.css'
import '../ui/ui.css'
import '../styles.css'
import './connect.css'
import { Connect } from './Connect'
import { listServers } from './servers'

const dark = matchMedia('(prefers-color-scheme: dark)')
const paint = () => (document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light')
dark.addEventListener('change', paint)
paint()
document.documentElement.dataset.desktop = window.servers!.platform

const root = createRoot(document.getElementById('root')!)
void listServers().then((initial) =>
  root.render(
    <StrictMode>
      <Connect initial={initial} />
    </StrictMode>,
  ),
)
