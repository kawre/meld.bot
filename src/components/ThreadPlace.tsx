import type { CSSProperties } from 'react'
import { t } from '../i18n'
import { LEAD } from '../lib/agents'
import { placesFor } from '../lib/threads'
import type { Chat } from '../types'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { LiveAvatar } from './LiveAvatar'
import { ThreadIcon } from './ThreadIcon'

type Props = { chat: Chat; chats: Chat[]; /** Without an id the thread goes right under the main chat. */ onPick(under?: string): void; onClose(): void }

/** Where a thread hangs in the tree. It takes along everything under it. */
export function ThreadPlace({ chat, chats, onPick, onClose }: Props) {
  const places = placesFor(chats, chat.id)
  const now = chats.some(({ id, main }) => id === chat.parent && !main) ? chat.parent : undefined
  const pick = (under?: string) => {
    if (under !== now) onPick(under)
    onClose()
  }
  return (
    <Sheet title={t('Move "{title}" under', { title: chat.title })} onClose={onClose}>
      <div className="ui-sheet-content thread-places" role="group" aria-label={t('Threads')}>
        <Row lead={<LiveAvatar size={28} agent={LEAD} />} title="Meld Bot" note={t('On the first level')} selected={!now} aria-pressed={!now} onPress={() => pick()} />
        {places.map(({ chat: place, depth }) => (
          <Row
            key={place.id}
            style={{ '--deep': Math.min(depth, 6) } as CSSProperties}
            lead={<ThreadIcon look={place} size={28} />}
            title={place.title}
            selected={place.id === now}
            aria-pressed={place.id === now}
            onPress={() => pick(place.id)}
          />
        ))}
      </div>
    </Sheet>
  )
}
