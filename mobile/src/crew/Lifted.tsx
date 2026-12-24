import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeIn, LayoutAnimationConfig, type SharedValue, useAnimatedStyle } from 'react-native-reanimated'
import { radius, shadow } from '../../../src/design/tokens'
import { colors } from '../theme'

type Props = { /** The finger on the screen. */ finger: SharedValue<number>; /** From the finger to the top of the card. */ offset: SharedValue<number>; /** How much lower the background sits than the row. */ inset: number; across: SharedValue<number>; shift: SharedValue<number>; tile?: { width: number; cell: number; rise: number }; children: ReactNode }

const EDGE = 4
const appear = FadeIn.duration(140)

/** A lifted row. Each has its own movement, because a shared one could stay with the previous card. */
export function Lifted({ finger, offset, inset, across, shift, tile, children }: Props) {
  const place = useAnimatedStyle(() => ({
    transform: [
      { translateX: tile ? Math.max(EDGE, Math.min(tile.width - tile.cell - EDGE, across.value + shift.value - tile.cell / 2)) : 0 },
      { translateY: finger.value + offset.value + (tile?.rise ?? 0) },
    ],
  }))
  return (
    <Animated.View style={[styles.root, { width: tile?.cell ?? '100%' }, place]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={tile ? 'tile' : 'row'} entering={appear}>
          <View style={[styles.back, tile ? styles.tile : { top: inset, bottom: -inset }]} />
          {children}
        </Animated.View>
      </LayoutAnimationConfig>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0 },
  back: { position: 'absolute', left: 8, right: 8, borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: colors.raised, boxShadow: shadow.low },
  tile: { top: 0, bottom: 0, left: 0, right: 0, boxShadow: shadow.high },
})
