import { t } from '../i18n'
import { groupFacts, sourceOf } from '../lib/facts'
import type { Chat, Fact } from '../types'
import { Button } from '../ui/Button'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'

export type OnSource = (chat: string, message?: string) => void

type Props = { facts: Fact[]; chats: Chat[]; busy?: boolean; onForget(facts: string[]): void; onSource?: OnSource }

export function Facts({ facts, chats, busy, onForget, onSource }: Props) {
  return (
    <div className="facts">
      {groupFacts(facts).map(({ under, facts }) => (
        <section key={under}>
          {under && <h4>{under}</h4>}
          <ul>
            {facts.map((fact) => {
              const source = sourceOf(fact, chats)
              const open = source?.chat && onSource
              const about = source && [source.label, source.others > 0 && t('and {count} more', { count: source.others })].filter(Boolean).join(' ')
              return (
                <li key={fact.text}>
                  <div>
                    <p>{fact.text}</p>
                    {about && (open
                      ? <Press className="fact-source" title={t('Show where it was said')} onPress={() => onSource(source.chat!, source.message)}>{about}</Press>
                      : <small>{about}</small>)}
                  </div>
                  <Round size="small" icon="remove" label={t('Forget: {fact}', { fact: fact.text })} hint={t('Forget')} disabled={busy} onPress={() => onForget([fact.text])} />
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function Forgotten({ count, busy, onUndo }: { count?: number; busy?: boolean; onUndo(): void }) {
  return (
    <div role="status">
      {count !== undefined && (
        <p className="facts-forgotten">
          <span>{count > 1 ? t('Forgotten facts: {count}', { count }) : t('Forgotten')}</span>
          <Button kind="link" label={t('Undo')} disabled={busy} onPress={onUndo} />
        </p>
      )}
    </div>
  )
}
