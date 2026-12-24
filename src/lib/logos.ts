import { useEffect, useState } from 'react'
import { ApiError, type Connection, getAppLogo, here } from './api.ts'

const AT_ONCE = 3
type Cache = { asked: Map<string, Promise<string>>; ready: Map<string, string> }
const servers = new WeakMap<Connection, Cache>()
const queue: (() => void)[] = []
let running = 0

function cacheOf(to: Connection) {
  let cache = servers.get(to)
  if (!cache) servers.set(to, (cache = { asked: new Map(), ready: new Map() }))
  return cache
}

async function load(id: string, to: Connection, { asked, ready }: Cache) {
  if (running < AT_ONCE) running++
  else await new Promise<void>((go) => queue.push(go))
  try {
    const { logo } = await getAppLogo(id, to)
    const image = typeof logo === 'string' && logo.startsWith('data:image/') ? logo : ''
    if (image) ready.set(id, image)
    else asked.delete(id)
    return image
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'not-found')) asked.delete(id)
    return ''
  } finally {
    const next = queue.shift()
    if (next) next()
    else running--
  }
}

export function appLogo(id: string, to: Connection = here) {
  const cache = cacheOf(to)
  let logo = cache.asked.get(id)
  if (!logo) cache.asked.set(id, (logo = load(id, to, cache)))
  return logo
}

export function useAppLogo(id: string, to: Connection = here) {
  const cache = cacheOf(to)
  const [found, setFound] = useState(() => ({ cache, id, logo: cache.ready.get(id) ?? '' }))
  useEffect(() => {
    let current = true
    void appLogo(id, to).then((logo) => {
      if (current) setFound((old) => (old.cache === cache && old.id === id && old.logo === logo ? old : { cache, id, logo }))
    })
    return () => {
      current = false
    }
  }, [cache, id, to])
  return found.cache === cache && found.id === id ? found.logo : (cache.ready.get(id) ?? '')
}
