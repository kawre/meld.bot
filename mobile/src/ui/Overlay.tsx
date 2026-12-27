import { useReducedMotion } from 'react-native-reanimated'
import type { ReactNode } from 'react'
import { Modal, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import { scrim } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'

type Props = {
  children: ReactNode
  /** Where the content lies. */
  style?: StyleProp<ViewStyle>
  onClose(): void
  /** The back button on Android, when it should go back instead of closing. */
  onBack?(): void
}

/** A dimmed screen under a menu or dialog; tapping outside closes it. */
export function Overlay({ children, style, onClose, onBack = onClose }: Props) {
  const still = useReducedMotion()
  return (
    <Modal transparent animationType={still ? 'none' : 'fade'} statusBarTranslucent navigationBarTranslucent onRequestClose={onBack}>
      <Pressable accessibilityLabel={t('Close')} style={styles.shade} onPress={onClose} />
      <View style={[styles.content, style]} pointerEvents="box-none">{children}</View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  shade: { ...StyleSheet.absoluteFill, backgroundColor: scrim },
  content: { flex: 1 },
})
