// The desktop app's "Servers" window. The servers' own interfaces have no access to it.
import { preparePage } from './page'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { t } from '../i18n'
import './connect.css'
import { Connect } from './Connect'
import { listServers } from './servers'

preparePage(window.servers!.platform)
document.title = t('Servers')

const root = createRoot(document.getElementById('root')!)
void listServers().then((initial) =>
  root.render(
    <StrictMode>
      <Connect initial={initial} />
    </StrictMode>,
  ),
)
