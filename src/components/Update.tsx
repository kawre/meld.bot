import { useEffect, useState } from 'react'
import { t, type Text } from '../i18n'
import { askUpdate, getUpdate } from '../lib/api'
import { isNewer } from '../lib/version'
import type { Update as State } from '../types'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'

/** The other states say no more than the two versions next to each other. */
const texts: Partial<Record<State['state'], Text>> = {
  checking: 'Starting the update…',
  updating: 'Installing version {version}. Meldbot will restart when the agents finish writing.',
  later: 'Version {version} is waiting until the agents finish writing.',
  failed: 'Version {version} did not start, so the previous one is back.',
  error: 'The update did not work. Try again in a moment.',
}

/** The server's version next to the newest release, and a button when the release is newer. */
export function Update() {
  const [update, setUpdate] = useState<State | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const busy = update?.state === 'checking' || update?.state === 'updating'

  useEffect(() => {
    let over = false
    // The server is gone for a moment while it restarts, so a failure changes nothing here.
    const read = () => void getUpdate().then((next) => !over && setUpdate(next), () => !over && setMissing(true))
    read()
    const timer = busy ? setInterval(read, 2000) : undefined
    return () => {
      over = true
      clearInterval(timer)
    }
  }, [busy])

  async function ask() {
    setError('')
    try {
      setUpdate(await askUpdate())
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  if (!update) return missing ? null : <section className="update"><Spinner label={t('Loading…')} /></section>
  const { current, latest, state, version } = update
  const newer = latest !== null && isNewer(latest, current)
  // Once the server runs the newest release, an earlier failure no longer matters.
  const text = busy || newer ? texts[state] : undefined
  return (
    <section className="update" aria-label={t('Updates')}>
      <div role="status">
        <p>{latest === null ? t('Version {current}. Could not check for a newer one.', { current }) : t('Version {current}, newest release {latest}', { current, latest })}</p>
        {(error || text) && <p>{error || t(text!, { version: version ?? latest ?? '' })}</p>}
      </div>
      {(newer || busy) && <Button size="small" label={t('Update')} busy={busy} onPress={() => void ask()} />}
    </section>
  )
}
