import { Fragment, useEffect, useState } from 'react'
import { fromServer, t } from '../i18n'
import { askTitle, cautionOf, changesOf, deadlineOf, shownAsk, type Shown, unsafeOf } from '../lib/asks'
import type { Answer, Ask } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { EnterToken } from './EnterToken'

type Props = {
  asks: Ask[]
  /** On an insecure connection you can only refuse. */
  safe: boolean
  onAnswer(id: string, answer: Answer): void
}

/** An agent's request for permission for a command or for a change in the app. It does not take focus, so typing cannot approve it by accident. */
export function Consent({ asks, safe, onAnswer }: Props) {
  const [picked, setPicked] = useState<{ id: string; index: number }>()
  const index = shownAsk(asks, picked)
  const ask = asks[index]
  // Pinned, so that answers from elsewhere cannot swap the request under the pointer.
  if (picked?.id !== ask?.id || (ask && picked?.index !== index)) setPicked(ask && { id: ask.id, index })
  const oldest = asks[0]?.id
  useEffect(() => {
    if (oldest) window.desktop?.callUser?.()
  }, [oldest])
  if (!ask) return null
  const show = (at: number) => setPicked({ id: asks[at].id, index: at })
  const { id, title, detail, once, changes, note, secret } = ask
  return (
    <section className="consent" role="alertdialog" aria-labelledby="consent-title" aria-describedby="consent-detail">
      <header>
        <h2 id="consent-title">
          <Icon name={secret ? 'token' : 'consent'} /> {askTitle(ask)}
          <small>{fromServer(title)}</small>
        </h2>
        {asks.length > 1 && (
          <nav aria-label={t('Waiting requests')}>
            <Round size="small" icon="chevronLeft" label={t('Previous request')} disabled={index === 0} onPress={() => show(index - 1)} />
            <span aria-live="polite">{index + 1} / {asks.length}</span>
            <Round size="small" icon="chevronRight" label={t('Next request')} disabled={index === asks.length - 1} onPress={() => show(index + 1)} />
          </nav>
        )}
      </header>
      <Fragment key={id}>
        {changes ? (
          <>
            <dl id="consent-detail" tabIndex={0}>{changesOf(ask).map(row)}</dl>
            <p>{[note && fromServer(note), cautionOf(ask)].filter(Boolean).join(' ')}</p>
          </>
        ) : (
          <pre id="consent-detail" tabIndex={0}>{detail}</pre>
        )}
        {deadlineOf(ask) && <p>{deadlineOf(ask)}</p>}
        {!safe && <p>{unsafeOf(ask)}</p>}
        {secret && safe ? <EnterToken id={id} onCancel={() => onAnswer(id, false)} /> : <div className="consent-actions">
          <Button kind="soft" size="small" label={t(secret ? 'Cancel' : 'Refuse')} onPress={() => onAnswer(id, false)} />
          {safe && (
            <>
              {!once && <Button kind="soft" size="small" label={t('Allow until the reply ends')} onPress={() => onAnswer(id, 'all')} />}
              <Button size="small" label={t('Allow once')} onPress={() => onAnswer(id, 'once')} />
            </>
          )}
        </div>}
      </Fragment>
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
