import { t } from '../i18n'
import { describeUpdate } from '../lib/useServerUpdate'
import type { ServerUpdate } from '../lib/useUpdateOffer'
import { Icon } from '../ui/Icon'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'

export function ServerNotice({ updates, offline, onReconnect }: { updates: ServerUpdate; offline: boolean; onReconnect(): void }) {
  const { progress, problem, checking, check, offered, ask, expired } = updates
  const message = progress || (expired && problem) || (offline ? t('Connection lost. Reconnecting…') : problem)
  if (!message) return null
  const retry = !offline && offered
  return (
    <div className="server-notice" role="status">
      {progress ? <Spinner /> : <Icon name={offline ? 'serverOff' : 'info'} size={16} />}
      <span>{message}</span>
      {!progress && <Button kind="link" size="small" busy={checking} label={offline || retry ? t('Retry') : t('Check again')} onPress={offline ? onReconnect : retry ? ask : check} />}
    </div>
  )
}

/** The server's version next to the newest release, and a button that looks for a newer one or installs it. */
export function Update({ updates }: { updates: ServerUpdate }) {
  const { update, missing, checking, ask, check, problem, progress, expired, busy } = updates
  if (!update && !missing) return <section className="update"><Spinner label={t('Loading…')} /></section>
  const { versions, progress: detail, offered } = update ? describeUpdate(update) : {}
  const result = offered ? t('Update available') : update?.latest && t('You have the newest version.')
  const message = progress || detail || result
  return (
    <section className="update" aria-label={t('Updates')}>
      <div role="status">
        {versions && <p>{versions}</p>}
        {checking ? <p>{t('Checking…')}</p> : problem || !update ? <p className="error">{problem || t('Could not connect to the server. Try again in a moment.')}</p> : message && <p>{message}</p>}
      </div>
      {(offered || busy) && !expired
        ? <Button size="small" label={problem ? t('Retry') : t('Update')} busy={busy} onPress={() => void ask()} />
        : <Button kind="soft" size="small" label={expired ? t('Check again') : t('Check for updates')} busy={checking} onPress={() => void check()} />}
    </section>
  )
}
