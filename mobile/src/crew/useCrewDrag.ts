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

/** Szerokość uchwytu przy prawym brzegu. */
export const GRIP = 60
/** Resztę wiersza trzeba przytrzymać, żeby lista dalej dała się przewijać. */
const HOLD = 260
/** Lista sama się przewija dopiero, gdy palec dotrze tak blisko górnego rzędu albo dolnego paska. */
const NEAR = 20
/** Tyle dalej przewija się najszybciej, z prędkością SPEED punktów na sekundę. */
const EDGE = 80
/** Dopiero taki ruch w stronę krawędzi przewija listę, gdy wiersz złapano już przy niej. */
const TOWARDS = 16
const SPEED = 720
const SETTLE = { duration: 180 }
/** Tyle samo co wiersze w `Crew.tsx`, które rozsuwają się w tym czasie. */
export const FLOW = 200

type Drag = {
  held: Held
  /** Skąd i dokąd: miejsca w liście bez podniesionego elementu. */
  from: number
  index: number
  /** Odstęp nad listą: grupy zwijają się wokół palca, a podniesiony nagłówek zostaje tam, gdzie był. */
  pad: number
  /** Wysokość listy sprzed podniesienia. Bez niej krótsza lista sama by się przewinęła. */
  tall: number
  /** Karta dojeżdża już na miejsce. */
  landing?: boolean
  /**
   * Grupy znów się rozwijają, a puszczona zostaje na ekranie tam, gdzie była: lista przewija się dokładnie o tyle,
   * o ile urosło to, co jest nad nią. `shift` to reszta, gdy lista nie da się tak daleko przewinąć.
   */
  opening?: { from: number; to: number; shift: number }
}

/**
 * Przeciąganie agentów i grup. Gest należy do całej listy, a nie do wierszy, bo te w trakcie zmieniają miejsce.
 * Karta jedzie za palcem poza Reactem; React rysuje tylko nowe miejsce w liście.
 */
export function useCrewDrag(layout: Layout, change: (edit: (layout: Layout) => Layout) => void, editing: boolean) {
  const { top: safeTop, bottom: safeBottom } = useInsets()
  // Liczba, a nie funkcja: kod na wątku interfejsu nie może wołać zwykłych funkcji, bo aplikacja się zamyka.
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
  // Stałe funkcje, więc gest nie powstaje od nowa w trakcie przeciągania.
  const onLift = useCallback((y: number, at: number, screen: number) => latest.current.lift(y, at, screen), [])
  const onRelease = useCallback((canceled: boolean) => latest.current.release(canceled), [])
  const onSettle = useCallback((canceled: boolean, reach: number, base: number) => latest.current.settle(canceled, reach, base), [])

  /** Podniesiony jest już tam, gdzie wyląduje. */
  const shown = held && rest && !drag.opening ? withHeld(rest, drag.index, held) : lines
  /** Grupa, do której trafi agent. */
  const aim = drag?.held.kind === 'agent' && target ? groupSpan(shown, target.place, heightOf) : null

  /** Przy przesuwaniu grup z każdej zostaje sama nazwa. */
  const folded = drag?.held.kind === 'group' && !drag.opening

  const active = useSharedValue(false)
  /** Palec na ekranie, a `offset` to odległość od niego do góry karty. */
  const finger = useSharedValue(0)
  const offset = useSharedValue(0)
  /** O ile góra listy jest wyżej niż góra ekranu; zmienia ją przewijanie przy krawędzi, a czasem system. */
  const scrolled = useSharedValue(0)
  /** Lista właśnie przewija się sama. */
  const pulled = useSharedValue(false)
  const origin = useSharedValue(0)
  const start = useSharedValue({ y: 0, finger: 0 })
  const slots = useSharedValue<Slot[]>([])
  const size = useSharedValue({ view: 0, list: 0 })
  /**
   * To samo po stronie Reacta. Zapis do `size` telefon wykonuje później, a odczyt od razu, więc dopisanie
   * jednego pomiaru do `size.value` gubiło drugi i lista myślała, że ekran ma zerową wysokość.
   */
  const sizes = useRef({ view: 0, list: 0 })
  const measured = (next: Partial<typeof sizes.current>) => {
    sizes.current = { ...sizes.current, ...next }
    size.value = sizes.current
  }
  const blank = useSharedValue(0)
  /** Przewinięcie, gdy grupy się rozwijają. */
  const glide = useSharedValue<number | null>(null)
  const lowest = isIOS ? -safeTop : 0
  // Na iPhonie lista sięga pod dolny pasek, a ten odstęp już go zawiera. Android odsuwa ją sam.
  const under = isIOS ? safeBottom : 0

  function lift(y: number, at: number, screen: number) {
    // Kto łapie następny wiersz, nie musi czekać, aż poprzedni dojedzie.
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
    // Góra listy na ekranie wynika z tego, gdzie palec jest w obu układach, więc nie zależy od zmierzonego przewinięcia.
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
  /** Pyta wątek interfejsu, gdzie jest karta. Tak przy szybkim ruchu odpowiedź przychodzi już po zapisach z `lift`. */
  function release(canceled: boolean) {
    scheduleOnUI(() => {
      'worklet'
      active.value = false
      scheduleOnRN(onSettle, canceled, offset.value, finger.value + scrolled.value - head)
    })
  }
  /** `base` to palec na liście, a `reach` odległość od niego do góry karty. */
  function settle(canceled: boolean, reach: number, base: number) {
    const { drag: now, change, layout, lines } = latest.current
    if (!now || now.landing) return
    const without = restOf(lines, now.held)
    // Liczone od nowa, bo ostatni ruch palca mógł jeszcze nie dotrzeć do Reacta.
    const spots = slotsOf(without, now.held, heightOf, now.pad)
    const { index, top } = nearest(spots, canceled ? now.pad + heightAbove(without, now.from) : base + reach)
    const landed = { ...now, index, landing: true }
    latest.current.drag = landed
    setDrag(landed)
    if (!canceled) {
      const to = placeAt(without, index, now.held)
      // Upuszczenie w tym samym miejscu niczego nie zapisuje.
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
  // Rusza razem z wierszami, dopiero gdy lista jest już rozwinięta.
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

  // Układ mógł się zmienić na innym urządzeniu: miejsca liczą się od nowa, a usunięty element przestaje być trzymany.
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
    // Do ostatniego miejsca, a nie do końca listy: pod zwiniętymi grupami jest pusto, a nad nimi czasem też.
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
  // System też potrafi przesunąć listę, np. gdy chowa się klawiatura albo lista się skróci.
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
    /** Wiersze do narysowania. */
    lines: shown,
    topOf: (key: string) => heightAbove(latest.current.lines, latest.current.lines.findIndex((line) => line.key === key)),
    onLine: (key: string, height: number) => void heights.current.set(key, height),
    onView: (view: number) => measured({ view }),
    onList: (list: number) => measured({ list }),
  }
}
