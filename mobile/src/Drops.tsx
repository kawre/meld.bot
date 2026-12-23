import { memo, useCallback, useEffect, useId, useRef } from 'react'
import { PixelRatio, Platform } from 'react-native'
import Animated, {
  cancelAnimation, Easing, type FrameInfo, interpolateColor, type SharedValue, useAnimatedProps, useAnimatedStyle, useFrameCallback,
  useReducedMotion, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, FeColorMatrix, FeGaussianBlur, Filter, G } from 'react-native-svg'
import { easeIn, easeOut } from './replyMotion'

const Bead = Animated.createAnimatedComponent(Circle)
const resting = [0, 0.85, 0.4]
const ripple = Easing.bezierFn(0.42, 0, 0.58, 1)
const reach = Easing.bezier(0.2, 1.4, 0.36, 1)
const gather = Easing.bezier(0.45, 0, 0.22, 1)

// In SVG on the phone the blur radius is in iOS points or Android pixels.
const density = Platform.OS === 'android' ? PixelRatio.get() : 1

type Wave = { phase: SharedValue<number>; spread: SharedValue<number>; amplitude: SharedValue<number> }

function Drop({ index, color, phase, spread, amplitude }: Wave & { index: number; color: string }) {
  const still = useReducedMotion()
  const low = interpolateColor(0.66, [0, 1], ['#33205e', color], 'LAB')
  const high = interpolateColor(0.59, [0, 1], ['#fff8df', color], 'LAB')
  const props = useAnimatedProps(() => {
    const t = (phase.value + (3 - index) / 3) % 1
    // Peak at 41% of the cycle, return by 94%, then a moment of rest.
    const crest = still ? resting[index] : ripple(t < 0.41 ? t / 0.41 : Math.max(0, (0.94 - t) / 0.53))
    const a = amplitude.value
    const tone = interpolateColor(crest, [0, 1], [low, high], 'LAB')
    return {
      cx: 32 + (index - 1) * 16 * spread.value,
      cy: still ? 20 : 20 + a * (2 - 8 * crest),
      r: 5.6 + a * (3 * crest - 1.15),
      color: a === 1 ? tone : interpolateColor(a, [0, 1], [color, tone], 'LAB'),
    }
  })
  return <Bead fill="currentColor" animatedProps={props} />
}

type Props = { color: string; working?: boolean; width?: number }

/** The shared clock of the three drops stops at the moment they return to the character. */
export const Drops = memo(function Drops({ color, working = true, width = 48 }: Props) {
  const id = useId()
  const still = useReducedMotion()
  const phase = useSharedValue(0)
  const spread = useSharedValue(working ? 1 : 0)
  const amplitude = useSharedValue(working ? 1 : 0)
  const size = useSharedValue(working ? 1 : 0)
  const previous = useRef(working)

  const tick = useCallback(({ timeSincePreviousFrame }: FrameInfo) => {
    'worklet'
    phase.value = (phase.value + (timeSincePreviousFrame ?? 0) / 1260) % 1
  }, [phase])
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
      size.value = withDelay(265, withTiming(1, { duration: 160, easing: easeOut }))
      spread.value = withDelay(325, withTiming(1, { duration: 360, easing: reach }))
      amplitude.value = withDelay(355, withTiming(1, { duration: 280, easing: easeOut }))
    } else {
      amplitude.value = withTiming(0, { duration: 200, easing: easeOut })
      spread.value = withTiming(0, { duration: 260, easing: gather })
      size.value = withDelay(195, withTiming(0, { duration: 170, easing: easeIn }))
    }
  }, [working, still, clock, size, spread, amplitude])
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }))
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
            <Drop key={index} index={index} color={color} phase={phase} spread={spread} amplitude={amplitude} />
          ))}
        </G>
      </Svg>
    </Animated.View>
  )
})
