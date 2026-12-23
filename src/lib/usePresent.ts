import { useSyncExternalStore } from 'react'

const events = ['focus', 'blur', 'visibilitychange'] as const
const subscribe = (listener: () => void) => {
  for (const name of events) addEventListener(name, listener, true)
  return () => {
    for (const name of events) removeEventListener(name, listener, true)
  }
}

/** Czy użytkownik patrzy teraz na to okno. */
export const usePresent = () => useSyncExternalStore(subscribe, () => document.visibilityState === 'visible' && document.hasFocus())
