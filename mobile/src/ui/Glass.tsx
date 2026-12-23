import { GlassView } from 'expo-glass-effect'
import type { ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import { colors, hasGlass } from '../theme'

/** Pływająca powierzchnia: Liquid Glass albo, na starszych systemach, zwykłe uniesione tło. */
export function Glass({ style, children }: { style: ViewStyle; children: ReactNode }) {
  if (hasGlass) return <GlassView isInteractive colorScheme="dark" style={style}>{children}</GlassView>
  return <View style={[styles.plain, style]}>{children}</View>
}

const styles = StyleSheet.create({
  plain: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, backgroundColor: colors.raised },
})
