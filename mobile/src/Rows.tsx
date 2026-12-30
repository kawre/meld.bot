import { memo, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { dot, fade, radius, side, veil } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { LEAD, useAgent } from '../../src/lib/agents'
import { nameOf } from '../../src/lib/threads'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { preview, when } from './summary'
import { colors } from './theme'
import { Dot } from './ui/Dot'
import { Held } from './ui/Held'
import type { HeldAction } from './ui/held-types'
import { Label } from './ui/Label'
import { Swipe } from './ui/Swipe'
import { WorkMark } from './WorkMark'

const hrefOf = ({ id }: Chat) => ({ pathname: '/chat', params: { id } }) as const

function highlight(text: string, query?: string) {
  if (!query) return text
  const at = text.toLocaleLowerCase().indexOf(query)
  if (at < 0) return text
  return <>{text.slice(0, at)}<Text style={styles.match}>{text.slice(at, at + query.length)}</Text>{text.slice(at + query.length)}</>
}

type State = { chat: Chat; working: boolean; asking: boolean }

const about = ({ chat, working, asking }: State, text: string) =>
  [chat.unread && t('Unread'), nameOf(chat), chat.updatedAt > 0 && when(chat.updatedAt), asking ? t('Waits for you') : working ? `${t('working')}…` : text].filter(Boolean).join(', ')

const Doing = ({ children }: { children: ReactNode }) => (
  <View style={styles.progress}>
    <ActivityIndicator size="small" color={colors.tint} />
    <Label kind="subheadline" style={styles.working}>{children}…</Label>
  </View>
)

/** The main chat: the only place with the face of Meld Bot, always on top. */
export function MainCard({ actions, ...state }: State & { actions: HeldAction[] }) {
  const { chat, working, asking } = state
  const { color, greeting } = useAgent(LEAD)
  const text = preview(chat) || greeting
  return (
    <Held href={hrefOf(chat)} style={styles.main} label={about(state, text)} actions={actions}>
      {working && <WorkMark color={color} />}
      <View>
        <Face agent={LEAD} size={60} variant="flat" />
        {chat.unread && <View style={styles.dot}><Dot /></View>}
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Label kind="headline" numberOfLines={1} style={styles.title}>{nameOf(chat)}</Label>
          {chat.updatedAt > 0 && <Label kind="footnote" muted style={styles.time}>{when(chat.updatedAt)}</Label>}
        </View>
        {asking ? <Label kind="subheadline" style={styles.working}>{t('Waits for you')}</Label>
          : working ? <Doing>{t('Working')}</Doing>
            : <Label kind="subheadline" muted={!chat.unread} numberOfLines={2}>{text}</Label>}
      </View>
    </Held>
  )
}

type ThreadRowProps = State & { match?: string; query?: string; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

/** One side thread; in search results also the main chat. */
export const ThreadRow = memo(function ThreadRow({ match, query, onRemove, actionsOf, ...state }: ThreadRowProps) {
  const { chat, working, asking } = state
  const text = match ?? preview(chat)
  const row = (
    <Held href={hrefOf(chat)} style={styles.row} label={about(state, text)} actions={actionsOf(chat)}>
      <View style={styles.body}>
        <View style={styles.top}>
          {chat.unread && <Dot />}
          <Label numberOfLines={1} style={[styles.title, chat.unread && styles.strong]}>{highlight(nameOf(chat), query)}</Label>
          {chat.former && <View style={styles.tag}><Label kind="caption1" muted numberOfLines={1}>{chat.former}</Label></View>}
          <Label kind="footnote" muted numberOfLines={1} style={styles.time}>{when(chat.updatedAt)}</Label>
        </View>
        {match === undefined && asking ? <Label kind="subheadline" style={styles.working}>{t('Waits for you')}</Label>
          : match === undefined && working ? <Doing>{t('Working')}</Doing>
            : <Label kind="subheadline" muted={!chat.unread} numberOfLines={2}>{highlight(text, query)}</Label>}
      </View>
    </Held>
  )
  return chat.main ? row : <Swipe onDelete={() => onRemove(chat)}>{row}</Swipe>
})

export const ChatDivider = () => <View style={styles.line} />

const styles = StyleSheet.create({
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 92,
    marginHorizontal: side - 6,
    marginTop: 6,
    padding: 14,
    borderRadius: radius.large,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.edge,
    backgroundColor: colors.raised,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: side, paddingVertical: 13, backgroundColor: colors.paper },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginHorizontal: side },
  dot: { position: 'absolute', top: -1, right: -2, borderWidth: 2, borderRadius: dot / 2 + 2, borderColor: colors.raised },
  body: { flex: 1, gap: 3 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  working: { fontWeight: '500', color: colors.tint },
  time: { maxWidth: '44%', fontVariant: ['tabular-nums'] },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontWeight: '500', letterSpacing: -0.2 },
  tag: { maxWidth: '34%', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: fade(colors.ink, veil.hover) },
  match: { fontWeight: '700', color: colors.tint },
  strong: { fontWeight: '700' },
})
