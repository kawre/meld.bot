import { useEffect, useMemo, useRef, useState } from 'react'
import { useKeyboardHandler } from 'react-native-keyboard-controller'
import { interpolate, type SharedValue, useDerivedValue, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnUI } from 'react-native-worklets'
import { useCard } from './card'
import { isIOS } from './theme'

/** The space above the card in which the chat fades. */
export const TOP = 8
/** Distance of the card from the open keyboard. */
const GAP = 8
/** The card is unfolded before the keyboard finishes moving, and folds only in the second half of the way down. */
const DONE = 0.55
/** After this many milliseconds without an on-screen keyboard, the field probably has a physical one. */
const WAIT = 250
/** After the list is released, the keyboard still returns or slides down for a moment. */
const RELEASE = 500
const QUICK = { duration: 110 }

/** Movement of the bottom of the screen; all values live outside React, so they do not wait for drawing. */
export type Rise = {
  /** Offset of the card together with the keyboard. */
  y: SharedValue<number>
  /** From the capsule (0) to the card (1). */
  spread: SharedValue<number>
  /** Height of the text, thumbnails and background work. */
  content: SharedValue<number>
  /** How much of the bottom the card alone covers, and how much the card with the keyboard. */
  card: SharedValue<number>
  floor: SharedValue<number>
  /** A finger is on the list, so the keyboard can follow it. */
  touching: SharedValue<boolean>
  /** How much less than the keyboard the card rises. */
  lift: number
  /** The card with a single line of text. */
  full: number
  hold(filled: boolean): void
  touch(down: boolean): void
}

/**
 * In every frame the card's position and unfolding follow from where the keyboard is, even when dragged by a finger.
 * The chat uses the same values, so both movements are one.
 */
export function useRise(filled: boolean, rest: number): Rise & { ours: SharedValue<boolean> } {
  const { field, row } = useCard()
  const lift = rest - GAP
  const y = useSharedValue(0)
  const spread = useSharedValue(filled ? 1 : 0)
  const held = useSharedValue(filled)
  const content = useSharedValue(field)
  const touching = useSharedValue(false)
  /** Where the keyboard is heading. */
  const goal = useSharedValue(0)
  /** Whether the keyboard belongs to the field on this screen and not, say, to a system dialog. */
  const ours = useSharedValue(false)
  const done = useReducedMotion() ? 0.01 : DONE
  const card = useDerivedValue(() => TOP + content.value + row + rest - field * (1 - spread.value))
  const floor = useDerivedValue(() => card.value - y.value)

  const follow = (height: number, progress: number) => {
    'worklet'
    y.value = progress * lift - height
    if (ours.value && !held.value) spread.value = interpolate(progress, [0, done], [0, 1], 'clamp')
  }
  useKeyboardHandler({
    onStart: ({ height, target }) => {
      'worklet'
      // An open keyboard sometimes announces itself again, this time without the field's name.
      if (height > 0 && goal.value === 0) {
        ours.value = target !== -1
        // The keyboard opens from tapping the field, even if the list was scrolling a moment ago.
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
      // Without a finger on the list this is just an inaccurate measurement of a still keyboard.
      if (!isIOS || touching.value) follow(height, progress)
    },
    onEnd: ({ height }) => {
      'worklet'
      // The announced height can differ by a few points from the one measured in motion, so the card glides instead of jumping.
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
        // With the keyboard open the card is unfolded anyway.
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

/** Whether the card should stay unfolded: the field is focused or has something in it. */
export function useOpen({ hold, ours }: ReturnType<typeof useRise>, filled: boolean) {
  const [focused, setFocused] = useState(false)
  /** A field with a physical keyboard, so there is nothing to follow. */
  const [alone, setAlone] = useState(false)
  useEffect(() => hold(filled || alone), [filled, alone, hold])
  useEffect(() => {
    if (!focused) return setAlone(false)
    const timer = setTimeout(() => setAlone(!ours.value), WAIT)
    return () => clearTimeout(timer)
  }, [focused, ours])
  return [filled || focused, setFocused] as const
}
