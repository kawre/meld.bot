import { HeaderHeightContext } from 'expo-router/react-navigation'
import { type ReactNode, use, useEffect, useState } from 'react'
import { Modal, ScrollView, StyleSheet, useWindowDimensions } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { round, scrim, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { opening } from './replyMotion'
import { colors } from './theme'
import { Press } from './ui/Press'
import { Round } from './ui/Round'

/** A panel sliding out from the right of the chat, as in a narrow window on the computer. */
export function Aside({ open, onClose, children }: { open: boolean; onClose(): void; children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets()
  // The icon stays in the same place it has on the bar.
  const bar = (use(HeaderHeightContext) ?? 0) - top
  const drop = top + Math.max(0, (bar - round.float.box) / 2)
  const { width: screen } = useWindowDimensions()
  const width = Math.min(screen * 0.84, 340)
  // The window stays until the panel has slid off the screen.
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
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - progress.value) * width }] }))
  return (
    <Modal transparent visible={shown} animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[styles.shade, shade]}>
        <Press accessible={false} importantForAccessibility="no" feedback="none" style={styles.fill} onPress={onClose} />
      </Animated.View>
      <Animated.View accessibilityLabel={t('Chat panel')} accessibilityViewIsModal style={[styles.panel, { width, paddingTop: drop }, slide]}>
        <Round icon="aside" label={t('Close panel')} onPress={onClose} />
        <ScrollView style={styles.content} contentContainerStyle={{ paddingTop: 14, paddingBottom: bottom + side }}>{children}</ScrollView>
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flex: 1, alignSelf: 'stretch' },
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
