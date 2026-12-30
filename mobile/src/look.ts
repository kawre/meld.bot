import { reloadAppAsync } from 'expo'
import { File, Paths } from 'expo-file-system'
import { Appearance } from 'react-native'
import type { LanguageChoice } from '../../src/i18n'
import type { Theme } from '../../src/types'

// Styles are made once, when the app starts, so the look has to be known before the first of them. A file can be read at once.
const store = new File(Paths.document, 'theme.txt')

const language = new File(Paths.document, 'language.txt')
export function readLanguage(): LanguageChoice {
  try {
    const saved = language.exists ? language.textSync() : ''
    if (saved === 'en' || saved === 'pl') return saved
  } catch {}
  return 'system'
}

export async function chooseLanguage(next: LanguageChoice) {
  if (readLanguage() === next) return
  language.writeSync(next)
  await reloadAppAsync()
}

function flag(name: string) {
  const file = new File(Paths.document, name)
  const watchers = new Set<() => void>()
  let on = file.exists
  return {
    read: () => on,
    subscribe(watcher: () => void) {
      watchers.add(watcher)
      return () => void watchers.delete(watcher)
    },
    set(next: boolean) {
      if (next) file.writeSync('on')
      else if (file.exists) file.delete()
      on = next
      watchers.forEach((watcher) => watcher())
    },
  }
}

export const technicalShown = flag('technical.txt')
export const backgroundFolded = flag('background-folded.txt')

/** The threads whose branches are folded on this phone. */
export const foldedThreads = (() => {
  const file = new File(Paths.document, 'folded-threads.txt')
  const watchers = new Set<() => void>()
  let ids: readonly string[] = []
  try {
    if (file.exists) ids = file.textSync().split(' ').filter(Boolean)
  } catch {}
  function set(next: readonly string[]) {
    ids = next
    file.writeSync(next.join(' '))
    watchers.forEach((watcher) => watcher())
  }
  return {
    read: () => ids,
    subscribe(watcher: () => void) {
      watchers.add(watcher)
      return () => void watchers.delete(watcher)
    },
    toggle: (id: string) => set(ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]),
    /** Opens the way to a thread, so that it shows on the list. */
    unfold(path: string[]) {
      if (ids.some((id) => path.includes(id))) set(ids.filter((id) => !path.includes(id)))
    },
  }
})()

function read(): Theme {
  try {
    const saved = store.exists ? store.textSync() : ''
    return saved === 'light' || saved === 'system' ? saved : 'dark'
  } catch {
    return 'dark'
  }
}

/** The look chosen on this phone. Dark until the user picks another, as on the computer. */
export const look = read()
export const isDark = look === 'dark' || (look === 'system' && Appearance.getColorScheme() !== 'light')
// The keyboard, menus and dialogs, which the system draws.
if (look !== 'system') Appearance.setColorScheme(look)

/** The app starts anew in the chosen look. */
export async function chooseLook(next: Theme) {
  if (next === look) return
  store.writeSync(next)
  Appearance.setColorScheme(next === 'system' ? 'unspecified' : next)
  await reloadAppAsync()
}
