import { useCallback, useEffect, useState } from 'react'
import { t, type Text } from '../i18n/index.ts'
import type { Update } from '../types.ts'
import { askUpdate, type Connection, getUpdate } from './api.ts'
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
  const text = busy || newer ? texts[state] : undefined
  return {
    versions: latest === null ? t('Version {current}. Could not check for a newer one.', { current }) : t('Version {current}, newest release {latest}', { current, latest }),
    progress: text && t(text, { version: version ?? latest ?? '' }),
    busy,
    offered: newer || busy,
  }
}

/** The server's version next to the newest release, followed while the server updates. */
export function useServerUpdate(to?: Connection) {
  const [update, setUpdate] = useState<Update | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const busy = isBusy(update)

  const learn = useCallback((next: Update) => {
    setUpdate(next)
    if (!to) listeners.forEach((listener) => listener(next))
  }, [to])

  useEffect(() => {
    let over = false
    // The server is gone for a moment while it restarts, so a failure changes nothing here.
    const read = () => void getUpdate(to).then((next) => !over && learn(next), () => !over && setMissing(true))
    read()
    const timer = busy ? setInterval(read, 2000) : undefined
    return () => {
      over = true
      clearInterval(timer)
    }
  }, [busy, to, learn])

  async function ask() {
    setError('')
    try {
      learn(await askUpdate(to))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }
  async function check() {
    setError('')
    setChecking(true)
    try {
      learn(await getUpdate(to))
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setChecking(false)
    }
  }
  return { update, missing, error, checking, ask, check }
}
