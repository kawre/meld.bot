import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated'
import { radius, shadow } from '../../../src/design/tokens'
import { colors } from '../theme'

type Props = { /** Palec na ekranie. */ finger: SharedValue<number>; /** Od palca do góry karty. */ offset: SharedValue<number>; /** O ile tło leży niżej niż wiersz. */ inset: number; children: ReactNode }

/** Podniesiony wiersz. Każdy ma własny ruch, bo wspólny potrafił zostać przy poprzedniej karcie. */
export function Lifted({ finger, offset, inset, children }: Props) {
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: finger.value + offset.value }] }))
  return (
    <Animated.View style={[styles.root, place]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.back, { top: inset, bottom: -inset }]} />
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0 },
  back: { position: 'absolute', left: 8, right: 8, borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: colors.raised, boxShadow: shadow.low },
})
