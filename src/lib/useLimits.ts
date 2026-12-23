import { useCallback, useEffect, useRef, useState } from 'react'
import type { Quota } from '../types'
import { getLimits } from './api'

/** How often limits are fetched by themselves, whether or not the panel is opened. */
const EVERY = 5 * 60_000
/** After a failed attempt the next one comes sooner. */
const RETRY = 60_000
const CHECK = 15_000

/** `null`: could not be fetched. */
export type LimitState = Quota | null | undefined

/** Account limits. While the window is hidden nobody asks for them, and on return only the outdated ones are refreshed. */
export function useLimits(providers: string[]) {
  const [limits, setLimits] = useState<Record<string, { quota: LimitState; busy: boolean }>>({})
  const pending = useRef(new Map<string, AbortController>())
  /** When to ask next. */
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
