import { memo, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { dot, radius, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { LEAD, useAgent } from '../../src/lib/agents'
import { nameOf } from '../../src/lib/threads'
import { when } from '../../src/lib/when'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { preview } from './summary'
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

/** The main chat: the only place with the face of Meld Bot, always on top. */
export function MainCard({ actions, ...state }: State & { actions: HeldAction[] }) {
  const { chat, working, asking } = state
  const { color, greeting } = useAgent(LEAD)
  const text = preview(chat) || greeting
  return (
    <Held href={hrefOf(chat)} style={styles.main} label={about(state, text)} actions={actions}>
      {working && <WorkMark color={color} />}
      <View>
        <Face agent={LEAD} size={FACE} variant="flat" />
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

type ThreadRowProps = State & { match?: string; query?: string; line?: 'through' | 'end'; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

/** One side thread, in its lasting place on the list; in search results also the main chat. */
export const ThreadRow = memo(function ThreadRow({ match, query, line, onRemove, actionsOf, ...state }: ThreadRowProps) {
  const { chat, working, asking } = state
  const text = match ?? (preview(chat) || chat.goal || t('Nothing said yet'))
  const row = (
    <Held href={hrefOf(chat)} style={[styles.row, !query && styles.hung]} label={about(state, text)} actions={actionsOf(chat)}>
      {line && <View pointerEvents="none" style={[styles.stitch, styles.above]} />}
      {line === 'through' && <View pointerEvents="none" style={[styles.stitch, styles.below]} />}
      <View style={chat.archived && !query && styles.faded}>
        {chat.main ? <Face agent={LEAD} size={ICON} variant="flat" /> : <ThreadIcon look={chat} size={ICON} />}
        {chat.unread && <View style={styles.dot}><Dot /></View>}
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Label numberOfLines={1} style={[styles.title, chat.unread && styles.strong]}>{highlight(nameOf(chat), query)}</Label>
          {chat.updatedAt > 0 && <Label kind="footnote" muted numberOfLines={1} style={styles.time}>{when(chat.updatedAt, { short: !query })}</Label>}
        </View>
        {match === undefined && asking ? <Label kind="subheadline" style={styles.working}>{t('Waits for you')}</Label>
          : match === undefined && working ? <Doing>{t('Working')}</Doing>
            : <Label kind="subheadline" muted={!chat.unread} numberOfLines={query ? 2 : 1}>{highlight(text, query)}</Label>}
      </View>
    </Held>
  )
  return chat.main ? row : <Swipe onDelete={() => onRemove(chat)}>{row}</Swipe>
})

export const ChatDivider = () => <View style={styles.divider} />

export const ThreadsHead = ({ title, linked }: { title: string; linked: boolean }) => (
  <View style={styles.head}>
    {linked && <View pointerEvents="none" style={[styles.stitch, styles.whole]} />}
    <Label kind="footnote" muted accessibilityRole="header" style={styles.caption}>{title}</Label>
  </View>
)

const FACE = 56
const ICON = 44
const INSET = side - 6
const GAP = 14
const AXIS = INSET + GAP + FACE / 2
const TEXT = AXIS + FACE / 2 + GAP

const styles = StyleSheet.create({
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    minHeight: 84,
    marginHorizontal: INSET,
    marginTop: 6,
    paddingVertical: 12,
    paddingHorizontal: GAP,
    borderRadius: radius.large,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.edge,
    backgroundColor: colors.raised,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: side, paddingVertical: 11, backgroundColor: colors.paper },
  hung: { paddingLeft: AXIS - ICON / 2, gap: TEXT - AXIS - ICON / 2 },
  faded: { opacity: 0.6 },
  stitch: { position: 'absolute', left: AXIS - 1, width: 2, backgroundColor: colors.line },
  above: { top: 0, bottom: '50%', marginBottom: ICON / 2 },
  below: { top: '50%', bottom: 0, marginTop: ICON / 2 },
  whole: { top: 0, bottom: 0 },
  head: { paddingLeft: TEXT, paddingRight: side, paddingTop: 16, paddingBottom: 8 },
  caption: { fontWeight: '500' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: side + 58, marginRight: side },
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
