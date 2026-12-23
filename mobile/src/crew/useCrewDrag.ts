import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, type View } from 'react-native'
import { useCompetingGestures, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  measure, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useFrameCallback, useSharedValue, withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { row } from '../../../src/design/tokens'
import type { Layout } from '../../../src/lib/layout'
import { haptics } from '../haptics'
import { isIOS } from '../theme'
import { barHeight, listTop } from '../ui/Page'
import { drop, type Held, keyOf, type Line, linesOf, nearest, placeAt, restOf, type Slot, slotsOf } from './lines'

/** Szerokość uchwytu przy prawym brzegu. */
export const GRIP = 60
/** Resztę wiersza trzeba przytrzymać, żeby lista dalej dała się przewijać. */
const HOLD = 260
/** Tak blisko krawędzi lista sama się przewija, tym szybciej, im bliżej (punkty na sekundę). */
const EDGE = 90
const SPEED = 720
const SETTLE = { duration: 180 }
/** Dolny pasek na iPhonie leży na liście; Android odsuwa ją sam. */
const TABS = isIOS ? 49 : 0

type Drag = { held: Held; from: number; index: number; /** Karta dojeżdża już na miejsce. */ landing?: boolean }

/**
 * Przeciąganie agentów i grup. Gest należy do całej listy, a nie do wierszy, bo te w trakcie zmieniają miejsce.
 * Karta jedzie za palcem poza Reactem; React rysuje tylko nowe miejsce w liście.
 */
export function useCrewDrag(layout: Layout, change: (edit: (layout: Layout) => Layout) => void, editing: boolean) {
  const { top: safeTop, bottom: safeBottom } = useSafeAreaInsets()
  // Liczba, a nie funkcja: kod na wątku interfejsu nie może wołać zwykłych funkcji, bo aplikacja się zamyka.
  const head = listTop(safeTop)
  const root = useAnimatedRef<View>()
  const scroller = useAnimatedRef<Animated.ScrollView>()
  const [drag, setDrag] = useState<Drag | null>(null)
  const heights = useRef(new Map<string, number>())
  const heightOf = ({ key, kind }: Line) => heights.current.get(key) ?? (kind === 'agent' || kind === 'lead' ? 78 : row.phone.medium)

  const lines = linesOf(layout, editing)
  const rest = drag && restOf(lines, drag.held)
  const target = drag && rest && placeAt(rest, drag.index, drag.held)
  const latest = useRef({ layout, change, lines, drag, lift, release })
  useLayoutEffect(() => {
    latest.current = { layout, change, lines, drag, lift, release }
  })
  // Stałe funkcje, więc gest nie powstaje od nowa w trakcie przeciągania.
  const onLift = useCallback((y: number, at: number, screen: number) => latest.current.lift(y, at, screen), [])
  const onRelease = useCallback((canceled: boolean) => latest.current.release(canceled), [])

  const active = useSharedValue(false)
  /** Palec na ekranie, a `offset` to odległość od niego do góry karty. */
  const finger = useSharedValue(0)
  const offset = useSharedValue(0)
  /** O ile góra listy jest wyżej niż góra ekranu; zmienia ją tylko samo przewijanie przy krawędzi. */
  const scrolled = useSharedValue(0)
  const origin = useSharedValue(0)
  const start = useSharedValue({ y: 0, finger: 0 })
  const slots = useSharedValue<Slot[]>([])
  const size = useSharedValue({ view: 0, list: 0 })
  const lowest = isIOS ? -safeTop : 0
  const under = isIOS ? TABS + safeBottom : 0

  function lift(y: number, at: number, screen: number) {
    // Kto łapie następny wiersz, nie musi czekać, aż poprzedni dojedzie.
    if (latest.current.drag && !latest.current.drag.landing) return
    let top = 0
    const line = latest.current.lines.find((one) => {
      const height = heightOf(one)
      if (y < top + height) return true
      top += height
    })
    if (line?.kind !== 'agent' && line?.kind !== 'group') return
    const held: Held = line.kind === 'agent' ? { kind: 'agent', id: line.id } : { kind: 'group', id: line.group.id }
    const from = latest.current.lines.indexOf(line)
    Keyboard.dismiss()
    haptics.lifted()
    slots.value = slotsOf(restOf(latest.current.lines, held), held, heightOf)
    // Góra listy na ekranie wynika z tego, gdzie palec jest w obu układach, więc nie zależy od zmierzonego przewinięcia.
    scrolled.value = screen + head - (at - y)
    offset.value = top - y - screen
    active.value = true
    const next = { held, from, index: from }
    latest.current.drag = next
    setDrag(next)
  }
  function hover(index: number) {
    const { drag: now } = latest.current
    if (!now || now.landing) return
    latest.current.drag = { ...now, index }
    setDrag(latest.current.drag)
  }
  function release(canceled: boolean) {
    const { drag: now, change, layout, lines } = latest.current
    if (!now || now.landing) return
    active.value = false
    const without = restOf(lines, now.held)
    // Liczone od nowa, bo ostatni ruch palca mógł jeszcze nie dotrzeć do Reacta.
    const spots = slotsOf(without, now.held, heightOf)
    const { index, top } = nearest(spots, canceled ? heightAbove(lines, now.from) : finger.value + offset.value + scrolled.value - head)
    const landed = { ...now, index, landing: true }
    latest.current.drag = landed
    setDrag(landed)
    if (!canceled) {
      const to = placeAt(without, index, now.held)
      // Upuszczenie w tym samym miejscu niczego nie zapisuje.
      if (JSON.stringify(drop(layout, now.held, to)) !== JSON.stringify(layout)) change((fresh) => drop(fresh, now.held, to))
    }
    haptics.dropped()
    offset.value = withTiming(top + head - scrolled.value - finger.value, SETTLE, (done) => {
      if (done) scheduleOnRN(finish)
    })
  }
  const heightAbove = (all: Line[], index: number) => all.slice(0, index).reduce((sum, line) => sum + heightOf(line), 0)
  function finish() {
    active.value = false
    latest.current.drag = null
    setDrag(null)
  }

  // Układ mógł się zmienić na innym urządzeniu: miejsca liczą się od nowa, a usunięty element przestaje być trzymany.
  const known = drag !== null && lines.some(({ key }) => key === keyOf(drag.held))
  useLayoutEffect(() => {
    if (drag && !known) finish()
    else if (drag && !drag.landing) slots.value = slotsOf(rest!, drag.held, heightOf)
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
    if (!active.value) return
    const at = finger.value - origin.value
    const { view, list } = size.value
    const above = safeTop + barHeight + EDGE - at
    const below = at - (view - under - EDGE)
    const pull = above > 0 ? -above : below > 0 ? below : 0
    if (pull === 0) return
    const most = Math.max(lowest, head + list + 8 + under - view)
    const step = Math.max(-1, Math.min(1, pull / EDGE)) * SPEED * Math.min(timeSincePreviousFrame ?? 16, 40) / 1000
    const next = Math.max(lowest, Math.min(most, scrolled.value + step))
    if (next === scrolled.value) return
    scrolled.value = next
    scrollTo(scroller, 0, next, false)
  }, false)
  useEffect(() => setActive(drag !== null), [drag !== null])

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

  const card = useAnimatedStyle(() => ({ transform: [{ translateY: finger.value + offset.value }] }))
  return {
    root, scroller, gesture, card, drag, target,
    /** Wiersze do narysowania; podniesiony jest już tam, gdzie wyląduje. */
    lines: drag && rest ? rest.toSpliced(Math.min(drag.index, rest.length), 0, ...lines.filter(({ key }) => key === keyOf(drag.held))) : lines,
    topOf: (key: string) => heightAbove(latest.current.lines, latest.current.lines.findIndex((line) => line.key === key)),
    onLine: (key: string, height: number) => void heights.current.set(key, height),
    onView: (view: number) => void (size.value = { ...size.value, view }),
    onList: (list: number) => void (size.value = { ...size.value, list }),
  }
}
