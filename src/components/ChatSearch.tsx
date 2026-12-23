import { useRef, useState, type KeyboardEvent } from 'react'
import { locale, t } from '../i18n'
import type { Chat } from '../types'
import { Button } from '../ui/Button'
import { Dot } from '../ui/Dot'
import { Empty } from '../ui/Empty'
import { Field } from '../ui/Field'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { LiveAvatar } from './LiveAvatar'

type Props = {
  chats: Chat[]
  activeId?: string
  busy: string[]
  onOpen(id: string): void
  onRemove(chat: Chat): void
  onRestore(chat: Chat): void
  onClose(): void
}

/** The hour for today, the date before that. */
function shortTime(time: number) {
  const today = time >= new Date().setHours(0, 0, 0, 0)
  return new Date(time).toLocaleString(locale(), today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' })
}

/** The last message as plain text, without Markdown marks. */
function preview(chat: Chat) {
  const last = chat.messages.at(-1)
  const text = last?.text || last?.error || last?.files?.map(({ name }) => name).join(', ') || ''
  return text
    .slice(0, 400)
    .replace(/^```.*$|^[\s|:-]+$/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`#>|~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** All chats in one place: searching, opening and deleting. */
export function ChatSearch({ chats, activeId, busy, onOpen, onRemove, onRestore, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  // A deleted chat stays on the list with "Undo", because a notification below the window could not be clicked.
  const [removed, setRemoved] = useState<Chat[]>([])
  const gone = removed.filter(({ id }) => !chats.some((chat) => chat.id === id))
  const needle = query.trim().toLocaleLowerCase()
  const found = [...chats, ...gone]
    .filter((chat) => chat.title.toLocaleLowerCase().includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt)

  function pick(chat?: Chat) {
    if (!chat || gone.includes(chat)) return
    onOpen(chat.id)
    onClose()
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (event.key === 'Enter') pick(found[at])
    if (!step || found.length === 0) return
    event.preventDefault()
    const next = Math.min(found.length - 1, Math.max(0, at + step))
    setAt(next)
    document.getElementById(`found-${found[next].id}`)?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <Sheet title={t('Search chats')} onClose={onClose}>
      <div className="search">
        <Field
          ref={input}
          data-autofocus
          placeholder={t('Type part of the title')}
          label={t('Search chats')}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setAt(0)
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul className="found">
        {found.map((chat, index) =>
          gone.includes(chat) ? (
            <li key={chat.id} id={`found-${chat.id}`} className="gone">
              <span>{t('Chat deleted')}</span>
              <Button
                kind="link"
                label={t('Undo')}
                onPress={() => {
                  onRestore(chat)
                  input.current?.focus()
                }}
              />
            </li>
          ) : (
            <li key={chat.id} id={`found-${chat.id}`}>
              <Row
                label={chat.unread ? t('{title}, new reply', { title: chat.title }) : chat.title}
                aria-current={chat.id === activeId ? 'page' : undefined}
                selected={index === at || chat.id === activeId}
                onPress={() => pick(chat)}
                lead={<LiveAvatar size={38} agent={chat.agent} busy={busy.includes(chat.id)} />}
              >
                <span>
                  <span className="line">
                    <strong>{chat.title}</strong>
                    <time>{shortTime(chat.updatedAt)}</time>
                  </span>
                  <span className="line">
                    <small>{busy.includes(chat.id) ? t('Writing…') : preview(chat)}</small>
                    {chat.unread && <Dot />}
                  </span>
                </span>
              </Row>
              <Round
                className="remove"
                kind="floating"
                icon="remove"
                label={t('Delete: {title}', { title: chat.title })}
                onPress={() => {
                  setRemoved((all) => [...all.filter(({ id }) => id !== chat.id), chat])
                  onRemove(chat)
                  input.current?.focus()
                }}
              />
            </li>
          ),
        )}
        {found.length === 0 && <li>{needle ? <Empty icon="search" text={t('No results')} /> : <Empty icon="chats" text={t('No chats')} />}</li>}
      </ul>
    </Sheet>
  )
}
