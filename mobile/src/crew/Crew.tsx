import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import { useKeyboardState } from 'react-native-keyboard-controller'
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated'
import { fade, radius, row, veil } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { type Agent, useAgents } from '../../../src/lib/agents'
import { addGroup, editGroup, type Group, type Layout, LOOSE, move, placeOf, removeGroup, sectionsOf, shift, shiftGroup, togglePin } from '../../../src/lib/layout'
import type { Chat } from '../../../src/types'
import { haptics } from '../haptics'
import { colors, isIOS } from '../theme'
import { Dot } from '../ui/Dot'
import { Held } from '../ui/Held'
import type { HeldAction } from '../ui/held-types'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { usePageList } from '../ui/Page'
import { Row } from '../ui/Row'
import { AgentRow, AgentTile, MovableRow, MovableTile } from './Agent'
import { Faces } from './Faces'
import { TILE } from './grid'
import { Grip } from './Grip'
import { GroupHead, headInset } from './GroupHead'
import { Lifted } from './Lifted'
import { isPin, keyOf, type Line } from './lines'
import { FLOW, NEST, useCrewDrag } from './useCrewDrag'

export const newGroupId = () => `g-${Date.now().toString(36)}`

/** The whole list handles the grips, because the row under the finger changes place while dragging and the system could lose the touch. */
const touchOf = ({ kind }: Line) => (kind === 'add' ? 'auto' : kind === 'group' ? 'box-none' : 'none')

const grip = <Grip />

/** Rows swap places smoothly, or instantly with reduced motion. */
const flow = LinearTransition.duration(FLOW)
const appear = FadeIn.duration(180)
const vanish = FadeOut.duration(120)

type Props = {
  layout: Layout
  change(edit: (layout: Layout) => Layout): void
  editing: boolean
  stateOf(id: string): { chat?: Chat; unread: boolean; asking: boolean }
  working: string[]
  /** Long-press actions when the list is not being edited. */
  agentActions(id: string, any: boolean): HeldAction[]
  groupActions(group: Group): HeldAction[]
}

/** Pinned agents and groups. While editing, the same list gets grips and can be rearranged. */
export function Crew({ layout, change, editing, stateOf, working, agentActions, groupActions }: Props) {
  const agents = useAgents()
  const list = usePageList()
  const { root, scroller, onScroll, gesture, finger, offset, across, shift, drag, folded, target, aim, grid, kept, card, lines, topOf, onLine, onView, onList } = useCrewDrag(layout, change, editing)
  const [naming, setNaming] = useState<string | null>(null)
  if (!editing && naming) setNaming(null)

  // iPhone reveals the field above the keyboard by itself; Android needs extra space and scrolling.
  const keyboard = useKeyboardState(({ height }) => (isIOS ? 0 : height))
  const room = naming ? keyboard : 0
  useEffect(() => {
    if (room > 0) scroller.current?.scrollTo({ y: topOf(keyOf({ kind: 'group', id: naming! })) })
  }, [room > 0])

  const fold = useCallback(({ id, collapsed }: Group) => {
    haptics.chosen()
    change((now) => editGroup(now, id, { collapsed: !collapsed }))
  }, [change])

  const nameOf = (place: string) => layout.groups.find(({ id }) => id === place)?.name
  // The layout does not change while dragging, so rows are not redrawn with every new position.
  const { moves, groupMoves } = useMemo(() => movesOf(layout, change, agents), [layout, change, agents])

  function draw(line: Line, lifted = false): ReactNode {
    switch (line.kind) {
      case 'pinned':
      case 'agent': {
        const { id } = line
        const state = { id, ...stateOf(id), working: working.includes(id) }
        if (line.kind === 'pinned') {
          if (!editing) return <AgentTile {...state} actionsOf={agentActions} />
          return <MovableTile {...state} place={t('pinned')} actions={moves(id)} lifted={lifted} />
        }
        if (!editing) return <AgentRow {...state} actionsOf={agentActions} />
        return <MovableRow {...state} place={nameOf(line.place)} trail={grip} actions={moves(id)} lifted={lifted} />
      }
      case 'hole':
        if (isPin(line)) return <View style={styles.nest}><Label kind="footnote" muted>{t('Drop here to pin')}</Label></View>
        return <Label kind="subheadline" muted style={styles.hole}>{t('Empty group')}</Label>
      case 'add':
        return (
          <Row
            size="medium"
            icon="addGroup"
            title={t('New group')}
            style={styles.add}
            onPress={() => {
              const id = newGroupId()
              change((now) => addGroup(now, id, t('New group')))
              setNaming(id)
            }}
          />
        )
      case 'group': {
        const { group } = line
        const { id, name, collapsed } = group
        if (editing) {
          return (
            <GroupHead
              group={group}
              folded={folded}
              naming={naming === id}
              aimed={drag?.held.kind === 'agent' && target?.place === id}
              actions={groupMoves(id)}
              onFold={() => fold(group)}
              onName={() => setNaming(id)}
              onNamed={(next) => {
                setNaming((now) => (now === id ? null : now))
                if (next && next !== name) change((now) => editGroup(now, id, { name: next }))
              }}
              onRemove={() => change((now) => removeGroup(now, id))}
            />
          )
        }
        const fresh = collapsed && group.agents.find((one) => stateOf(one).unread)
        return (
          <Held
            style={styles.group}
            actions={groupActions(group)}
            onPress={() => fold(group)}
            expanded={!collapsed}
            label={[name, t('group'), fresh && t('new reply')].filter(Boolean).join(', ')}
          >
            <Label kind="subheadline" muted numberOfLines={1} style={styles.name}>{name}</Label>
            {collapsed && <Faces agents={group.agents} />}
            <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size={12} color={colors.muted} />
            {fresh && <Dot color={agents[fresh].color} />}
          </Held>
        )
      }
    }
  }

  const heldKey = drag && keyOf(drag.held)
  const held = lines.find(({ key }) => key === heldKey)
  const pins = lines.filter(isPin)
  const tiled = pins.some(({ kind }) => kind === 'pinned')
  const seat = (line: Line) => (
    <Animated.View
      key={line.key}
      pointerEvents={editing ? touchOf(line) : 'auto'}
      layout={flow}
      entering={appear}
      exiting={vanish}
      style={line.kind === 'pinned' && { width: grid.cell }}
      onLayout={({ nativeEvent }) => onLine(line, nativeEvent.layout.height)}
    >
      <View style={line.key === heldKey && styles.covered} pointerEvents={editing ? touchOf(line) : 'auto'}>{draw(line)}</View>
      {line.key === heldKey && <View style={[styles.mark, line.kind === 'pinned' && styles.cell, line.kind === 'group' && { top: 2 + headInset, bottom: 2 - headInset }]} />}
    </Animated.View>
  )
  return (
    <View ref={root} collapsable={false} style={styles.root} onLayout={({ nativeEvent }) => onView(nativeEvent.layout.height)}>
      <Animated.ScrollView
        ref={scroller}
        {...list}
        contentContainerStyle={[list.contentContainerStyle, room > 0 && { paddingBottom: room }]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        // Scrolling must not be disabled here while dragging: iPhone then recalculates the top inset. The finger holds the gesture anyway.
        onScroll={onScroll}
        // A card at the edge scrolls the list past the bottom bar too.
        scrollToOverflowEnabled
      >
        <GestureDetector gesture={gesture}>
          <View collapsable={false} style={drag && !drag.opening && { paddingTop: drag.pad, minHeight: drag.tall }} onLayout={({ nativeEvent }) => onList(nativeEvent.layout.height)}>
            {/* One background for the whole group: it moves with the agent to the next one. */}
            {aim && <Animated.View layout={flow} entering={appear} exiting={vanish} pointerEvents="none" style={[styles.aim, { top: aim.top + 10, height: aim.height - 6 }]} />}
            <LayoutAnimationConfig skipEntering>
              {pins.length > 0 && (
                <Animated.View
                  key="pins"
                  pointerEvents={editing ? 'none' : 'auto'}
                  layout={flow}
                  entering={appear}
                  exiting={vanish}
                  style={[tiled ? styles.pins : styles.empty, tiled && { paddingLeft: grid.left }, { minHeight: kept }]}
                >
                  {!tiled && <View style={styles.ring} />}
                  {pins.map(seat)}
                </Animated.View>
              )}
              {lines.slice(pins.length).map(seat)}
            </LayoutAnimationConfig>
          </View>
        </GestureDetector>
      </Animated.ScrollView>
      {held && <Lifted key={held.key} finger={finger} offset={offset} inset={held.kind === 'group' ? headInset : 0} across={across} shift={shift} tile={held.kind === 'pinned' ? card : undefined}>{draw(held, true)}</Lifted>}
    </View>
  )
}

/** The same as dragging, but with screen reader actions. Announces where the item ended up. */
function movesOf(layout: Layout, change: Props['change'], agents: Record<string, Agent>) {
  const steps = (edit: (layout: Layout, step: 1 | -1) => Layout, spotOf: (layout: Layout) => string): HeldAction[] =>
    ([[t('Move up'), -1], [t('Move down'), 1]] as const).flatMap(([title, step]) => {
      const next = edit(layout, step)
      if (next === layout) return []
      return [{ title, onPress: () => {
        change((now) => edit(now, step))
        AccessibilityInfo.announceForAccessibility(spotOf(next))
      } }]
    })
  const spot = (ids: string[], id: string) => t('Place {place} of {total}', { place: ids.indexOf(id) + 1, total: ids.length })
  const groupMoves = kept((id) => steps((now, step) => shiftGroup(now, id, step), ({ groups }) => spot(groups.filter((group) => group.id !== LOOSE || group.agents.length > 0).map((group) => group.id), id)))
  const moves = kept((id) => {
    const place = placeOf(layout, id)
    const to = (where: string, title: string): HeldAction => ({ title, onPress: () => {
      change((now) => move(now, id, where))
      AccessibilityInfo.announceForAccessibility(`${agents[id].name}: ${title}`)
    } })
    const others = layout.groups.filter((group) => group.id !== place)
    return [
      ...steps((now, step) => shift(now, id, step), (now) => spot(sectionsOf(now).find(({ agents }) => agents.includes(id))!.agents, id)),
      ...(others.length > 0 ? [{ title: t('Move to group'), items: others.map((group) => to(group.id, group.name)) }] : []),
      {
        title: place === 'pinned' ? t('Unpin') : t('Pin'),
        onPress: () => change((now) => togglePin(now, id)),
      },
    ]
  })
  return { moves, groupMoves }
}

/** The same actions for the same row until the layout changes. */
function kept(make: (id: string) => HeldAction[]) {
  const known = new Map<string, HeldAction[]>()
  return (id: string) => {
    const own = known.get(id) ?? make(id)
    known.set(id, own)
    return own
  }
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  group: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 8, minHeight: row.phone.medium, paddingHorizontal: 20, paddingTop: 16 },
  name: { flexShrink: 1 },
  hole: { paddingHorizontal: 20, paddingVertical: 8, opacity: 0.6 },
  pins: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', gap: TILE.gap, paddingTop: TILE.above, paddingBottom: TILE.below },
  empty: { justifyContent: 'center' },
  nest: { minHeight: NEST, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 20 },
  ring: { position: 'absolute', top: 4, bottom: 4, left: 8, right: 8, borderRadius: radius.large, borderCurve: 'continuous', borderWidth: 1, borderColor: fade(colors.ink, 0.16) },
  covered: { opacity: 0 },
  add: { marginTop: 8 },
  aim: { position: 'absolute', left: 8, right: 8, borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: fade(colors.ink, veil.soft) },
  mark: { position: 'absolute', top: 2, bottom: 2, left: 8, right: 8, borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: fade(colors.ink, veil.hover) },
  cell: { top: 0, bottom: 0, left: 0, right: 0 },
})
