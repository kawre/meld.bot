import { useSyncExternalStore } from 'react'

const query = matchMedia('(max-width: 760px)')
const subscribe = (notify: () => void) => {
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

/** Telefon albo wąskie okno: historia jest wysuwanym panelem, nie paskiem. */
export const useNarrow = () => useSyncExternalStore(subscribe, () => query.matches)
