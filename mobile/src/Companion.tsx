import { memo, useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming,
} from 'react-native-reanimated'
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg'
import { type AgentId, useAgent } from '../../src/lib/agents'
import { useFeeling } from '../../src/lib/feelings'
import { Drops } from './Drops'
import { Face } from './Face'
import { ease, easeIn, easeInOut, easeOut } from './replyMotion'

type Props = { agent?: AgentId; working: boolean }
// Vertical offset, rotation, horizontal and vertical scale.
const rest = [0, 0, 1, 1]

/** Both layers stay below the bubble even while the state changes. */
export const Companion = memo(function Companion({ agent, working }: Props) {
  const { color } = useAgent(agent)
  const feeling = useFeeling(agent)
  const still = useReducedMotion()
  const body = useSharedValue(working ? 0 : 1)
  const shadow = useSharedValue(working ? 0 : 1)
  const pose = useSharedValue(rest)
  const previous = useRef(working)

  useEffect(() => {
    if (previous.current === working) return
    previous.current = working
    if (still) {
      body.value = shadow.value = working ? 0 : 1
      return
    }
    // withDelay continues the previous movement even if the user has already interrupted it.
    cancelAnimation(body)
    shadow.value = withTiming(working ? 0 : 1, { duration: 360, easing: ease })
    if (working) {
      // The same bow as nod-and-dive: 0%, 26%, 53%, 80%, 100% of 450 ms.
      pose.value = withSequence(
        withTiming([3, 7, 1.12, 0.78], { duration: 117, easing: easeInOut }),
        withTiming([-7, -6, 0.93, 1.12], { duration: 122, easing: easeOut }),
        withTiming([1, 0, 0.9, 0.64], { duration: 121, easing: easeIn }),
        withTiming(rest, { duration: 90, easing: Easing.bezier(0.25, 0.1, 0.25, 1) }),
      )
      body.value = withDelay(270, withTiming(0, { duration: 180, easing: easeIn }))
    } else {
      pose.value = withTiming(rest, { duration: 90, easing: easeOut })
      body.value = withDelay(145, withTiming(1, { duration: 390, easing: Easing.bezier(0.22, 1.6, 0.36, 1) }))
    }
  }, [working, still, body, shadow, pose])

  const base = useAnimatedStyle(() => ({ transform: [{ scale: shadow.value }] }))
  const scale = useAnimatedStyle(() => ({ transform: [{ scale: body.value }] }))
  const nod = useAnimatedStyle(() => {
    const [translateY, tilt, scaleX, scaleY] = pose.value
    return { transform: [{ translateY }, { rotate: `${tilt}deg` }, { scaleX }, { scaleY }] }
  })

  return (
    <View style={styles.seat} pointerEvents={working ? 'none' : 'box-none'}>
      <Animated.View style={[styles.shadow, base]}>
        <Svg width={36} height={10}>
          <Defs>
            <RadialGradient id="shadow" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={color} stopOpacity={0.18} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={18} cy={5} rx={18} ry={5} fill="url(#shadow)" />
        </Svg>
      </Animated.View>
      <Drops color={color} working={working} feeling={feeling} peek />
      <Animated.View style={[styles.body, scale]}>
        <Animated.View style={[styles.pivot, nod]}>
          <Face agent={agent} size={40} variant="companion" />
        </Animated.View>
      </Animated.View>
    </View>
  )
})

const styles = StyleSheet.create({
  seat: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  shadow: { position: 'absolute', bottom: 0 },
  body: { position: 'absolute' },
  pivot: { transformOrigin: '50% 77%' },
})
