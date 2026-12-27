import { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { useAgent } from '../../src/lib/agents'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { Held } from './ui/Held'
import type { HeldAction, HeldProps } from './ui/held-types'
import { Icon } from './ui/Icon'
import { Dot } from './ui/Dot'
import { Label } from './ui/Label'
import { preview, when } from './summary'
import { Swipe } from './ui/Swipe'
import { colors } from './theme'

type RowProps = {
  agent?: string
  title: string
  /** Tells the screen reader what the title does not say. */
  about: string
  chat?: Chat
  text: string
  lines?: number
  unread?: boolean
  working: boolean
  href: NonNullable<HeldProps['href']>
  actions: HeldAction[]
}

type LookProps = Omit<RowProps, 'about' | 'href' | 'actions'>

/** The shared look of rows: face, name with the time, and last message. */
function Look({ agent, title, chat, text, lines = 1, unread, working }: LookProps) {
  const { name } = useAgent(agent)
  const time = chat && when(chat.updatedAt)
  return (
    <>
      {unread && <View style={styles.dot}><Dot color={colors.tint} /></View>}
      <Face agent={agent} size={56} />
      <View style={styles.body}>
        <View style={styles.top}>
          <Label numberOfLines={1} style={[styles.title, unread && styles.strong]}>{title}</Label>
          {time && <Label kind="footnote" muted>{time}</Label>}
          <Icon name="chevronRight" size={12} color={colors.muted} />
        </View>
        <Label kind="subheadline" muted={!unread} numberOfLines={lines} style={working && { color: colors.tint }}><Label kind="subheadline" muted style={styles.name}>{name} · </Label>{working ? `${t('working')}…` : text}</Label>
      </View>
    </>
  )
}

function Row({ about, href, actions, ...look }: RowProps) {
  const { title, chat, text, unread, working } = look
  const label = [unread && t('Unread'), title, about, chat && when(chat.updatedAt), working ? `${t('working')}…` : text].filter(Boolean).join(', ')
  return <Held href={href} style={styles.row} label={label} actions={actions}><Look {...look} /></Held>
}

type ChatRowProps = { chat: Chat; working: boolean; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

/** One chat: in search results and among an agent's previous chats. */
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
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 15, paddingRight: 16, minHeight: 84, backgroundColor: colors.paper },
  dot: { position: 'absolute', left: 5 },
  body: { flex: 1, gap: 3, marginLeft: 9, paddingVertical: 12, minHeight: 84, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { flex: 1, fontWeight: '600', letterSpacing: -0.35 },
  name: { fontWeight: '500' },
  strong: { fontWeight: '700' },
})
