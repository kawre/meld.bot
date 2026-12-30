import type { CSSProperties } from 'react'
import { t } from '../i18n'
import { hexOf, markOf } from '../lib/marks'
import { inLine } from '../lib/threads'
import type { Chat } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { ThreadIcon } from './ThreadIcon'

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
  const empty = chat.messages.length === 0
  if (!empty && !source && !origin?.text && (!former || former === title)) return null
  return (
    <header className="origin">
      {empty && <div className="origin-head">
        <Press label={t('Name, icon and purpose')} title={t('Name, icon and purpose')} onPress={onEdit}><ThreadIcon look={chat} size={44} /></Press>
        <div>
          <h2>{title}</h2>
          {goal ? <p>{goal}</p> : <Press className="origin-goal" onPress={onEdit}>{t('Say what this thread is for')}</Press>}
        </div>
      </div>}
      {source && onSource ? <p className="origin-from"><Icon name="fromMain" size={14} /><Press onPress={onSource}>{t('Thread from: {title}', { title: source })}</Press></p>
        : former && former !== title && <p className="origin-from">{t('Once a chat with {name}', { name: former })}</p>}
      {origin?.text && <Quote text={origin.text} />}
    </header>
  )
}

export function ThreadBar({ chat, onEdit, onMain }: { chat: Chat; onEdit(): void; onMain?: () => void }) {
  return (
    <div className="thread-bar" style={{ '--tone': hexOf(markOf(chat).color) } as CSSProperties}>
      <div className="column">
        <Press className="thread-summary" title={chat.goal || chat.title} onPress={onEdit}>
          <ThreadIcon look={chat} size={36} />
          <span>
            <strong>{t('Side thread')}</strong>
            <span className="thread-purpose">{chat.goal || chat.title}</span>
          </span>
        </Press>
        {onMain && <Button kind="raised" size="small" icon="back" label={t('Main chat')} onPress={onMain} />}
      </div>
    </div>
  )
}
