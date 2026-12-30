import { useCallback, useEffect, useRef, useState } from 'react'
import type { Quota } from '../types'
import { type Connection, getLimits, here } from './api'

/** How often limits are fetched by themselves, whether or not the panel is opened. */
const EVERY = 5 * 60_000
/** After a failed attempt the next one comes sooner. */
const RETRY = 60_000
const CHECK = 15_000
const PATIENCE = 10_000

/** `null`: could not be fetched. */
export type LimitState = Quota | null | undefined

export type Sight = { hidden(): boolean; watch(changed: () => void): () => void }

const page: Sight = {
  hidden: () => document.hidden,
  watch: (changed) => {
    document.addEventListener('visibilitychange', changed)
    return () => document.removeEventListener('visibilitychange', changed)
  },
}

const cache = new Map<string, Quota>()
const keyOf = (id: string, { origin }: Connection = here) => `${origin} ${id}`

/** Account limits. While the window is hidden nobody asks for them, and on return only the outdated ones are refreshed. */
export function useLimits(providers: string[], to?: Connection, sight = page) {
  const [limits, setLimits] = useState<Record<string, { quota: LimitState; busy: boolean }>>({})
  const pending = useRef(new Map<string, AbortController>())
  /** When to ask next. */
  const next = useRef(new Map<string, number>())
  const ids = providers.join(' ')

  const refresh = useCallback(async (id: string) => {
    if (pending.current.has(id)) return
    const request = new AbortController()
    pending.current.set(id, request)
    const key = keyOf(id, to)
    setLimits((all) => ({ ...all, [id]: { quota: all[id] ? all[id].quota : cache.get(key), busy: true } }))
    const giveUp = new AbortController()
    const abort = () => giveUp.abort()
    request.signal.addEventListener('abort', abort)
    const timer = setTimeout(abort, PATIENCE)
    const quota = await getLimits(id, giveUp.signal, to).catch(() => null)
    clearTimeout(timer)
    if (request.signal.aborted) return
    pending.current.delete(id)
    next.current.set(id, Date.now() + (quota ? EVERY : RETRY))
    if (quota) cache.set(key, quota)
    else cache.delete(key)
    setLimits((all) => ({ ...all, [id]: { quota, busy: false } }))
  }, [to])

  useEffect(() => {
    if (!ids) return
    const requests = pending.current
    const check = () => {
      if (sight.hidden()) return
      for (const id of ids.split(' ')) if (Date.now() >= (next.current.get(id) ?? 0)) void refresh(id)
    }
    check()
    const timer = setInterval(check, CHECK)
    const unwatch = sight.watch(check)
    return () => {
      clearInterval(timer)
      unwatch()
      requests.forEach((request) => request.abort())
      requests.clear()
    }
  }, [ids, refresh, sight])

  return { limits, refresh }
}
