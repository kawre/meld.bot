import { t } from '../i18n'
import { describeUpdate, useServerUpdate } from '../lib/useServerUpdate'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'

/** The server's version next to the newest release, and a button that looks for a newer one or installs it. */
export function Update() {
  const { update, missing, error, checking, ask, check } = useServerUpdate()
  if (!update && !missing) return <section className="update"><Spinner label={t('Loading…')} /></section>
  const { versions, progress, busy, offered } = update ? describeUpdate(update) : {}
  const result = offered ? t('Update available') : update?.latest && t('You have the newest version.')
  const problem = error || (!update && t('Could not connect to the server. Try again in a moment.'))
  return (
    <section className="update" aria-label={t('Updates')}>
      <div role="status">
        {versions && <p>{versions}</p>}
        {checking ? <p>{t('Checking…')}</p> : problem ? <p className="error">{problem}</p> : (progress || result) && <p>{progress || result}</p>}
      </div>
      {offered
        ? <Button size="small" label={t('Update')} busy={busy} onPress={() => void ask()} />
        : <Button kind="soft" size="small" label={t('Check for updates')} busy={checking} onPress={() => void check()} />}
    </section>
  )
}
