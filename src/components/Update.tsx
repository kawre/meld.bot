import { t } from '../i18n'
import { describeUpdate, useServerUpdate } from '../lib/useServerUpdate'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'

/** The server's version next to the newest release, and a button when the release is newer. */
export function Update() {
  const { update, missing, error, ask } = useServerUpdate()
  if (!update) return missing ? null : <section className="update"><Spinner label={t('Loading…')} /></section>
  const { versions, progress, busy, offered } = describeUpdate(update)
  return (
    <section className="update" aria-label={t('Updates')}>
      <div role="status">
        <p>{versions}</p>
        {(error || progress) && <p>{error || progress}</p>}
      </div>
      {offered && <Button size="small" label={t('Update')} busy={busy} onPress={() => void ask()} />}
    </section>
  )
}
