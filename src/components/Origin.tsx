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

type Props = { chat: Chat; /** Name of the chat it was opened from, if it is still there. */ source?: string; onSource?(): void; onEdit(): void }

/** The top of a side thread: what it is, what it is for and what went along. */
export function Origin({ chat, source, onSource, onEdit }: Props) {
  const { title, origin, former, goal } = chat
  const empty = !chat.messages.length
  if (!empty && !source && !origin?.text && (!former || former === title)) return null
  return (
    <header className="origin">
      {empty && <Press className="origin-goal" onPress={onEdit}>{goal || t('Say what this thread is for')}</Press>}
      {source && onSource ? <p className="origin-from"><Icon name="fromMain" size={14} /><Press onPress={onSource}>{t('Thread from: {title}', { title: source })}</Press></p>
        : former && former !== title && <p className="origin-from">{t('Once a chat with {name}', { name: former })}</p>}
      {origin?.text && <Quote text={origin.text} />}
    </header>
  )
}
