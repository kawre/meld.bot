import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, type View } from 'react-native'
import { useCompetingGestures, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  measure, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useFrameCallback, useSharedValue, withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets'
import { row } from '../../../src/design/tokens'
import type { Layout } from '../../../src/lib/layout'
import { haptics } from '../haptics'
import { isIOS } from '../theme'
import { useInsets } from '../ui/insets'
import { barHeight, listTop } from '../ui/Page'
import { drop, groupSpan, type Held, keyOf, type Line, linesOf, nearest, placeAt, restOf, type Slot, slotsOf, withHeld } from './lines'

/** Width of the grip at the right edge. */
export const GRIP = 60
/** The rest of the row must be held, so the list can still be scrolled. */
const HOLD = 260
/** The list scrolls by itself only when the finger gets this close to the top row or the bottom bar. */
const NEAR = 20
/** This much further it scrolls the fastest, at SPEED points per second. */
const EDGE = 80
/** When the row was picked up at an edge, only this much movement towards it scrolls the list. */
const TOWARDS = 16
const SPEED = 720
const SETTLE = { duration: 180 }
/** The same as the rows in `Crew.tsx`, which move apart in this time. */
export const FLOW = 200

type Drag = {
  held: Held
  /** From where and to where: places in the list without the lifted item. */
  from: number
  index: number
  /** Space above the list: groups fold around the finger, and the lifted header stays where it was. */
  pad: number
  /** Height of the list before lifting. Without it a shorter list would scroll by itself. */
  tall: number
  /** The card is already gliding into place. */
  landing?: boolean
  /**
   * Groups unfold again and the released one stays where it was on the screen: the list scrolls by exactly as much
   * as the content above it has grown. `shift` is the remainder when the list cannot scroll that far.
   */
  opening?: { from: number; to: number; shift: number }
}

/**
 * Dragging agents and groups. The gesture belongs to the whole list, not to rows, because those change place meanwhile.
 * The card follows the finger outside React; React only draws the new place in the list.
 */
export function useCrewDrag(layout: Layout, change: (edit: (layout: Layout) => Layout) => void, editing: boolean) {
  const { top: safeTop, bottom: safeBottom } = useInsets()
  // A number, not a function: code on the UI thread cannot call ordinary functions, or the app closes.
  const head = listTop(safeTop)
  const root = useAnimatedRef<View>()
  const scroller = useAnimatedRef<Animated.ScrollView>()
  const [drag, setDrag] = useState<Drag | null>(null)
  const heights = useRef(new Map<string, number>())
  const heightOf = ({ key, kind }: Line) => heights.current.get(key) ?? (kind === 'agent' || kind === 'pinned' ? 78 : row.phone.medium)

  const lines = linesOf(layout, editing)
  const rest = drag && restOf(lines, drag.held)
  const held = drag && lines.find(({ key }) => key === keyOf(drag.held))
  const target = drag && rest && placeAt(rest, drag.index, drag.held)
  const latest = useRef({ layout, change, lines, drag, lift, release, settle })
  useLayoutEffect(() => {
    latest.current = { layout, change, lines, drag, lift, release, settle }
  })
  // Stable functions, so the gesture is not recreated while dragging.
  const onLift = useCallback((y: number, at: number, screen: number) => latest.current.lift(y, at, screen), [])
  const onRelease = useCallback((canceled: boolean) => latest.current.release(canceled), [])
  const onSettle = useCallback((canceled: boolean, reach: number, base: number) => latest.current.settle(canceled, reach, base), [])

  /** The lifted item is already where it will land. */
  const shown = held && rest && !drag.opening ? withHeld(rest, drag.index, held) : lines
  /** The group the agent will go to. */
  const aim = drag?.held.kind === 'agent' && target ? groupSpan(shown, target.place, heightOf) : null

  /** While moving groups, only the name of each remains. */
  const folded = drag?.held.kind === 'group' && !drag.opening

  const active = useSharedValue(false)
  /** The finger on the screen; `offset` is the distance from it to the top of the card. */
  const finger = useSharedValue(0)
  const offset = useSharedValue(0)
  /** How far the top of the list is above the top of the screen; edge scrolling changes it, and sometimes the system. */
  const scrolled = useSharedValue(0)
  /** The list is scrolling by itself right now. */
  const pulled = useSharedValue(false)
  const origin = useSharedValue(0)
  const start = useSharedValue({ y: 0, finger: 0 })
  const slots = useSharedValue<Slot[]>([])
  const size = useSharedValue({ view: 0, list: 0 })
  /**
   * The same on the React side. The phone writes to `size` later but reads it right away, so adding
   * one measurement to `size.value` lost the other and the list thought the screen had zero height.
   */
  const sizes = useRef({ view: 0, list: 0 })
  const measured = (next: Partial<typeof sizes.current>) => {
    sizes.current = { ...sizes.current, ...next }
    size.value = sizes.current
  }
  const blank = useSharedValue(0)
  /** Scroll position while groups unfold. */
  const glide = useSharedValue<number | null>(null)
  const lowest = isIOS ? -safeTop : 0
  // On iPhone the list reaches under the bottom bar, and this inset already includes it. Android moves it away by itself.
  const under = isIOS ? safeBottom : 0

  function lift(y: number, at: number, screen: number) {
    // Whoever grabs the next row need not wait for the previous one to arrive.
    if (latest.current.drag && (!latest.current.drag.landing || latest.current.drag.opening)) return
    let top = 0
    const line = latest.current.lines.find((one) => {
      const height = heightOf(one)
      if (y < top + height) return true
      top += height
    })
    if (line?.kind !== 'agent' && line?.kind !== 'group') return
    const held: Held = line.kind === 'agent' ? { kind: 'agent', id: line.id } : { kind: 'group', id: line.group.id }
    const { lines } = latest.current
    const without = restOf(lines, held)
    const from = restOf(lines.slice(0, lines.indexOf(line)), held).length
    const pad = top - heightAbove(without, from)
    Keyboard.dismiss()
    haptics.lifted()
    slots.value = slotsOf(without, held, heightOf, pad)
    // The top of the list on the screen follows from where the finger is in both coordinate systems, so it does not depend on the measured scroll.
    scrolled.value = screen + head - (at - y)
    offset.value = top - y - screen
    blank.value = pad
    active.value = true
    const next = { held, from, index: from, pad, tall: sizes.current.list }
    latest.current.drag = next
    setDrag(next)
  }
  function hover(index: number) {
    const { drag: now } = latest.current
    if (!now || now.landing) return
    latest.current.drag = { ...now, index }
    setDrag(latest.current.drag)
  }
  /** Asks the UI thread where the card is. That way, with a quick movement, the answer comes after the writes from `lift`. */
  function release(canceled: boolean) {
    scheduleOnUI(() => {
      'worklet'
      active.value = false
      scheduleOnRN(onSettle, canceled, offset.value, finger.value + scrolled.value - head)
    })
  }
  /** `base` is the finger on the list, and `reach` the distance from it to the top of the card. */
  function settle(canceled: boolean, reach: number, base: number) {
    const { drag: now, change, layout, lines } = latest.current
    if (!now || now.landing) return
    const without = restOf(lines, now.held)
    // Recalculated, because the finger's last movement may not have reached React yet.
    const spots = slotsOf(without, now.held, heightOf, now.pad)
    const { index, top } = nearest(spots, canceled ? now.pad + heightAbove(without, now.from) : base + reach)
    const landed = { ...now, index, landing: true }
    latest.current.drag = landed
    setDrag(landed)
    if (!canceled) {
      const to = placeAt(without, index, now.held)
      // Dropping in the same place saves nothing.
      if (JSON.stringify(drop(layout, now.held, to)) !== JSON.stringify(layout)) change((fresh) => drop(fresh, now.held, to))
    }
    haptics.dropped()
    offset.value = withTiming(top - base, SETTLE, (done) => {
      if (done) scheduleOnRN(land, now.held)
    })
  }
  const heightAbove = (all: Line[], index: number) => all.slice(0, index).reduce((sum, line) => sum + heightOf(line), 0)
  function land(held: Held) {
    const { drag: now, lines } = latest.current
    const at = lines.findIndex(({ key }) => key === keyOf(held))
    if (held.kind !== 'group' || !now || at < 0) return finish()
    const before = now.pad + heightAbove(restOf(lines, held), now.index)
    const after = heightAbove(lines, at)
    const most = Math.max(lowest, head + heightAbove(lines, lines.length) + 8 + under - sizes.current.view)
    const from = scrolled.value
    const to = Math.max(lowest, Math.min(most, from + after - before))
    const next = { ...now, opening: { from, to, shift: after - before - (to - from) } }
    latest.current.drag = next
    setDrag(next)
  }
  const opening = drag?.opening
  // Starts together with the rows, only once the list has unfolded.
  useLayoutEffect(() => {
    if (!opening) return
    const { from, to, shift } = opening
    scheduleOnUI(() => {
      'worklet'
      glide.value = from
      offset.value = withTiming(offset.value + shift, { duration: FLOW })
      glide.value = withTiming(to, { duration: FLOW }, (done) => {
        if (done) scheduleOnRN(finish)
      })
    })
  }, [opening])
  useAnimatedReaction(() => glide.value, (now, before) => {
    if (now !== null && before !== null && now !== before) scrollTo(scroller, 0, now, false)
  })
  function finish() {
    active.value = false
    latest.current.drag = null
    setDrag(null)
  }

  // The layout may have changed on another device: places are recalculated, and a removed item is no longer held.
  const known = Boolean(held)
  useLayoutEffect(() => {
    if (drag && !known) finish()
    else if (drag && !drag.landing) slots.value = slotsOf(rest!, drag.held, heightOf, drag.pad)
  }, [layout, known])
  useEffect(() => {
    if (!editing) finish()
  }, [editing])

  useAnimatedReaction(
    () => (active.value && slots.value.length > 0 ? nearest(slots.value, finger.value + offset.value + scrolled.value - head).index : -1),
    (now, before) => {
      if (now >= 0 && now !== before) scheduleOnRN(hover, now)
    },
    [head],
  )

  const { setActive } = useFrameCallback(({ timeSincePreviousFrame }) => {
    pulled.value = false
    if (!active.value) return
    const at = finger.value - origin.value
    const from = start.value.finger - origin.value
    const { view, list } = size.value
    if (view === 0) return
    const above = Math.min(safeTop + barHeight + NEAR, from - TOWARDS) - at
    const below = at - Math.max(view - under - NEAR, from + TOWARDS)
    const pull = above > 0 ? -above : below > 0 ? below : 0
    if (pull === 0) return
    // To the last spot, not to the end of the list: below folded groups there is empty space, and sometimes above them too.
    const last = slots.value.length > 0 ? slots.value[slots.value.length - 1].top : 0
    const most = Math.max(scrolled.value, head + Math.min(list, last + EDGE) + 8 + under - view)
    const least = Math.min(scrolled.value, lowest + blank.value)
    const step = Math.max(-1, Math.min(1, pull / EDGE)) * SPEED * Math.min(timeSincePreviousFrame ?? 16, 40) / 1000
    const next = Math.max(least, Math.min(most, scrolled.value + step))
    if (next === scrolled.value) return
    pulled.value = true
    scrolled.value = next
    scrollTo(scroller, 0, next, false)
  }, false)
  useEffect(() => setActive(drag !== null), [drag !== null])
  // The system can move the list as well, e.g. when the keyboard hides or the list gets shorter.
  const onScroll = useAnimatedScrollHandler(({ contentOffset }) => {
    if (!pulled.value) scrolled.value = contentOffset.y
  })

  const { onBegin, onActivate, onUpdate, onDeactivate } = useMemo(() => ({
    onBegin: ({ y, absoluteY }: { y: number; absoluteY: number }) => {
      'worklet'
      if (!active.value) start.value = { y, finger: absoluteY }
    },
    onActivate: ({ absoluteY }: { absoluteY: number }) => {
      'worklet'
      if (active.value) return
      finger.value = absoluteY
      origin.value = measure(root)?.pageY ?? 0
      scheduleOnRN(onLift, start.value.y, start.value.finger, origin.value)
    },
    onUpdate: ({ absoluteY }: { absoluteY: number }) => {
      'worklet'
      finger.value = absoluteY
    },
    onDeactivate: ({ canceled }: { canceled: boolean }) => {
      'worklet'
      scheduleOnRN(onRelease, canceled)
    },
  }), [])
  const grip = usePanGesture({ enabled: editing, onBegin, onActivate, onUpdate, onDeactivate, minDistance: 0, hitSlop: { right: 0, width: GRIP } })
  const whole = usePanGesture({ enabled: editing, onBegin, onActivate, onUpdate, onDeactivate, activateAfterLongPress: HOLD })
  const gesture = useCompetingGestures(grip, whole)

  return {
    root, scroller, onScroll, gesture, finger, offset, drag, folded, target, aim,
    /** Rows to draw. */
    lines: shown,
    topOf: (key: string) => heightAbove(latest.current.lines, latest.current.lines.findIndex((line) => line.key === key)),
    onLine: (key: string, height: number) => void heights.current.set(key, height),
    onView: (view: number) => measured({ view }),
    onList: (list: number) => measured({ list }),
  }
}
