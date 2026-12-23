import { useSyncExternalStore } from 'react'

const query = matchMedia('(max-width: 760px)')
const subscribe = (notify: () => void) => {
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

/** A phone or a narrow window: the history is a slide-out panel, not a sidebar. */
export const useNarrow = () => useSyncExternalStore(subscribe, () => query.matches)
