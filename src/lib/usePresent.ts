import { useSyncExternalStore } from 'react'

const events = ['focus', 'blur', 'visibilitychange'] as const
const subscribe = (listener: () => void) => {
  for (const name of events) addEventListener(name, listener, true)
  return () => {
    for (const name of events) removeEventListener(name, listener, true)
  }
}

/** Whether this window can be seen, even if the user is working in another one. */
export const useVisible = () => useSyncExternalStore(subscribe, () => document.visibilityState === 'visible')

/** Whether the user is looking at this window now. */
export const usePresent = () => useSyncExternalStore(subscribe, () => document.visibilityState === 'visible' && document.hasFocus())
