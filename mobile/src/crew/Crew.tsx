import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import { useKeyboardState } from 'react-native-keyboard-controller'
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated'
import { fade, radius, row, veil } from '../../../src/design/tokens'
import { type Agent, useAgents } from '../../../src/lib/agents'
import { addGroup, editGroup, type Group, type Layout, move, placeOf, removeGroup, sectionsOf, shift, shiftGroup, togglePin } from '../../../src/lib/layout'
import type { Chat } from '../../../src/types'
import { haptics } from '../haptics'
import { AgentRow, MovableRow } from '../Rows'
import { colors, isIOS } from '../theme'
import { Dot } from '../ui/Dot'
import { Held } from '../ui/Held'
import type { HeldAction } from '../ui/held-types'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { usePageList } from '../ui/Page'
import { Row } from '../ui/Row'
import { Faces } from './Faces'
import { Grip } from './Grip'
import { GroupHead, headInset } from './GroupHead'
import { Lifted } from './Lifted'
import { keyOf, type Line } from './lines'
import { FLOW, useCrewDrag } from './useCrewDrag'

export const newGroupId = () => `g-${Date.now().toString(36)}`

/** Uchwytów dotyka cała lista, bo wiersz pod palcem w trakcie przeciągania zmienia miejsce i system mógłby zgubić dotyk. */
const touchOf = ({ kind }: Line) => (kind === 'add' ? 'auto' : kind === 'group' ? 'box-none' : 'none')

const grip = <Grip />

/** Wiersze zamieniają się miejscami spokojnie, a przy ograniczonym ruchu od razu. */
const flow = LinearTransition.duration(FLOW)
const appear = FadeIn.duration(180)
const vanish = FadeOut.duration(120)

type Props = {
  layout: Layout
  change(edit: (layout: Layout) => Layout): void
  editing: boolean
  stateOf(id: string): { chat?: Chat; unread: boolean }
  working: string[]
  /** Polecenia pod przytrzymaniem, gdy lista nie jest edytowana. */
  agentActions(id: string, any: boolean): HeldAction[]
  groupActions(group: Group): HeldAction[]
}

/** Przypięci, zespół i grupy. W trakcie edycji ta sama lista dostaje uchwyty i daje się przestawiać. */
export function Crew({ layout, change, editing, stateOf, working, agentActions, groupActions }: Props) {
  const agents = useAgents()
  const list = usePageList()
  const { root, scroller, onScroll, gesture, finger, offset, drag, folded, target, aim, lines, topOf, onLine, onView, onList } = useCrewDrag(layout, change, editing)
  const [naming, setNaming] = useState<string | null>(null)
  if (!editing && naming) setNaming(null)

  // iPhone sam odsłania pole nad klawiaturą, a Androidowi trzeba dodać miejsca i przewinąć.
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
  // W trakcie przeciągania układ się nie zmienia, więc wiersze nie rysują się od nowa z każdym nowym miejscem.
  const { moves, groupMoves } = useMemo(() => movesOf(layout, change, agents), [layout, change, agents])

  function draw(line: Line): ReactNode {
    switch (line.kind) {
      case 'pinned':
      case 'agent': {
        const { id } = line
        const state = { id, ...stateOf(id), working: working.includes(id) }
        if (!editing) return <AgentRow {...state} actionsOf={agentActions} />
        if (line.kind === 'pinned') return <MovableRow {...state} place="Przypięty" actions={moves(id)} />
        return <MovableRow {...state} place={nameOf(line.place)} trail={grip} actions={moves(id)} />
      }
      case 'title':
        return <Label kind="subheadline" muted accessibilityRole="header" style={styles.title}>Zespół</Label>
      case 'hole':
        return <Label kind="subheadline" muted style={styles.hole}>Pusta grupa</Label>
      case 'add':
        return (
          <Row
            size="medium"
            icon="addGroup"
            title="Nowa grupa"
            style={styles.add}
            onPress={() => {
              const id = newGroupId()
              change((now) => addGroup(now, id, 'Nowa grupa'))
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
            label={[name, 'grupa', fresh && 'nowa odpowiedź'].filter(Boolean).join(', ')}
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
  return (
    <View ref={root} collapsable={false} style={styles.root} onLayout={({ nativeEvent }) => onView(nativeEvent.layout.height)}>
      <Animated.ScrollView
        ref={scroller}
        {...list}
        contentContainerStyle={[list.contentContainerStyle, room > 0 && { paddingBottom: room }]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        // Przewijania nie wolno tu wyłączać na czas przeciągania: iPhone liczy wtedy od nowa odstęp od góry. Palec i tak trzyma gest.
        onScroll={onScroll}
        // Karta przy krawędzi przewija listę także za dolny pasek.
        scrollToOverflowEnabled
      >
        <GestureDetector gesture={gesture}>
          <View collapsable={false} style={drag && !drag.opening && { paddingTop: drag.pad, minHeight: drag.tall }} onLayout={({ nativeEvent }) => onList(nativeEvent.layout.height)}>
            {/* Jedno tło na całą grupę: przesuwa się razem z agentem do następnej. */}
            {aim && <Animated.View layout={flow} entering={appear} exiting={vanish} pointerEvents="none" style={[styles.aim, { top: aim.top + 10, height: aim.height - 6 }]} />}
            <LayoutAnimationConfig skipEntering>
              {lines.map((line) => (
                <Animated.View
                  key={line.key}
                  pointerEvents={editing ? touchOf(line) : 'auto'}
                  layout={flow}
                  entering={appear}
                  exiting={vanish}
                  onLayout={({ nativeEvent }) => onLine(line.key, nativeEvent.layout.height)}
                >
                  <View style={line.key === heldKey && styles.covered} pointerEvents={editing ? touchOf(line) : 'auto'}>{draw(line)}</View>
                  {line.key === heldKey && <View style={[styles.mark, line.kind === 'group' && { top: 2 + headInset, bottom: 2 - headInset }]} />}
                </Animated.View>
              ))}
            </LayoutAnimationConfig>
          </View>
        </GestureDetector>
      </Animated.ScrollView>
      {held && <Lifted key={held.key} finger={finger} offset={offset} inset={held.kind === 'group' ? headInset : 0}>{draw(held)}</Lifted>}
    </View>
  )
}

/** To samo co przeciąganie, ale poleceniami czytnika ekranu. Mówi, gdzie element trafił. */
function movesOf(layout: Layout, change: Props['change'], agents: Record<string, Agent>) {
  const steps = (edit: (layout: Layout, step: 1 | -1) => Layout, spotOf: (layout: Layout) => string): HeldAction[] =>
    ([['Przesuń wyżej', -1], ['Przesuń niżej', 1]] as const).flatMap(([title, step]) => {
      const next = edit(layout, step)
      if (next === layout) return []
      return [{ title, onPress: () => {
        change((now) => edit(now, step))
        AccessibilityInfo.announceForAccessibility(spotOf(next))
      } }]
    })
  const spot = (ids: string[], id: string) => `Miejsce ${ids.indexOf(id) + 1} z ${ids.length}`
  const groupMoves = kept((id) => steps((now, step) => shiftGroup(now, id, step), ({ groups }) => spot(groups.map((group) => group.id), id)))
  const moves = kept((id) => {
    const place = placeOf(layout, id)
    const to = (where: string, title: string): HeldAction => ({ title, onPress: () => {
      change((now) => move(now, id, where))
      AccessibilityInfo.announceForAccessibility(`${agents[id].name}: ${title}`)
    } })
    const others = layout.groups.filter((group) => group.id !== place)
    return [
      ...steps((now, step) => shift(now, id, step), (now) => spot(sectionsOf(now).find(({ agents }) => agents.includes(id))!.agents, id)),
      ...(others.length > 0 ? [{ title: 'Przenieś do grupy', items: others.map((group) => to(group.id, group.name)) }] : []),
      ...(layout.groups.some((group) => group.id === place) ? [to('main', 'Wyjmij z grupy')] : []),
      {
        title: place === 'pinned' ? 'Odepnij' : 'Przypnij',
        onPress: () => change((now) => togglePin(now, id)),
      },
    ]
  })
  return { moves, groupMoves }
}

/** Te same polecenia dla tego samego wiersza, dopóki nie zmieni się układ. */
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
  title: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6 },
  group: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 8, minHeight: row.phone.medium, paddingHorizontal: 20, paddingTop: 16 },
  name: { flexShrink: 1 },
  hole: { paddingHorizontal: 20, paddingVertical: 8, opacity: 0.6 },
  covered: { opacity: 0 },
  add: { marginTop: 8 },
  aim: { position: 'absolute', left: 8, right: 8, borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: fade(colors.ink, veil.soft) },
  mark: { position: 'absolute', top: 2, bottom: 2, left: 8, right: 8, borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: fade(colors.ink, veil.hover) },
})
