import { useEffect, useMemo, useRef, useState } from 'react'
import { useKeyboardHandler } from 'react-native-keyboard-controller'
import { interpolate, type SharedValue, useDerivedValue, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnUI } from 'react-native-worklets'
import { useCard } from './card'
import { isIOS } from './theme'

/** Miejsce nad kartą, w którym gaśnie rozmowa. */
export const TOP = 8
/** Odstęp karty od otwartej klawiatury. */
const GAP = 8
/** Karta jest rozwinięta, zanim klawiatura skończy ruch, i zwija się dopiero w drugiej połowie drogi w dół. */
const DONE = 0.55
/** Po tylu milisekundach bez klawiatury ekranowej pole ma pewnie fizyczną. */
const WAIT = 250
/** Po puszczeniu listy klawiatura jeszcze chwilę wraca albo zjeżdża. */
const RELEASE = 500
const QUICK = { duration: 110 }

/** Ruch dołu ekranu; wszystkie wartości żyją poza Reactem, więc nie czekają na rysowanie. */
export type Rise = {
  /** Przesunięcie karty razem z klawiaturą. */
  y: SharedValue<number>
  /** Od kapsuły (0) do karty (1). */
  spread: SharedValue<number>
  /** Wysokość tekstu i miniatur. */
  content: SharedValue<number>
  /** Ile dołu zasłania sama karta, a ile karta z klawiaturą. */
  card: SharedValue<number>
  floor: SharedValue<number>
  /** Palec na liście, więc klawiatura może jechać za nim. */
  touching: SharedValue<boolean>
  /** O ile mniej niż klawiatura podnosi się karta. */
  lift: number
  /** Karta z jednym wierszem tekstu. */
  full: number
  hold(filled: boolean): void
  touch(down: boolean): void
}

/**
 * Położenie i rozwinięcie karty wynikają w każdej klatce z tego, gdzie jest klawiatura, także ciągnięta palcem.
 * Z tych samych wartości korzysta rozmowa, więc oba ruchy są jednym.
 */
export function useRise(filled: boolean, rest: number): Rise & { ours: SharedValue<boolean> } {
  const { field, row } = useCard()
  const lift = rest - GAP
  const y = useSharedValue(0)
  const spread = useSharedValue(filled ? 1 : 0)
  const held = useSharedValue(filled)
  const content = useSharedValue(field)
  const touching = useSharedValue(false)
  /** Dokąd zmierza klawiatura. */
  const goal = useSharedValue(0)
  /** Czy klawiatura należy do pola na tym ekranie, a nie np. do systemowego okienka. */
  const ours = useSharedValue(false)
  const done = useReducedMotion() ? 0.01 : DONE
  const card = useDerivedValue(() => TOP + content.value + row + rest - field * (1 - spread.value), [row, rest, field])
  const floor = useDerivedValue(() => card.value - y.value)

  const follow = (height: number, progress: number) => {
    'worklet'
    y.value = progress * lift - height
    if (ours.value && !held.value) spread.value = interpolate(progress, [0, done], [0, 1], 'clamp')
  }
  useKeyboardHandler({
    onStart: ({ height, target }) => {
      'worklet'
      // Otwarta klawiatura ogłasza się czasem ponownie, już bez nazwy pola.
      if (height > 0 && goal.value === 0) {
        ours.value = target !== -1
        // Klawiatura otwiera się od dotknięcia pola, nawet jeśli lista przed chwilą się przewijała.
        touching.value = false
      }
      goal.value = height
    },
    onMove: ({ height, progress }) => {
      'worklet'
      follow(height, progress)
    },
    onInteractive: ({ height, progress }) => {
      'worklet'
      // Bez palca na liście to tylko niedokładny pomiar stojącej klawiatury.
      if (!isIOS || touching.value) follow(height, progress)
    },
    onEnd: ({ height }) => {
      'worklet'
      // Ogłoszona wysokość bywa o kilka punktów inna niż zmierzona w ruchu, więc karta dojeżdża zamiast skakać.
      y.value = withTiming(height > 0 ? lift - height : 0, QUICK)
      if (ours.value && !held.value) spread.value = withTiming(height > 0 ? 1 : 0, QUICK)
      goal.value = height
      if (height === 0) {
        ours.value = false
        touching.value = false
      }
    },
  }, [lift, done])

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const { hold, touch } = useMemo(() => ({
    hold(next: boolean) {
      scheduleOnUI(() => {
        'worklet'
        held.value = next
        // Przy otwartej klawiaturze karta i tak jest rozwinięta.
        if (!ours.value) spread.value = withTiming(next ? 1 : 0, QUICK)
      })
    },
    touch(down: boolean) {
      clearTimeout(timer.current)
      if (down) touching.value = true
      else timer.current = setTimeout(() => {
        scheduleOnUI(() => {
          'worklet'
          if (!touching.value) return
          touching.value = false
          if (goal.value > 0) y.value = withTiming(lift - goal.value, QUICK)
        })
      }, RELEASE)
    },
  }), [held, ours, spread, touching, goal, y, lift])

  return { y, spread, content, card, floor, touching, lift, full: TOP + field + row + rest, hold, touch, ours }
}

/** Czy karta ma stać rozwinięta: pole jest zaznaczone albo coś w nim jest. */
export function useOpen({ hold, ours }: ReturnType<typeof useRise>, filled: boolean) {
  const [focused, setFocused] = useState(false)
  /** Pole z fizyczną klawiaturą, więc nie ma za czym jechać. */
  const [alone, setAlone] = useState(false)
  useEffect(() => hold(filled || alone), [filled, alone, hold])
  useEffect(() => {
    if (!focused) return setAlone(false)
    const timer = setTimeout(() => setAlone(!ours.value), WAIT)
    return () => clearTimeout(timer)
  }, [focused, ours])
  return [filled || focused, setFocused] as const
}
