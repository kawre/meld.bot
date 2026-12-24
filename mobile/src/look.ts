import { reloadAppAsync } from 'expo'
import { File, Paths } from 'expo-file-system'
import { Appearance } from 'react-native'
import type { Theme } from '../../src/types'

// Styles are made once, when the app starts, so the look has to be known before the first of them. A file can be read at once.
const store = new File(Paths.document, 'theme.txt')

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
