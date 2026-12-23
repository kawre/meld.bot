import { useEffect, useState } from 'react'
import { createEntrance } from '../../core/entrance.js'

const EVERY = 5000
const PATIENCE = 8000
/** Key of the server this interface comes from. */
export const OWN = ''

const { measure } = createEntrance((path, headers) => fetch(path, { headers, cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) }))

/**
 * Server response times in milliseconds; null means the server is silent. Measures only when `on`, then remembers the last result.
 * @param ids servers from the desktop app's list; the page does not know their addresses, so the app itself asks
 * @param own whether to also measure the server the interface comes from
 */
export function useDelays(on: boolean, ids: string[], own: boolean) {
  const [delays, setDelays] = useState<Record<string, number | null>>({})
  const list = [...ids, ...(own ? [OWN] : [])].join('\n')
  const none = !own && ids.length === 0

  useEffect(() => {
    if (!on || none) return
    const { desktop } = window
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    let stopped = false
    const ask = async (id: string) => {
      const delay = await (id === OWN ? measure('') : desktop?.measureServer?.(id))
      if (stopped || delay === undefined) return
      setDelays((before) => ({ ...before, [id]: delay }))
      timers.set(id, setTimeout(ask, EVERY, id))
    }
    list.split('\n').forEach((id) => void ask(id))
    return () => {
      stopped = true
      timers.forEach(clearTimeout)
    }
  }, [on, none, list])

  return delays
}
