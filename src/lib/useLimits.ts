import { useCallback, useEffect, useRef, useState } from 'react'
import type { Quota } from '../types'
import { getLimits } from './api'

/** Co tyle limity pobierają się same, niezależnie od otwierania panelu. */
const EVERY = 5 * 60_000
/** Po nieudanej próbie następna jest szybciej. */
const RETRY = 60_000
const CHECK = 15_000

/** `null`: nie udało się pobrać. */
export type LimitState = Quota | null | undefined

/** Limity kont. Gdy okno jest schowane, nikt o nie nie pyta, a po powrocie odświeżają się tylko nieaktualne. */
export function useLimits(providers: string[]) {
  const [limits, setLimits] = useState<Record<string, { quota: LimitState; busy: boolean }>>({})
  const pending = useRef(new Map<string, AbortController>())
  /** Kiedy zapytać następny raz. */
  const next = useRef(new Map<string, number>())
  const ids = providers.join(' ')

  const refresh = useCallback(async (id: string) => {
    if (pending.current.has(id)) return
    const request = new AbortController()
    pending.current.set(id, request)
    setLimits((all) => ({ ...all, [id]: { quota: all[id]?.quota, busy: true } }))
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)])
    const quota = await getLimits(id, signal).catch(() => null)
    if (request.signal.aborted) return
    pending.current.delete(id)
    next.current.set(id, Date.now() + (quota ? EVERY : RETRY))
    setLimits((all) => ({ ...all, [id]: { quota, busy: false } }))
  }, [])

  useEffect(() => {
    if (!ids) return
    const requests = pending.current
    const check = () => {
      if (document.hidden) return
      for (const id of ids.split(' ')) if (Date.now() >= (next.current.get(id) ?? 0)) void refresh(id)
    }
    check()
    const timer = setInterval(check, CHECK)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      requests.forEach((request) => request.abort())
      requests.clear()
    }
  }, [ids, refresh])

  return { limits, refresh }
}
