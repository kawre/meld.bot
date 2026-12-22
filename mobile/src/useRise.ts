import { useEffect, useRef, useState } from 'react'
import { useKeyboardHandler } from 'react-native-keyboard-controller'
import { interpolate, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets'

/** Karta jest rozwinięta, zanim klawiatura skończy ruch, i zwija się dopiero w drugiej połowie drogi w dół. */
const DONE = 0.55
/** Po tylu milisekundach bez klawiatury ekranowej pole ma pewnie fizyczną. */
const WAIT = 250
const ALONE = { duration: 160 }

/**
 * Ruch pola wiadomości. Położenie i rozwinięcie wynikają w każdej klatce z tego, gdzie jest klawiatura, także
 * ciągnięta palcem. Stan Reacta zmienia się dopiero po ruchu, żeby rysowanie ekranu go nie szarpało.
 */
export function useRise(filled: boolean, opened: number) {
  /** Przesunięcie pola; `opened` to poprawka przy otwartej klawiaturze. */
  const y = useSharedValue(0)
  /** Od kapsuły (0) do karty (1). */
  const spread = useSharedValue(filled ? 1 : 0)
  const held = useSharedValue(filled)
  const height = useSharedValue(0)
  /** Czy klawiatura należy do pola na tym ekranie, a nie np. do systemowego okienka. */
  const ours = useSharedValue(false)
  const [up, setUp] = useState(false)
  const [alone, setAlone] = useState(false)
  const done = useReducedMotion() ? 0.01 : DONE

  const follow = (now: number, progress: number) => {
    'worklet'
    height.value = now
    y.value = progress * opened - now
    if (ours.value && !held.value) spread.value = interpolate(progress, [0, done], [0, 1], 'clamp')
  }
  useKeyboardHandler({
    onStart: ({ height: target, target: input }) => {
      'worklet'
      // Otwarta klawiatura ogłasza się czasem ponownie, już bez nazwy pola.
      if (target > 0 && height.value === 0) ours.value = input !== -1
    },
    onMove: (event) => {
      'worklet'
      follow(event.height, event.progress)
    },
    onInteractive: (event) => {
      'worklet'
      follow(event.height, event.progress)
    },
    onEnd: (event) => {
      'worklet'
      follow(event.height, event.progress)
      if (event.height === 0) ours.value = false
      scheduleOnRN(setUp, event.height > 0 && ours.value)
    },
  }, [opened, done])

  const wide = filled || alone
  useEffect(() => {
    scheduleOnUI(() => {
      'worklet'
      held.value = wide
      // Przy otwartej klawiaturze karta i tak jest rozwinięta.
      if (!ours.value) spread.value = withTiming(wide ? 1 : 0, ALONE)
    })
  }, [wide, held, ours, spread])

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const onFocus = (focused: boolean) => {
    clearTimeout(timer.current)
    if (focused) timer.current = setTimeout(() => !ours.value && setAlone(true), WAIT)
    else setAlone(false)
  }

  const open = wide || up
  // Karta zwykle rozwija się razem z klawiaturą, a wtedy rozmowę unosi od razu o tyle wyżej sam ruch klawiatury.
  // Osobne miejsce na wyższą kartę zmienia się więc tylko przy schowanej.
  const [tall, setTall] = useState(filled)
  useEffect(() => {
    if (!up) setTall(wide)
  }, [up, wide])
  return { y, spread, open, tall, onFocus }
}
