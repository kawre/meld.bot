import { useIsFocused } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  cancelAnimation, Easing, FadeIn, FadeOut, type SharedValue, useAnimatedProps, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated'
import Svg, { Rect } from 'react-native-svg'
import { fade, radius, veil } from '../../../src/design/tokens'
import { colors } from '../theme'

const Line = Animated.createAnimatedComponent(Rect)
const STROKE = 1.8
const LAP = 5000
const TRAIL = [{ length: 96, opacity: 0.25 }, { length: 60, opacity: 0.45 }, { length: 28, opacity: 1 }]
const appear = FadeIn.duration(400)
const vanish = FadeOut.duration(900)

type Box = { width: number; height: number }

function Spark({ box: { width, height }, color, turn, length, opacity }: { box: Box; color: string; turn: SharedValue<number>; length: number; opacity: number }) {
  const round = radius.large - STROKE / 2
  const lap = 2 * (width + height - 2 * STROKE) - 8 * round + 2 * Math.PI * round
  const props = useAnimatedProps(() => ({ strokeDashoffset: length / 2 - turn.value * lap }))
  return (
    <Line
      animatedProps={props}
      x={STROKE / 2}
      y={STROKE / 2}
      width={width - STROKE}
      height={height - STROKE}
      rx={round}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={STROKE}
      strokeDasharray={[length, lap - length]}
    />
  )
}

export function WorkMark({ color, inset = 0 }: { color: string; inset?: number }) {
  const still = useReducedMotion()
  const seen = useIsFocused()
  const [box, setBox] = useState<Box | null>(null)
  const turn = useSharedValue(0)
  useEffect(() => {
    if (still || !seen) return
    turn.value = 0
    turn.value = withRepeat(withTiming(1, { duration: LAP, easing: Easing.linear }), -1)
    return () => cancelAnimation(turn)
  }, [still, seen, turn])
  return (
    <Animated.View
      entering={appear}
      exiting={vanish}
      pointerEvents="none"
      style={[styles.root, { left: inset, right: inset }]}
      onLayout={({ nativeEvent: { layout: { width, height } } }) => setBox({ width, height })}
    >
      <View style={[styles.frame, still && { borderWidth: STROKE, borderColor: color }]} />
      {!still && box && (
        <Svg width={box.width} height={box.height}>
          {TRAIL.map((part) => <Spark key={part.length} box={box} color={color} turn={turn} {...part} />)}
        </Svg>
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, bottom: 0 },
  frame: { ...StyleSheet.absoluteFill, borderRadius: radius.large, borderCurve: 'continuous', borderWidth: 1, borderColor: fade(colors.ink, veil.soft) },
})
