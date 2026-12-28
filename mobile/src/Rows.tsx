import { memo } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { dot, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { useAgent } from '../../src/lib/agents'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { Held } from './ui/Held'
import type { HeldAction, HeldProps } from './ui/held-types'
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
  query?: string
  lines?: number
  unread?: boolean
  working: boolean
  href: NonNullable<HeldProps['href']>
  actions: HeldAction[]
}

type LookProps = Omit<RowProps, 'about' | 'href' | 'actions'>

function highlight(text: string, query?: string) {
  if (!query) return text
  const at = text.toLocaleLowerCase().indexOf(query)
  if (at < 0) return text
  return <>{text.slice(0, at)}<Text style={styles.match}>{text.slice(at, at + query.length)}</Text>{text.slice(at + query.length)}</>
}

/** The shared look of rows: face, name with the time, and last message. */
function Look({ agent, title, chat, text, query, lines = 1, unread, working }: LookProps) {
  const time = chat && when(chat.updatedAt)
  return (
    <>
      <View>
        <Face agent={agent} size={FACE} variant="flat" />
        {unread && <View style={styles.dot}><Dot /></View>}
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Label numberOfLines={1} style={[styles.title, unread && styles.strong]}>{highlight(title, query)}</Label>
          {time && <Label kind="footnote" muted numberOfLines={1} style={styles.time}>{time}</Label>}
        </View>
        {working ? (
          <View style={styles.progress}>
            <ActivityIndicator size="small" color={colors.tint} />
            <Label kind="subheadline" style={styles.working}>{t('Working')}…</Label>
          </View>
        ) : <Label kind="subheadline" muted={!unread} numberOfLines={lines}>{highlight(text, query)}</Label>}
      </View>
    </>
  )
}

function Row({ about, href, actions, ...look }: RowProps) {
  const { title, chat, text, unread, working } = look
  const label = [unread && t('Unread'), title, about, chat && when(chat.updatedAt), working ? `${t('working')}…` : text].filter(Boolean).join(', ')
  return <Held href={href} style={styles.row} label={label} actions={actions}><Look {...look} /></Held>
}

type ChatRowProps = { chat: Chat; match?: string; query?: string; working: boolean; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

/** One chat: in search results and among an agent's previous chats. */
export const ChatRow = memo(function ChatRow({ chat, match, query, working, onRemove, actionsOf }: ChatRowProps) {
  const { name } = useAgent(chat.agent)
  return (
    <Swipe onDelete={() => onRemove(chat)}>
      <Row
        agent={chat.agent}
        title={chat.title}
        about={name}
        chat={chat}
        text={match ?? preview(chat)}
        query={query}
        lines={2}
        unread={chat.unread}
        working={working && match === undefined}
        href={{ pathname: '/chat', params: { id: chat.id } }}
        actions={actionsOf(chat)}
      />
    </Swipe>
  )
})

const FACE = 46
const GAP = 14

export const ChatDivider = () => <View style={styles.line} />

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP, paddingHorizontal: side, paddingVertical: 14, backgroundColor: colors.paper },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: side + FACE + GAP, marginRight: side },
  dot: { position: 'absolute', top: -1, right: -2, borderWidth: 2, borderRadius: dot / 2 + 2, borderColor: colors.paper },
  body: { flex: 1, gap: 3 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  working: { fontWeight: '500', color: colors.tint },
  time: { maxWidth: '44%', fontVariant: ['tabular-nums'] },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { flex: 1, fontWeight: '500', letterSpacing: -0.2 },
  match: { fontWeight: '700', color: colors.tint },
  strong: { fontWeight: '700' },
})
