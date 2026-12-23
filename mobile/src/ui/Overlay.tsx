import type { ReactNode } from 'react'
import { Modal, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import { scrim } from '../../../src/design/tokens'

type Props = {
  children: ReactNode
  /** Gdzie leży treść. */
  style?: StyleProp<ViewStyle>
  onClose(): void
  /** Przycisk wstecz na Androidzie, gdy ma cofać zamiast zamykać. */
  onBack?(): void
}

/** Przygaszony ekran pod menu albo okienkiem; dotknięcie obok zamyka. */
export function Overlay({ children, style, onClose, onBack = onClose }: Props) {
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onBack}>
      <Pressable accessibilityLabel="Zamknij" style={styles.shade} onPress={onClose} />
      <View style={[styles.content, style]} pointerEvents="box-none">{children}</View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  shade: { ...StyleSheet.absoluteFill, backgroundColor: scrim },
  content: { flex: 1 },
})
