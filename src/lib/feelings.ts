import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { Turn } from '../types'

/** How long a feeling shows in the dots before they go back to usual work, in milliseconds. */
const LASTS = 8000
/** Two feelings in a row are both seen: the next one waits this long. */
const LEAST = 2200

/** Feelings of the agents in the open chat. Elsewhere, e.g. in the sidebar, agents just work. */
export const Feelings = createContext<Turn['feelings']>(undefined)

/** What the agent feels at the moment. */
export function useFeeling(agent = 'meldbot') {
  const feeling = useContext(Feelings)?.[agent]
  const [shown, setShown] = useState<string>()
  const since = useRef(-LEAST)
  const { kind, at } = feeling ?? {}
  useEffect(() => {
    if (!kind) return setShown(undefined)
    let timer = setTimeout(() => {
      since.current = performance.now()
      setShown(kind)
      timer = setTimeout(() => setShown(undefined), LASTS)
    }, Math.max(0, since.current + LEAST - performance.now()))
    return () => clearTimeout(timer)
  }, [kind, at])
  return shown
}
