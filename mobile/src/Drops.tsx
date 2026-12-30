import type { Feeling } from '../../src/types'
import { memo, useCallback, useEffect, useId, useRef } from 'react'
import { PixelRatio, Platform } from 'react-native'
import Animated, {
  cancelAnimation, Easing, type FrameInfo, interpolateColor, type SharedValue, useAnimatedProps, useAnimatedStyle, useFrameCallback,
  useReducedMotion, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, Ellipse, FeColorMatrix, FeGaussianBlur, Filter, G } from 'react-native-svg'
import { calm, moods, PAPER } from '../../src/skin/bloub/values'
import { easeIn, easeOut } from './replyMotion'

const Bead = Animated.createAnimatedComponent(Circle)
const Eye = Animated.createAnimatedComponent(Ellipse)
const LAP = 6300
const resting = [0, 0.85, 0.4]
const ripple = Easing.bezierFn(0.42, 0, 0.58, 1)
const reach = Easing.bezier(0.2, 1.4, 0.36, 1)
const gather = Easing.bezier(0.45, 0, 0.22, 1)

// In SVG on the phone the blur radius is in iOS points or Android pixels.
const density = Platform.OS === 'android' ? PixelRatio.get() : 1

/** How a feeling moves all the drops together: the offset, turn and stretch at a given second. The same as in bloub.css. */
function gesture(feeling: string, s: number): [x: number, y: number, turn: number, wide: number, tall: number] {
  'worklet'
  const wave = (period: number) => Math.sin((2 * Math.PI * s) / period)
  switch (feeling) {
    case 'happy': return [0, 0, 9 * wave(1.68), 1, 1]
    case 'excited': return [0, -1.5 - 4.5 * wave(1), 0, 1.02 - 0.06 * wave(1), 1 + 0.1 * wave(1)]
    case 'curious': return [5 * wave(2.8), -2 * Math.abs(wave(2.8)), -13 * wave(2.8), 1, 1]
    case 'surprised': {
      const pop = s < 0.7 ? Math.sin((Math.PI * s) / 0.7) : 0
      return [0, -6 * pop, 0, 1 + 0.4 * pop, 1 + 0.4 * pop]
    }
    case 'focused': return [0, 0, 0, 1 + 0.06 * wave(3.6), 1 + 0.06 * wave(3.6)]
    case 'worried': return [1.2 * wave(0.22), 0, 0, 1, 1]
    case 'sad': return [0, 4.5 + 1.5 * wave(4.4), 0, 1.03 + 0.03 * wave(4.4), 0.92 - 0.08 * wave(4.4)]
    default: return [0, 0, 0, 1, 1]
  }
}

const smooth = Easing.bezierFn(0.45, 0, 0.22, 1)
const pop = Easing.bezierFn(0.2, 1.4, 0.36, 1)

/** The value at a given part of the lap, between points of [part, value]. The same as the keyframes in bloub.css. */
function along(points: [number, number][], part: number, curve = smooth) {
  'worklet'
  const next = points.findIndex(([at]) => at > part)
  if (next < 0) return points[points.length - 1][1]
  if (next === 0) return points[0][1]
  const [from, start] = points[next - 1]
  const [to, end] = points[next]
  return start + (end - start) * curve((part - from) / (to - from))
}

const GATHER: [number, number][] = [[0.54, 0], [0.61, 1], [0.9, 1], [0.96, -0.14], [1, 0]]
const OPEN: [number, number][] = [[0.6, 0], [0.64, 1], [0.86, 1], [0.9, 0]]
const LOOK: [number, number][] = [[0.67, 0], [0.7, -1], [0.76, -1], [0.8, 1]]
const LID: [number, number][] = [[0.77, 1], [0.785, 0.1], [0.8, 1]]

function Peek({ side, lap, amplitude }: { side: number; lap: SharedValue<number>; amplitude: SharedValue<number> }) {
  const props = useAnimatedProps(() => {
    const part = lap.value
    const open = along(OPEN, part, pop) * amplitude.value
    const look = along(LOOK, part)
    return {
      cx: 32 + (side * 3.4 + 2.4 * look) * open,
      cy: 20 + (0.4 - 1.2 * Math.abs(look)) * open,
      rx: Math.max(0, 1.7 * open),
      ry: Math.max(0, 2.7 * open * along(LID, part)),
    }
  })
  return <Eye fill={PAPER} animatedProps={props} />
}

type Wave = { lap: SharedValue<number>; phase: SharedValue<number>; spread: SharedValue<number>; amplitude: SharedValue<number>; leap: SharedValue<number> }

function Drop({ index, color, lap, phase, spread, amplitude, leap }: Wave & { index: number; color: string }) {
  const still = useReducedMotion()
  const low = interpolateColor(0.66, [0, 1], ['#33205e', color], 'LAB')
  const high = interpolateColor(0.59, [0, 1], ['#fff8df', color], 'LAB')
  const props = useAnimatedProps(() => {
    const t = (phase.value + (3 - index) / 3) % 1
    // Peak at 41% of the cycle, return by 94%, then a moment of rest.
    const crest = still ? resting[index] : ripple(t < 0.41 ? t / 0.41 : Math.max(0, (0.94 - t) / 0.53))
    const a = amplitude.value
    const gather = still ? 0 : along(GATHER, lap.value)
    const lift = crest * (1 - gather)
    const tone = interpolateColor(lift + 0.7 * gather, [0, 1], [low, high], 'LAB')
    return {
      cx: 32 + (index - 1) * 16 * spread.value * (1 - 0.88 * gather),
      cy: still ? 20 : 20 + a * (2 - 8 * leap.value * lift),
      r: 5.6 + a * (3 * lift - 1.15 + 4.2 * gather),
      color: a === 1 ? tone : interpolateColor(a, [0, 1], [color, tone], 'LAB'),
    }
  })
  return <Bead fill="currentColor" animatedProps={props} />
}

type Props = { color: string; working?: boolean; feeling?: Feeling; width?: number; /** Whether the gathered drops open their eyes. */ peek?: boolean }

/** The shared clock of the three drops stops at the moment they return to the character. */
export const Drops = memo(function Drops({ color, working = true, feeling: event, width = 48, peek }: Props) {
  const id = useId()
  const still = useReducedMotion()
  const phase = useSharedValue(0)
  const lap = useSharedValue(0)
  const spread = useSharedValue(working ? 1 : 0)
  const amplitude = useSharedValue(working ? 1 : 0)
  const size = useSharedValue(working ? 1 : 0)
  const previous = useRef(working)
  const feeling = event?.kind ?? ''
  const { reach: apart, leap: high } = moods[feeling] ?? calm
  const leap = useSharedValue(high)
  const mood = useSharedValue(feeling)
  const since = useSharedValue(0)
  /** The gesture fades in and out, so a change of feeling does not jerk. */
  const strength = useSharedValue(0)
  useEffect(() => {
    if (!working || still) return
    spread.value = withTiming(apart, { duration: 400, easing: easeOut })
    leap.value = withTiming(high, { duration: 400, easing: easeOut })
    if (moods[feeling]) {
      mood.value = feeling
      since.value = 0
    }
    strength.value = withTiming(moods[feeling] ? 1 : 0, { duration: 300, easing: easeOut })
    // Starting and stopping work has its own movement below.
  }, [feeling, event?.at])

  const tick = useCallback(({ timeSincePreviousFrame }: FrameInfo) => {
    'worklet'
    phase.value = (phase.value + (timeSincePreviousFrame ?? 0) / 1260) % 1
    lap.value = (lap.value + (timeSincePreviousFrame ?? 0) / LAP) % 1
    since.value += (timeSincePreviousFrame ?? 0) / 1000
  }, [phase, lap, since])
  const clock = useFrameCallback(tick, false)
  useEffect(() => {
    clock.setActive(working && !still)
    if (previous.current === working) return
    previous.current = working
    cancelAnimation(size)
    if (still) {
      size.value = spread.value = amplitude.value = working ? 1 : 0
    } else if (working) {
      cancelAnimation(spread)
      cancelAnimation(amplitude)
      lap.value = 0
      size.value = withDelay(265, withTiming(1, { duration: 160, easing: easeOut }))
      spread.value = withDelay(325, withTiming(1, { duration: 360, easing: reach }))
      amplitude.value = withDelay(355, withTiming(1, { duration: 280, easing: easeOut }))
    } else {
      amplitude.value = withTiming(0, { duration: 200, easing: easeOut })
      spread.value = withTiming(0, { duration: 260, easing: gather })
      size.value = withDelay(195, withTiming(0, { duration: 170, easing: easeIn }))
    }
  }, [working, still, clock, lap, size, spread, amplitude])
  const motion = useAnimatedStyle(() => {
    const [x, y, turn, wide, tall] = gesture(mood.value, since.value)
    const k = strength.value
    const unit = width / 64
    return {
      transform: [
        { translateX: k * x * unit }, { translateY: k * y * unit }, { rotate: `${k * turn}deg` },
        { scaleX: size.value * (1 + k * (wide - 1)) }, { scaleY: size.value * (1 + k * (tall - 1)) },
      ],
    }
  })
  const blur = Platform.OS === 'web' ? 2.8 : 2.8 * width / 64 * density
  return (
    <Animated.View pointerEvents="none" style={motion}>
      <Svg width={width} height={width * 40 / 64} viewBox="0 0 64 40">
        <Defs>
          <Filter id={id} filterUnits="userSpaceOnUse" x={-8} y={-8} width={80} height={64}>
            <FeGaussianBlur stdDeviation={blur} />
            <FeColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 14 -6" />
          </Filter>
        </Defs>
        <G filter={`url(#${id})`}>
          {[0, 1, 2].map((index) => (
            <Drop key={index} index={index} color={color} lap={lap} phase={phase} spread={spread} amplitude={amplitude} leap={leap} />
          ))}
        </G>
        {peek && !still && [-1, 1].map((side) => <Peek key={side} side={side} lap={lap} amplitude={amplitude} />)}
      </Svg>
    </Animated.View>
  )
})
