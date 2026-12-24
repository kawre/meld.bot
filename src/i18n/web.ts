// The language in a browser and in the desktop app's windows.
import { type LanguageChoice, pickLanguage, setLanguage } from './index'

const STORE = 'meldbot.language'

/** The desktop app remembers the language itself, because each server has separate storage in it. */
export function readChoice(): LanguageChoice {
  const shell = window.desktop ?? window.servers ?? window.connecting
  try {
    return shell?.language ?? (localStorage.getItem(STORE) as LanguageChoice | null) ?? 'system'
  } catch {
    return 'system'
  }
}

export function applyLanguage(choice: LanguageChoice) {
  const language = pickLanguage(choice, navigator.languages)
  document.documentElement.lang = language
  setLanguage(language)
}

export function chooseLanguage(choice: LanguageChoice) {
  try {
    localStorage.setItem(STORE, choice)
  } catch {
    // Storage is blocked: the choice lasts until the app is closed.
  }
  window.desktop?.setLanguage?.(choice)
  applyLanguage(choice)
}
