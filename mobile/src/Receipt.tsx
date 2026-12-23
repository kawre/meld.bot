import { memo, useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { t } from '../../src/i18n'
import { type Delivery, receiptText } from '../../src/lib/useReplyView'
import { ease, easeOut } from './replyMotion'
import { colors } from './theme'

const Stroke = Animated.createAnimatedComponent(Path)
const icon = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', strokeWidth: 2.25, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function Clock() {
  const still = useReducedMotion()
  const angle = useSharedValue(0)
  useEffect(() => {
    if (!still) angle.value = withRepeat(withTiming(360, { duration: 2400, easing: Easing.linear }), -1)
  }, [still, angle])
  const rotation = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }))
  return (
    <Animated.View style={rotation}>
      <Svg {...icon} stroke={colors.muted}>
        <Circle cx={12} cy={12} r={10} />
        <Path d="M12 6v6h4" />
      </Svg>
    </Animated.View>
  )
}

function Checks({ color }: { color: string }) {
  const still = useReducedMotion()
  const scale = useSharedValue(still ? 1 : 0.58)
  const first = useSharedValue(still ? 0 : 30)
  const second = useSharedValue(still ? 0 : 30)
  useEffect(() => {
    if (still) return
    scale.value = withSequence(
      withTiming(1.24, { duration: 276, easing: ease }),
      withTiming(1, { duration: 184, easing: ease }),
    )
    first.value = withTiming(0, { duration: 340, easing: easeOut })
    second.value = withDelay(80, withTiming(0, { duration: 340, easing: easeOut }))
  }, [still, scale, first, second])
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  const left = useAnimatedProps(() => ({ strokeDashoffset: first.value }))
  const right = useAnimatedProps(() => ({ strokeDashoffset: second.value }))
  return (
    <Animated.View style={pop}>
      <Svg {...icon} stroke={color}>
        <Stroke animatedProps={left} strokeDasharray={[30, 30]} d="M18 6 7 17l-5-5" />
        <Stroke animatedProps={right} strokeDasharray={[30, 30]} d="m22 10-7.5 7.5L13 16" />
      </Svg>
    </Animated.View>
  )
}

export const Receipt = memo(function Receipt({ status, color }: { status: Delivery; color: string }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t(receiptText[status])} style={styles.receipt}>
      {status === 'pending' ? <Clock /> : status === 'received' ? <Checks color={color} /> : (
        <Svg {...icon} stroke={status === 'failed' ? colors.error : colors.muted}>
          {status === 'failed' ? (
            <>
              <Circle cx={12} cy={12} r={10} />
              <Path d="M12 8v4m0 4h.01" />
            </>
          ) : <Rect width={18} height={18} x={3} y={3} rx={2} />}
        </Svg>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  receipt: { alignSelf: 'flex-start', marginLeft: 'auto', marginRight: 8, marginTop: 3, width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
})
