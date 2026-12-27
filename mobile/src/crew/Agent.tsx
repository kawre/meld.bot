import { memo, type ReactNode } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { dot, fade, radius, row, veil } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { LEAD, useAgent } from '../../../src/lib/agents'
import type { Chat } from '../../../src/types'
import { Face } from '../Face'
import { colors } from '../theme'
import { Dot } from '../ui/Dot'
import { Held } from '../ui/Held'
import { accessOf, type HeldAction } from '../ui/held-types'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { WorkMark } from './WorkMark'

const LARGE_TEXT = 1.4
const RING = 2
const MARGIN = 8

type State = { id: string; chat?: Chat; unread: boolean; asking: boolean; working: boolean }
type Open = State & { actionsOf(id: string, any: boolean): HeldAction[] }
type Movable = State & { place?: string; actions: HeldAction[]; lifted?: boolean }

const topicOf = (chat?: Chat) => chat?.title || t('New chat')

function useAbout({ id, chat, unread, asking, working }: State, place?: string) {
  const { name, role } = useAgent(id)
  return [name, role, place, topicOf(chat), asking && t('Waits for you'), working && t('Working'), unread && t('New reply')].filter(Boolean).join(', ')
}

const hrefOf = (id: string, chat?: Chat) => ({ pathname: '/chat', params: chat ? { id: chat.id } : { agent: id } }) as const

function AgentFace({ id, size, unread, lifted }: { id: string; size: number; unread: boolean; lifted?: boolean }) {
  const ring = { borderColor: lifted ? colors.raised : colors.paper }
  return (
    <View>
      <Face agent={id} size={size} variant="flat" />
      {id === LEAD && <View style={[styles.star, ring]}><Icon name="star" size={10} color={colors.white} fixed /></View>}
      {unread && <View style={[styles.dot, ring]}><Dot /></View>}
    </View>
  )
}

const Tag = ({ text, style }: { text: string; style?: object }) => (
  <View style={[styles.tag, style]}><Label kind="footnote" numberOfLines={1} style={styles.tagText}>{text}</Label></View>
)

function TileLook({ id, chat, unread, asking, working, lifted }: State & { lifted?: boolean }) {
  const { name, role, color } = useAgent(id)
  return (
    <>
      {working && <WorkMark color={color} />}
      <AgentFace id={id} size={68} unread={unread} lifted={lifted} />
      <Label kind="subheadline" numberOfLines={1} style={styles.tileName}>{name}</Label>
      <Tag text={asking ? t('Waits for you') : role || topicOf(chat)} style={styles.whole} />
    </>
  )
}

function RowLook({ id, chat, unread, asking, working, lifted, inset, trail }: State & { lifted?: boolean; inset?: number; trail?: ReactNode }) {
  const { name, role, color } = useAgent(id)
  const large = useWindowDimensions().fontScale > LARGE_TEXT
  return (
    <>
      {working && <WorkMark color={color} inset={inset} />}
      <AgentFace id={id} size={48} unread={unread} lifted={lifted} />
      <View style={styles.body}>
        <View style={large ? styles.stacked : styles.top}>
          <Label numberOfLines={1} style={styles.name}>{name}</Label>
          {Boolean(role) && <Tag text={role} style={large ? styles.whole : undefined} />}
        </View>
        <Label kind="subheadline" muted numberOfLines={1}>{asking ? t('Waits for you') : topicOf(chat)}</Label>
      </View>
      {trail}
    </>
  )
}

export const AgentTile = memo(function AgentTile({ actionsOf, ...state }: Open) {
  const { id, chat } = state
  return (
    <Held href={hrefOf(id, chat)} style={[styles.tile, styles.solid]} label={useAbout(state)} actions={actionsOf(id, Boolean(chat))}>
      <TileLook {...state} />
    </Held>
  )
})

export const AgentRow = memo(function AgentRow({ actionsOf, ...state }: Open) {
  const { id, chat } = state
  return (
    <Held href={hrefOf(id, chat)} style={[styles.row, styles.card, styles.solid]} label={useAbout(state)} actions={actionsOf(id, Boolean(chat))}>
      <RowLook {...state} />
    </Held>
  )
})

export const MovableTile = memo(function MovableTile({ place, actions, lifted, ...state }: Movable) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={useAbout(state, place)} {...accessOf(actions)}>
      <TileLook {...state} lifted={lifted} />
    </View>
  )
})

export const MovableRow = memo(function MovableRow({ place, actions, lifted, trail, ...state }: Movable & { trail: ReactNode }) {
  return (
    <View style={[styles.row, styles.movable]} accessible accessibilityLabel={useAbout(state, place)} {...accessOf(actions)}>
      <RowLook {...state} lifted={lifted} inset={MARGIN} trail={trail} />
    </View>
  )
})

const styles = StyleSheet.create({
  tile: { width: '100%', alignItems: 'center', gap: 5, paddingVertical: 10, paddingHorizontal: 6, borderRadius: radius.large, borderCurve: 'continuous' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: row.phone.large, marginVertical: 1, paddingVertical: 6 },
  card: { marginHorizontal: MARGIN, paddingHorizontal: 12, borderRadius: radius.large, borderCurve: 'continuous' },
  movable: { paddingLeft: MARGIN + 12 },
  solid: { backgroundColor: colors.paper },
  body: { flex: 1, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stacked: { alignItems: 'flex-start', gap: 2 },
  name: { flexShrink: 1, fontWeight: '600', letterSpacing: -0.2 },
  tileName: { maxWidth: '100%', fontWeight: '500' },
  tag: { flexShrink: 1, maxWidth: '54%', paddingVertical: 2, paddingHorizontal: 7, borderRadius: 7, borderCurve: 'continuous', backgroundColor: fade(colors.ink, veil.hover) },
  whole: { maxWidth: '100%' },
  tagText: { color: fade(colors.ink, 0.78), fontWeight: '500' },
  star: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: RING,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  dot: { position: 'absolute', top: -RING, right: -RING, borderWidth: RING, borderRadius: dot / 2 + RING },
})
