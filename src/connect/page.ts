import '@fontsource-variable/onest'
import 'virtual:design.css'
import '../ui/ui.css'
import '../styles.css'
import { applyLanguage, readChoice } from '../i18n/web'

export function preparePage(platform: string) {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const paint = () => (document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light')
  dark.addEventListener('change', paint)
  paint()
  document.documentElement.dataset.desktop = platform
  applyLanguage(readChoice())
}
