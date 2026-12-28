import { useCallback, useEffect, useState } from 'react'
import { t, type Text } from '../i18n/index.ts'
import type { Update } from '../types.ts'
import { ApiError, askUpdate, type Connection, getUpdate } from './api.ts'
import { isNewer } from './version.ts'

/** The other states say no more than the two versions next to each other. */
const texts: Partial<Record<Update['state'], Text>> = {
  checking: 'Starting the update…',
  updating: 'Installing version {version}. Meldbot will restart when the agents finish writing.',
  later: 'Version {version} is waiting until the agents finish writing.',
  failed: 'Version {version} did not start, so the previous one is back.',
  error: 'The update did not work. Try again in a moment.',
}

const listeners = new Set<(update: Update) => void>()
/** Hears whatever the settings learn about the server this interface comes from. */
export function onServerUpdate(listener: (update: Update) => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const isBusy = (update: Update | null) => update?.state === 'checking' || update?.state === 'updating'

/** What to say about the update and whether it can be asked for. */
export function describeUpdate(update: Update) {
  const { current, latest, state, version } = update
  const newer = latest !== null && isNewer(latest, current)
  const busy = isBusy(update)
  // Once the server runs the newest release, an earlier failure no longer matters.
  const failure = state === 'failed' || state === 'error'
  const text = busy || newer ? texts[state] : latest === null && failure ? texts.error : undefined
  return {
    versions: latest === null ? t('Version {current}. Could not check for a newer one.', { current }) : t('Version {current}, newest release {latest}', { current, latest }),
    progress: text && t(text, { version: version ?? latest ?? '' }),
    busy,
    offered: newer || busy,
  }
}

export function pollUpdate(to: Connection | undefined, learn: (next: Update) => void, missing: () => void, interval: number) {
  let over = false
  let timer: ReturnType<typeof setTimeout>
  // The server is gone for a moment while it restarts, so a failure changes nothing here.
  const read = async () => {
    try {
      const next = await getUpdate(to)
      if (!over) learn(next)
    } catch {
      if (!over) missing()
    }
    if (!over && interval) timer = setTimeout(read, interval)
  }
  read()
  return () => {
    over = true
    clearTimeout(timer)
  }
}

export function updateDeadline(expire: () => void) {
  const timer = setTimeout(expire, 5 * 60_000)
  return () => clearTimeout(timer)
}

async function startUpdate(to?: Connection) {
  try {
    return await askUpdate(to)
  } catch (reason) {
    if (!to && reason instanceof ApiError && reason.code === 'network') return null
    throw reason
  }
}

/** The server's version next to the newest release, followed while the server updates. */
export function useServerUpdate(to?: Connection, online = true) {
  const [update, setUpdate] = useState<Update | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const [asking, setAsking] = useState(false)
  const [expired, setExpired] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const busy = asking || isBusy(update)

  useEffect(() => {
    if (busy && !expired && !to) return updateDeadline(() => setExpired(true))
    if (!busy) setExpired(false)
  }, [busy, expired, to])

  const learn = useCallback((next: Update) => {
    setError(unconfirmed && next.state === 'idle' ? t('The update did not work. Try again in a moment.') : '')
    setUnconfirmed(false)
    setUpdate(next)
    if (!to) listeners.forEach((listener) => listener(next))
  }, [to, unconfirmed])

  useEffect(() => {
    if (!online || asking || checking || (!to && !busy)) return
    return pollUpdate(to, learn, () => setMissing(true), busy ? (expired ? 30_000 : 2000) : 0)
  }, [busy, to, learn, online, asking, checking, expired])

  async function ask() {
    setError('')
    if (!update || busy) return
    setAsking(true)
    try {
      const next = await startUpdate(to)
      if (next) learn(next)
      else {
        setUnconfirmed(true)
        setUpdate({ ...update, state: 'checking' })
      }
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setAsking(false)
    }
  }
  async function check() {
    setError('')
    setChecking(true)
    try {
      learn(await getUpdate(to))
      setExpired(false)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setChecking(false)
    }
  }
  return { update, setUpdate, missing, setMissing, error, checking, asking, busy, expired, ask, check }
}
