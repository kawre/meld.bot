import { memo, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'
import { dot, radius, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { LEAD, useAgent } from '../../src/lib/agents'
import { nameOf } from '../../src/lib/threads'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { preview, when } from './summary'
import { colors } from './theme'
import { ThreadIcon } from './ThreadIcon'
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
    <View style={styles.spinner}><ActivityIndicator size="small" color={colors.tint} /></View>
    <Label kind="subheadline" numberOfLines={1} style={[styles.working, styles.doing]}>{children}…</Label>
  </View>
)

const Glow = ({ color }: { color: string }) => (
  <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Defs>
      <RadialGradient id="glow" gradientUnits="userSpaceOnUse" cx={42} cy={42} rx={250} ry={140}>
        <Stop offset={0} stopColor={color} stopOpacity={0.18} />
        <Stop offset={0.5} stopColor={color} stopOpacity={0.05} />
        <Stop offset={1} stopColor={color} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Rect width="100%" height="100%" rx={radius.large} fill="url(#glow)" />
  </Svg>
)

/** The main chat: the only place with the face of Meld Bot, always on top. */
export function MainCard({ actions, ...state }: State & { actions: HeldAction[] }) {
  const { chat, working, asking } = state
  const { color, greeting } = useAgent(LEAD)
  const text = preview(chat) || greeting
  return (
    <Held href={hrefOf(chat)} style={styles.main} label={about(state, text)} actions={actions}>
      <Glow color={color} />
      {working && <WorkMark color={color} />}
      <View>
        <Face agent={LEAD} size={56} variant="flat" />
        {chat.unread && <View style={styles.dot}><Dot /></View>}
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Label kind="headline" numberOfLines={1} style={styles.title}>{nameOf(chat)}</Label>
          {chat.updatedAt > 0 && <Label kind="footnote" muted style={styles.time}>{when(chat.updatedAt)}</Label>}
        </View>
        {asking ? <Label kind="subheadline" numberOfLines={1} style={styles.working}>{t('Waits for you')}</Label>
          : working ? <Doing>{t('Working')}</Doing>
            : <Label kind="subheadline" muted={!chat.unread} numberOfLines={1}>{text}</Label>}
      </View>
    </Held>
  )
}

type ThreadRowProps = State & { match?: string; query?: string; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

/** One side thread, in its lasting place on the list; in search results also the main chat. */
export const ThreadRow = memo(function ThreadRow({ match, query, onRemove, actionsOf, ...state }: ThreadRowProps) {
  const { chat, working, asking } = state
  const text = match ?? (preview(chat) || chat.goal || t('Nothing said yet'))
  const row = (
    <Held href={hrefOf(chat)} style={styles.row} label={about(state, text)} actions={actionsOf(chat)}>
      <View>
        {chat.main ? <Face agent={LEAD} size={44} variant="flat" /> : <ThreadIcon look={chat} size={44} />}
        {chat.unread && <View style={styles.dot}><Dot /></View>}
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Label numberOfLines={1} style={[styles.title, chat.unread && styles.strong]}>{highlight(nameOf(chat), query)}</Label>
          {query && <Label kind="footnote" muted numberOfLines={1} style={styles.time}>{when(chat.updatedAt)}</Label>}
        </View>
        {match === undefined && asking ? <Label kind="subheadline" style={styles.working}>{t('Waits for you')}</Label>
          : match === undefined && working ? <Doing>{t('Working')}</Doing>
            : <Label kind="subheadline" muted={!chat.unread} numberOfLines={query ? 2 : 1}>{highlight(text, query)}</Label>}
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
    minHeight: 84,
    marginHorizontal: side - 6,
    marginTop: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.large,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.edge,
    backgroundColor: colors.raised,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: side, paddingVertical: 11, backgroundColor: colors.paper },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: side + 58, marginRight: side },
  dot: { position: 'absolute', top: -1, right: -2, borderWidth: 2, borderRadius: dot / 2 + 2, borderColor: colors.raised },
  body: { flex: 1, gap: 3 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spinner: { height: 0, justifyContent: 'center' },
  doing: { flexShrink: 1 },
  working: { fontWeight: '500', color: colors.tint },
  time: { maxWidth: '44%', fontVariant: ['tabular-nums'] },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontWeight: '500', letterSpacing: -0.2 },
  match: { fontWeight: '700', color: colors.tint },
  strong: { fontWeight: '700' },
})
