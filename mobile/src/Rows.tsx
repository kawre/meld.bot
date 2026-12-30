import { memo, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { dot, radius, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { LEAD, useAgent } from '../../src/lib/agents'
import { below, nameOf, type TreeRow } from '../../src/lib/threads'
import { when } from '../../src/lib/when'
import type { Chat } from '../../src/types'
import { Face } from './Face'
import { foldedThreads } from './look'
import { preview } from './summary'
import { colors } from './theme'
import { ThreadIcon } from './ThreadIcon'
import { Dot } from './ui/Dot'
import { Held } from './ui/Held'
import type { HeldAction } from './ui/held-types'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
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

type ThreadRowProps = State & { match?: string; query?: string; /** Its place in the tree; search results have none. */ row?: TreeRow; folded?: boolean; onRemove(chat: Chat): void; actionsOf(chat: Chat): HeldAction[] }

/** One side thread, in its lasting place on the list; in search results also the main chat. */
export const ThreadRow = memo(function ThreadRow({ match, query, row: place, folded = false, onRemove, actionsOf, ...state }: ThreadRowProps) {
  const { chat, working, asking } = state
  const depth = place?.depth ?? 0
  const text = [match === undefined && depth > DEEPEST && place?.under && t('in: {title}', { title: place.under.title }), match ?? (preview(chat) || chat.goal || t('Nothing said yet'))].filter(Boolean).join(' · ')
  const inside = place && folded ? below(place) : []
  const news = inside.some(({ unread }) => unread)
  const size = depth > 0 ? NESTED : ICON
  const row = (
    <Held href={hrefOf(chat)} style={[styles.row, place && { paddingLeft: leftOf(depth) }, depth > 0 && styles.nested]} label={about(state, text)} actions={actionsOf(chat)}>
      {place && <Lines {...place} open={place.children.length > 0 && !folded} />}
      <View style={chat.archived && !query && styles.faded}>
        {chat.main ? <Face agent={LEAD} size={size} variant="flat" /> : <ThreadIcon look={chat} size={size} />}
        {chat.unread && <View style={styles.dot}><Dot /></View>}
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Label numberOfLines={1} style={[styles.title, chat.unread && styles.strong]}>{highlight(nameOf(chat), query)}</Label>
          {chat.updatedAt > 0 && <Label kind="footnote" muted numberOfLines={1} style={styles.time}>{when(chat.updatedAt, { short: !query })}</Label>}
        </View>
        <View style={styles.top}>
          <View style={styles.said}>
            {match === undefined && asking ? <Label kind="subheadline" style={styles.working}>{t('Waits for you')}</Label>
              : match === undefined && working ? <Doing>{t('Working')}</Doing>
                : <Label kind="subheadline" muted={!chat.unread} numberOfLines={query ? 2 : 1}>{highlight(text, query)}</Label>}
          </View>
          {place && place.children.length > 0 && (
            <Press label={[t('Threads under: {title}', { title: chat.title }), news && t('New reply')].filter(Boolean).join(', ')} expanded={!folded} hitSlop={FOLD_SLOP} style={[styles.fold, folded && styles.folded]} onPress={() => foldedThreads.toggle(chat.id)}>
              {folded && <Label kind="footnote" muted style={styles.count}>{inside.length}</Label>}
              <Icon name={folded ? 'chevronRight' : 'chevronDown'} size={12} color={colors.muted} />
              {news && <View style={styles.dot}><Dot /></View>}
            </Press>
          )}
        </View>
      </View>
    </Held>
  )
  return chat.main ? row : <Swipe onDelete={() => onRemove(chat)}>{row}</Swipe>
})

export const ChatDivider = () => <View style={styles.divider} />

/** The thin lines of the tree in one row: those of the levels above that go on, and the one that leads to this thread. */
function Lines({ depth, lines, open }: TreeRow & { open: boolean }) {
  const level = Math.min(depth, DEEPEST)
  // Threads deeper than that stay on the last level, so what goes on below any of them goes on here.
  const goesOn = lines.slice(level - 1).some(Boolean) || (open && depth >= DEEPEST)
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {lines.slice(0, Math.max(0, level - 1)).map((on, at) => on && <View key={at} style={[styles.line, { left: lineOf(at + 1), top: 0, bottom: 0 }]} />)}
      {depth > 0 && <View style={[styles.elbow, { left: lineOf(level) }]} />}
      {depth > 0 && goesOn && <View style={[styles.line, { left: lineOf(level), top: 0, bottom: 0 }]} />}
      {open && depth < DEEPEST && <View style={[styles.line, { left: lineOf(level + 1), top: '50%', bottom: 0, marginTop: (depth > 0 ? NESTED : ICON) / 2 + 3 }]} />}
    </View>
  )
}

export const ThreadsHead = ({ title }: { title: string }) => (
  <View style={styles.head}>
    <Label kind="footnote" muted accessibilityRole="header" style={styles.caption}>{title}</Label>
  </View>
)

const FACE = 56
const ICON = 44
const NESTED = 34
const NESTED_SPACE = 9
const INSET = side - 6
const GAP = 14
const STEP = 18
/** Deeper threads are not moved in any further, so that their names stay readable. They say what they hang under instead. */
const DEEPEST = 4
const FOLD_SLOP = { top: 12, bottom: 14, left: 14, right: side }
const leftOf = (depth: number) => INSET + GAP + Math.min(depth, DEEPEST) * STEP + (depth > 0 ? 4 : 0)
const lineOf = (level: number) => leftOf(level) - 11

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
  nested: { gap: 12, paddingVertical: NESTED_SPACE },
  faded: { opacity: 0.6 },
  line: { position: 'absolute', width: 1, backgroundColor: colors.edge },
  elbow: { position: 'absolute', top: 0, bottom: '50%', width: 8, borderLeftWidth: 1, borderBottomWidth: 1, borderBottomLeftRadius: 8, borderColor: colors.edge },
  said: { flex: 1 },
  fold: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, minWidth: 22, height: 20, borderRadius: 10 },
  folded: { paddingHorizontal: 7, backgroundColor: colors.active },
  count: { fontVariant: ['tabular-nums'] },
  head: { paddingLeft: INSET + GAP, paddingRight: side, paddingTop: 16, paddingBottom: 8 },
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
