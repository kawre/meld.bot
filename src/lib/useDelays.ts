import { useEffect, useState } from 'react'
import { createEntrance } from '../../core/entrance.js'

const EVERY = 5000
const PATIENCE = 8000
/** Klucz serwera, z którego pochodzi ten interfejs. */
export const OWN = ''

const { measure } = createEntrance((path, headers) => fetch(path, { headers, cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) }))

/**
 * Czasy odpowiedzi serwerów w milisekundach; null znaczy, że serwer milczy. Mierzy tylko, gdy `on`, a potem pamięta ostatni wynik.
 * @param ids serwery z listy aplikacji na komputer; strona nie zna ich adresów, więc pyta sama aplikacja
 * @param own czy mierzyć też serwer, z którego pochodzi interfejs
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
