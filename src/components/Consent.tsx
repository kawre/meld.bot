import { useEffect } from 'react'
import { fromServer, t } from '../i18n'
import { changesOf, deadlineOf, type Shown } from '../lib/asks'
import type { Answer, Ask } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'

type Props = {
  asks: Ask[]
  /** On an insecure connection you can only refuse. */
  safe: boolean
  onAnswer(id: string, answer: Answer): void
}

/** An agent's request for permission for a command or for a change in the app. It does not take focus, so typing cannot approve it by accident. */
export function Consent({ asks, safe, onAnswer }: Props) {
  const [ask] = asks
  useEffect(() => {
    if (ask) window.desktop?.callUser?.()
  }, [ask?.id])
  if (!ask) return null
  const { id, title, detail, once, changes, note } = ask
  return (
    <section className="consent" key={id} role="alertdialog" aria-labelledby="consent-title" aria-describedby="consent-detail">
      <h2 id="consent-title">
        <Icon name="consent" /> {t('Permission request')}
        <small>
          {fromServer(title)}
          {asks.length > 1 && ` · ${t('{count} more', { count: asks.length - 1 })}`}
        </small>
      </h2>
      {changes ? (
        <>
          <dl id="consent-detail" tabIndex={0}>{changesOf(ask).map(row)}</dl>
          <p>{[note && fromServer(note), t('Agree only if you asked for this.')].filter(Boolean).join(' ')}</p>
        </>
      ) : (
        <pre id="consent-detail" tabIndex={0}>{detail}</pre>
      )}
      {deadlineOf(ask) && <p>{deadlineOf(ask)}</p>}
      {!safe && <p>{t('This network is not encrypted, so allow it in the app on your computer.')}</p>}
      <div className="consent-actions">
        <Button kind="soft" size="small" label={t('Refuse')} onPress={() => onAnswer(id, false)} />
        {safe && (
          <>
            {!once && <Button kind="soft" size="small" label={t('Allow until the reply ends')} onPress={() => onAnswer(id, 'all')} />}
            <Button size="small" label={t('Allow once')} onPress={() => onAnswer(id, 'once')} />
          </>
        )}
      </div>
    </section>
  )
}

/** What is changing: the old text next to the new one, so that nothing has to be taken on trust. */
function row({ label, value, before, after, long }: Shown, index: number) {
  return (
    <div key={index} data-long={long || undefined}>
      <dt>{label}</dt>
      {value !== undefined && <dd>{value}</dd>}
      {before !== undefined && <dd><small>{t('Before')}</small><del>{before}</del></dd>}
      {after !== undefined && <dd><small>{t('After')}</small><ins>{after}</ins></dd>}
    </div>
  )
}
