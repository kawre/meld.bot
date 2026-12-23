import { memo, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { LEAD, useAgent } from '../../src/lib/agents'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { Held } from './ui/Held'
import { accessOf, type HeldAction, type HeldProps } from './ui/held-types'
import { Icon } from './ui/Icon'
import { Dot } from './ui/Dot'
import { Label } from './ui/Label'
import { preview, when } from './summary'
import { Swipe } from './ui/Swipe'
import { colors } from './theme'

const WORKING = 'pracuje…'

type RowProps = {
  agent?: string
  title: string
  /** Mówi czytnikowi ekranu to, czego nie ma w tytule. */
  about: string
  chat?: Chat
  text: string
  lines?: number
  unread?: boolean
  working: boolean
  star?: boolean
  href: NonNullable<HeldProps['href']>
  actions: HeldAction[]
}

type LookProps = Omit<RowProps, 'about' | 'href' | 'actions'> & { /** Zamiast godziny i kropki, np. uchwyt. */ trail?: ReactNode }

/** Wspólny wygląd wierszy: twarz, nazwa z godziną i ostatnia wiadomość. */
function Look({ agent, title, chat, text, lines = 1, unread, working, star, trail }: LookProps): ReactNode {
  const { color } = useAgent(agent)
  const time = !trail && chat && when(chat.updatedAt)
  return (
    <>
      {unread && <View style={styles.dot}><Dot color={color} /></View>}
      <View>
        <Face agent={agent} size={70} />
        {star && <View style={styles.star}><Icon name="star" size={9} fixed /></View>}
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Label numberOfLines={1} style={[styles.title, unread && styles.strong]}>{title}</Label>
          {time && <Label kind="subheadline" muted>{time}</Label>}
        </View>
        <Label kind="subheadline" muted={!unread} numberOfLines={lines} style={working && { color }}>{working ? WORKING : text}</Label>
      </View>
      {trail}
    </>
  )
}

function Row({ about, href, actions, ...look }: RowProps) {
  const { title, chat, text, unread, working } = look
  const label = [unread && 'Nieprzeczytane', title, about, chat && when(chat.updatedAt), working ? WORKING : text].filter(Boolean).join(', ')
  return <Held href={href} style={styles.row} label={label} actions={actions}><Look {...look} /></Held>
}

type AgentRowProps = {
  id: string
  /** Ostatnia rozmowa; bez niej wiersz zaczyna nową. */
  chat?: Chat
  unread: boolean
  working: boolean
  actionsOf(id: string, any: boolean): HeldAction[]
}

/** Agent z ostatnią rozmową, jak osoba w Wiadomościach. */
export const AgentRow = memo(function AgentRow({ id, chat, unread, working, actionsOf }: AgentRowProps) {
  const { name, role } = useAgent(id)
  return (
    <Row
      agent={id}
      title={name}
      about={chat ? role : ''}
      chat={chat}
      text={chat ? preview(chat) : role}
      unread={unread}
      working={working}
      star={id === LEAD}
      href={{ pathname: '/chat', params: chat ? { id: chat.id } : { agent: id } }}
      actions={actionsOf(id, Boolean(chat))}
    />
  )
})

/** Ten sam wiersz podczas edycji grup: niczego nie otwiera, a czytnik ekranu przesuwa go poleceniami. */
export const MovableRow = memo(function MovableRow({ id, chat, unread, working, trail, place, actions }: Omit<AgentRowProps, 'actionsOf'> & { trail?: ReactNode; /** Gdzie teraz jest. */ place?: string; actions: HeldAction[] }) {
  const { name, role } = useAgent(id)
  return (
    <View style={[styles.row, trail !== undefined && styles.movable]} accessible accessibilityLabel={[name, role, place].filter(Boolean).join(', ')} {...accessOf(actions)}>
      <Look agent={id} title={name} chat={chat} text={chat ? preview(chat) : role} unread={unread} working={working} star={id === LEAD} trail={trail} />
    </View>
  )
})

type ChatRowProps = { chat: Chat; working: boolean; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

/** Jedna rozmowa: w wynikach szukania i w poprzednich rozmowach agenta. */
export const ChatRow = memo(function ChatRow({ chat, working, onRemove, actionsOf }: ChatRowProps) {
  const { name } = useAgent(chat.agent)
  return (
    <Swipe onDelete={() => onRemove(chat)}>
      <Row
        agent={chat.agent}
        title={chat.title}
        about={name}
        chat={chat}
        text={preview(chat)}
        lines={2}
        unread={chat.unread}
        working={working}
        href={{ pathname: '/chat', params: { id: chat.id } }}
        actions={actionsOf(chat)}
      />
    </Swipe>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 20, paddingVertical: 4, backgroundColor: colors.paper },
  // Uchwyt sam ma odstęp od brzegu, taki sam jak w nagłówku grupy.
  movable: { paddingRight: 0, backgroundColor: 'transparent' },
  dot: { position: 'absolute', left: 6 },
  star: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  body: { flex: 1, gap: 1, marginLeft: 4 },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { flex: 1, fontWeight: '500' },
  strong: { fontWeight: '600' },
})
