import { t } from '../i18n'
import { inLine } from '../lib/threads'
import type { Chat } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'

/** The passage a thread was opened from. */
export function Quote({ text, onDrop }: { text: string; onDrop?(): void }) {
  return (
    <blockquote className="quote">
      <p>{inLine(text)}</p>
      {onDrop && <Round size="small" icon="close" label={t('Leave this out')} onPress={onDrop} />}
    </blockquote>
  )
}

type Props = { chat: Chat; /** Name of the chat it was opened from, if it is still there. */ source?: string; onSource?(): void }

/** The top of a side thread: where it comes from and what went along. */
export function Origin({ chat, source, onSource }: Props) {
  const { origin, former } = chat
  return (
    <header className="origin">
      <p>
        <Icon name="fromMain" size={15} />
        {source && onSource
          ? <Press onPress={onSource}>{t('Thread from: {title}', { title: source })}</Press>
          : <span>{former ? t('Once a chat with {name}', { name: former }) : t('Side thread')}</span>}
      </p>
      {origin?.text ? <Quote text={origin.text} /> : !former && !origin && <small>{t('Same memory and skills as the main chat, but without what was said there.')}</small>}
    </header>
  )
}
