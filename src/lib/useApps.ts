import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'
import type { Text } from '../i18n/index.ts'
import type { App, Apps, FoundApp } from '../types.ts'
import { connectApp, type Connection, getApps, here, searchApps } from './api.ts'
import { useTask } from './useSignIn.ts'

/** How often to ask whether the user has signed in. */
const PACE = 3000
export const appStates: Record<App['state'], Text> = {
  on: 'Connected', waiting: 'Waiting for you to sign in', expired: 'The sign-in has expired', failed: 'Signing in did not work', unknown: 'Could not be checked',
}
/** Where the user makes a key. */
export const KEYS = 'https://dashboard.composio.dev'

type Known = { apps: Apps | null; changes: number; read(): Apps | null; show(apps: Apps): void; follow(listener: () => void): () => void }
const servers = new WeakMap<Connection, Known>()

export function knownApps(to: Connection = here) {
  const old = servers.get(to)
  if (old) return old
  const listeners = new Set<() => void>()
  const known: Known = {
    apps: null,
    changes: 0,
    read: () => known.apps,
    show(apps) {
      known.apps = apps
      known.changes++
      for (const listener of listeners) listener()
    },
    follow(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
  servers.set(to, known)
  return known
}

type Options = { off: boolean; online: boolean; /** The page is on the screen now. */ open: boolean }

/** The user's apps connected through Composio. */
export function useApps({ off, online, open }: Options, to?: Connection) {
  const known = knownApps(to)
  const { show: setApps } = known
  const shared = useSyncExternalStore(known.follow, known.read, known.read)
  const apps = off ? null : shared
  const [error, setError] = useState('')
  const [silence, setSilence] = useState('')
  const [busy, setBusy] = useState('')
  /** Pages to sign in on, by app. They are not kept, so after opening this page again the user starts anew. */
  const [pages, setPages] = useState<Record<string, string>>({})
  const waiting = apps?.apps.some(({ state }) => state === 'waiting') ?? false

  /** Whether it worked. */
  async function run(name: string, work: () => Promise<Apps>) {
    setBusy(name)
    try {
      setApps(await work())
      setError('')
      return true
    } catch (reason) {
      setError((reason as Error).message)
      return false
    } finally {
      setBusy('')
    }
  }
  const look = useEffectEvent(() => {
    if (busy) return
    const { changes } = known
    void getApps(to).then((found) => {
      if (known.changes === changes) setApps(found)
    }, (reason: Error) => setSilence(reason.message))
  })
  useEffect(() => setSilence(''), [apps])
  useEffect(() => {
    if (online && open && !off) look()
  }, [online, open, off])
  useEffect(() => {
    if (!waiting || !open || !online) return
    const timer = setInterval(look, PACE)
    return () => clearInterval(timer)
  }, [waiting, open, online])

  const connect = (id: string) => run(id, async () => {
    const { url } = await connectApp(id, to)
    setPages((before) => ({ ...before, [id]: url }))
    return getApps(to)
  })
  return { apps, setApps, error: error || silence, setError, busy, pages, run, connect }
}

/** Looking for an app beyond the popular ones. `found` is null before the first search. */
export function useAppSearch(to?: Connection) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<FoundApp[] | null>(null)
  const { busy, problem, run } = useTask()
  return {
    query,
    found,
    busy,
    problem,
    write(text: string) {
      setQuery(text)
      if (!text) setFound(null)
    },
    async search() {
      if (!query.trim()) return setFound(null)
      await run(async () => setFound((await searchApps(query, to)).apps))
    },
  }
}
