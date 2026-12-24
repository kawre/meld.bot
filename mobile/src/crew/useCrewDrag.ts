import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, useWindowDimensions, type View } from 'react-native'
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
import { gridOf } from './grid'
import {
  drop, groupSpan, type Held, isPin, keyOf, landingOf, type Line, lineAt, linesOf, nearest, pinsHeight, placeAt, restOf, type Sizes, type Slot, slotsOf, type Spot, tilesIn,
  topAt, withHeld,
} from './lines'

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
export const NEST = 64

type Point = { x: number; y: number }
type Moved = { absoluteX: number; absoluteY: number }
type Touch = Point & { across: number; finger: number }

type Drag = {
  held: Held
  /** From where and to where: places in the list without the lifted item. */
  from: Spot
  spot: Spot
  /** Space above the list: groups fold around the finger, and the lifted header stays where it was. */
  pad: number
  /** Height of the list before lifting. Without it a shorter list would scroll by itself. */
  tall: number
  kept: number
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
  const { width, fontScale } = useWindowDimensions()
  const scale = Math.max(1, fontScale)
  const heights = useRef(new Map<string, number>())
  const usual = useRef({ row: row.phone.large + 2, tile: 138 })
  const heightOf = (line: Line) => heights.current.get(line.key) ?? (line.kind === 'agent' ? usual.current.row : isPin(line) ? NEST : row.phone.medium)
  const sizesOf = (held?: Held, kept = 0): Sizes => ({
    width, scale, tile: usual.current.tile, row: (held && heights.current.get(keyOf(held))) ?? usual.current.row, kept, heightOf,
  })

  const lines = linesOf(layout, editing)
  const rest = drag && restOf(lines, drag.held)
  const held = drag && lines.find(({ key }) => key === keyOf(drag.held))
  const target = drag && rest && placeAt(rest, drag.spot, drag.held)
  const kept = drag && !drag.landing ? drag.kept : 0
  const latest = useRef({ layout, change, lines, drag, lift, release, settle })
  useLayoutEffect(() => {
    latest.current = { layout, change, lines, drag, lift, release, settle }
  })
  // Stable functions, so the gesture is not recreated while dragging.
  const onLift = useCallback((touch: Touch, screen: Point) => latest.current.lift(touch, screen), [])
  const onRelease = useCallback((canceled: boolean) => latest.current.release(canceled), [])
  const onSettle = useCallback((canceled: boolean, reach: Point, base: Point) => latest.current.settle(canceled, reach, base), [])

  /** The lifted item is already where it will land. */
  const shown = held && rest && !drag.opening ? withHeld(rest, drag.spot, held) : lines
  /** The group the agent will go to. */
  const aim = drag?.held.kind === 'agent' && target ? groupSpan(shown, target.place, sizesOf(drag.held, kept)) : null

  /** While moving groups, only the name of each remains. */
  const folded = drag?.held.kind === 'group' && !drag.opening

  const active = useSharedValue(false)
  /** The finger on the screen; `offset` is the distance from it to the top of the card. */
  const finger = useSharedValue(0)
  const offset = useSharedValue(0)
  const across = useSharedValue(0)
  const shift = useSharedValue(0)
  /** How far the top of the list is above the top of the screen; edge scrolling changes it, and sometimes the system. */
  const scrolled = useSharedValue(0)
  /** The list is scrolling by itself right now. */
  const pulled = useSharedValue(false)
  const origin = useSharedValue(0)
  const start = useSharedValue<Touch>({ x: 0, y: 0, across: 0, finger: 0 })
  const slots = useSharedValue<Slot[]>([])
  const size = useSharedValue({ view: 0, list: 0 })
  /**
   * The same on the React side. The phone writes to `size` later but reads it right away, so adding
   * one measurement to `size.value` lost the other and the list thought the screen had zero height.
   */
  const measures = useRef({ view: 0, list: 0 })
  const measured = (next: Partial<typeof measures.current>) => {
    measures.current = { ...measures.current, ...next }
    size.value = measures.current
  }
  const blank = useSharedValue(0)
  /** Scroll position while groups unfold. */
  const glide = useSharedValue<number | null>(null)
  const lowest = isIOS ? -safeTop : 0
  // On iPhone the list reaches under the bottom bar, and this inset already includes it. Android moves it away by itself.
  const under = isIOS ? safeBottom : 0

  function lift({ x, y, finger: at }: Touch, screen: Point) {
    // Whoever grabs the next row need not wait for the previous one to arrive.
    if (latest.current.drag && (!latest.current.drag.landing || latest.current.drag.opening)) return
    const { lines } = latest.current
    const line = lineAt(lines, x, y, sizesOf())
    if (line?.kind !== 'agent' && line?.kind !== 'pinned' && line?.kind !== 'group') return
    const held: Held = line.kind === 'group' ? { kind: 'group', id: line.group.id } : { kind: 'agent', id: line.id }
    const pinned = line.kind === 'pinned'
    const sizes = sizesOf(held, pinned ? pinsHeight(lines, sizesOf()) : 0)
    const without = restOf(lines, held)
    const from = { index: restOf(lines.slice(0, lines.indexOf(line)), held).length, pinned }
    const top = topAt(lines, lines.indexOf(line), sizes)
    const pad = line.kind === 'group' ? top - topAt(without, from.index, sizes) : 0
    const seat = pinned ? landingOf(without, from, line, sizes) : { top, x }
    Keyboard.dismiss()
    haptics.lifted()
    slots.value = slotsOf(without, held, sizes, pad)
    // The top of the list on the screen follows from where the finger is in both coordinate systems, so it does not depend on the measured scroll.
    scrolled.value = screen.y + head - (at - y)
    offset.value = seat.top - y - screen.y
    shift.value = seat.x - x - screen.x
    blank.value = pad
    active.value = true
    const next = { held, from, spot: from, pad, tall: measures.current.list, kept: sizes.kept }
    latest.current.drag = next
    setDrag(next)
  }
  function hover(index: number, pinned: boolean) {
    const { drag: now } = latest.current
    if (!now || now.landing) return
    latest.current.drag = { ...now, spot: { index, pinned } }
    setDrag(latest.current.drag)
  }
  /** Asks the UI thread where the card is. That way, with a quick movement, the answer comes after the writes from `lift`. */
  function release(canceled: boolean) {
    scheduleOnUI(() => {
      'worklet'
      active.value = false
      scheduleOnRN(onSettle, canceled, { x: shift.value, y: offset.value }, { x: across.value, y: finger.value + scrolled.value - head })
    })
  }
  /** `base` is the finger on the list, and `reach` the distance from it to the top of the card. */
  function settle(canceled: boolean, reach: Point, base: Point) {
    const { drag: now, change, layout, lines } = latest.current
    if (!now || now.landing) return
    const without = restOf(lines, now.held)
    // Recalculated, because the finger's last movement may not have reached React yet.
    const spots = slotsOf(without, now.held, sizesOf(now.held, now.kept), now.pad)
    const { index, pinned } = canceled ? now.from : nearest(spots, base.y + reach.y, base.x + reach.x)
    const spot = { index, pinned }
    const line = lines.find(({ key }) => key === keyOf(now.held))
    if (!line) return finish()
    const { top, x } = landingOf(without, spot, line, sizesOf(now.held))
    const landed = { ...now, spot, landing: true }
    latest.current.drag = landed
    setDrag(landed)
    if (!canceled) {
      const to = placeAt(without, spot, now.held)
      // Dropping in the same place saves nothing.
      if (JSON.stringify(drop(layout, now.held, to)) !== JSON.stringify(layout)) change((fresh) => drop(fresh, now.held, to))
    }
    haptics.dropped()
    if (pinned) shift.value = withTiming(x - base.x, SETTLE)
    offset.value = withTiming(now.pad + top - base.y, SETTLE, (done) => {
      if (done) scheduleOnRN(land, now.held)
    })
  }
  const heightAbove = (all: Line[], index: number) => topAt(all, index, sizesOf())
  function land(held: Held) {
    const { drag: now, lines } = latest.current
    const at = lines.findIndex(({ key }) => key === keyOf(held))
    if (held.kind !== 'group' || !now || at < 0) return finish()
    const before = now.pad + heightAbove(restOf(lines, held), now.spot.index)
    const after = heightAbove(lines, at)
    const most = Math.max(lowest, head + heightAbove(lines, lines.length) + 8 + under - measures.current.view)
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
    else if (drag && !drag.landing) slots.value = slotsOf(rest!, drag.held, sizesOf(drag.held, kept), drag.pad)
  }, [layout, known])
  useEffect(() => {
    if (!editing) finish()
  }, [editing])

  useAnimatedReaction(
    () => (active.value && slots.value.length > 0 ? nearest(slots.value, finger.value + offset.value + scrolled.value - head, across.value + shift.value) : null),
    (now, before) => {
      if (now && (now.index !== before?.index || now.pinned !== before.pinned)) scheduleOnRN(hover, now.index, now.pinned)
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
    onBegin: ({ x, y, absoluteX, absoluteY }: Moved & Point) => {
      'worklet'
      if (!active.value) start.value = { x, y, across: absoluteX, finger: absoluteY }
    },
    onActivate: ({ absoluteX, absoluteY }: Moved) => {
      'worklet'
      if (active.value) return
      finger.value = absoluteY
      across.value = absoluteX
      const seat = measure(root)
      origin.value = seat?.pageY ?? 0
      scheduleOnRN(onLift, start.value, { x: seat?.pageX ?? 0, y: origin.value })
    },
    onUpdate: ({ absoluteX, absoluteY }: Moved) => {
      'worklet'
      finger.value = absoluteY
      across.value = absoluteX
    },
    onDeactivate: ({ canceled }: { canceled: boolean }) => {
      'worklet'
      scheduleOnRN(onRelease, canceled)
    },
  }), [])
  const grip = usePanGesture({ enabled: editing, onBegin, onActivate, onUpdate, onDeactivate, minDistance: 0, hitSlop: { right: 0, width: GRIP, top: -pinsHeight(lines, sizesOf()) } })
  const whole = usePanGesture({ enabled: editing, onBegin, onActivate, onUpdate, onDeactivate, activateAfterLongPress: HOLD })
  const gesture = useCompetingGestures(grip, whole)

  const grid = gridOf(tilesIn(shown), width, scale)
  const sizes = sizesOf(drag?.held)
  return {
    root, scroller, onScroll, gesture, finger, offset, across, shift, drag, folded, target, aim, grid, kept,
    card: { width, cell: grid.cell, rise: (sizes.row - sizes.tile) / 2 },
    /** Rows to draw. */
    lines: shown,
    topOf: (key: string) => heightAbove(latest.current.lines, latest.current.lines.findIndex((line) => line.key === key)),
    onLine: ({ key, kind }: Line, height: number) => {
      if (kind === 'pinned') usual.current.tile = height
      else heights.current.set(key, height)
      if (kind === 'agent') usual.current.row = height
    },
    onView: (view: number) => measured({ view }),
    onList: (list: number) => measured({ list }),
  }
}
