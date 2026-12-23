import { HeaderHeightContext } from 'expo-router/react-navigation'
import { use, useEffect, useState } from 'react'
import { Modal, StyleSheet, useWindowDimensions } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { round, scrim, side } from '../../src/design/tokens'
import { opening } from './replyMotion'
import { colors } from './theme'
import { Press } from './ui/Press'
import { Round } from './ui/Round'

/** Panel wysuwany z prawej strony rozmowy, jak w wąskim oknie na komputerze; na razie pusty. */
export function Aside({ open, onClose }: { open: boolean; onClose(): void }) {
  const { top } = useSafeAreaInsets()
  // Ikona zostaje w tym samym miejscu, w którym jest na pasku.
  const bar = (use(HeaderHeightContext) ?? 0) - top
  const drop = top + Math.max(0, (bar - round.float.box) / 2)
  const { width: screen } = useWindowDimensions()
  const width = Math.min(screen * 0.84, 340)
  // Okno zostaje do końca wysuwania się panelu z ekranu.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const progress = useSharedValue(0)
  useEffect(() => {
    if (!shown) return
    progress.value = withTiming(open ? 1 : 0, opening, (done) => {
      if (done && !open) scheduleOnRN(setShown, false)
    })
  }, [open, shown])
  const shade = useAnimatedStyle(() => ({ opacity: progress.value }))
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - progress.value) * width }] }), [width])
  return (
    <Modal transparent visible={shown} animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[styles.shade, shade]}>
        <Press label="Zamknij panel" feedback="none" style={styles.fill} onPress={onClose} />
      </Animated.View>
      <Animated.View accessibilityLabel="Panel rozmowy" accessibilityViewIsModal style={[styles.panel, { width, paddingTop: drop }, slide]}>
        <Round icon="aside" label="Zamknij panel" onPress={onClose} />
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: scrim },
  panel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    alignItems: 'flex-end',
    paddingHorizontal: side,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.edge,
    backgroundColor: colors.paper,
  },
})
