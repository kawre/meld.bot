import { preparePage } from './page'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { LanguageChoice } from '../i18n'
import './connecting.css'
import { Connecting, type Connection } from './Connecting'

declare global {
  interface Window {
    connecting?: {
      platform: string
      language?: LanguageChoice
      read(): Promise<Connection>
      onChange(listener: (state: Connection) => void): void
      drawn(): void
      retry(): void
      choose(): void
    }
  }
}

const shell = window.connecting!
preparePage(shell.platform)

const root = createRoot(document.getElementById('root')!)
const draw = (state: Connection) =>
  root.render(
    <StrictMode>
      <Connecting {...state} onDrawn={shell.drawn} onRetry={shell.retry} onChoose={shell.choose} />
    </StrictMode>,
  )
shell.onChange(draw)
void shell.read().then(draw)
