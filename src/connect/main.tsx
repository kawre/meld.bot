// The desktop app's "Servers" window. The servers' own interfaces have no access to it.
import '@fontsource-variable/onest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'virtual:design.css'
import { t } from '../i18n'
import '../ui/ui.css'
import '../styles.css'
import './connect.css'
import { applyLanguage, readChoice } from '../i18n/web'
import { Connect } from './Connect'
import { listServers } from './servers'

const dark = matchMedia('(prefers-color-scheme: dark)')
const paint = () => (document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light')
dark.addEventListener('change', paint)
paint()
document.documentElement.dataset.desktop = window.servers!.platform
applyLanguage(readChoice())
document.title = t('Servers')

const root = createRoot(document.getElementById('root')!)
void listServers().then((initial) =>
  root.render(
    <StrictMode>
      <Connect initial={initial} />
    </StrictMode>,
  ),
)
