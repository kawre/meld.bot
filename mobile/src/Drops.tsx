import { useEffect, useState } from 'react'
import { Animated, Easing, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'

const DELAYS = [0, 140, 280]

/** Trzy krople pracującego agenta. */
export function Drops({ color, size = 10 }: { color: string; size?: number }) {
  // Przy ograniczonym ruchu krople tylko przygasają, bez podskoków.
  const still = useReducedMotion()
  const [waves] = useState(() => DELAYS.map(() => new Animated.Value(0)))
  useEffect(() => {
    const step = (wave: Animated.Value, toValue: number) =>
      Animated.timing(wave, { toValue, duration: 320, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
    const all = Animated.parallel(
      waves.map((wave, index) =>
        Animated.sequence([
          Animated.delay(DELAYS[index]),
          Animated.loop(Animated.sequence([step(wave, 1), step(wave, 0), Animated.delay(420)])),
        ]),
      ),
    )
    all.start()
    return () => all.stop()
  }, [waves])

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.5, height: size * 2.4 }}>
      {waves.map((wave, index) => (
        <Animated.View
          key={index}
          style={{
            width: size,
            height: size,
            borderRadius: size,
            backgroundColor: color,
            opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [still ? 0.35 : 0.65, 1] }),
            transform: still ? [] : [
              { translateY: wave.interpolate({ inputRange: [0, 1], outputRange: [size * 0.25, -size * 0.55] }) },
              { scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.1] }) },
            ],
          }}
        />
      ))}
    </View>
  )
}
