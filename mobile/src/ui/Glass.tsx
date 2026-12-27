import { GlassView } from 'expo-glass-effect'
import type { ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import { shadow } from '../../../src/design/tokens'
import { colors, hasGlass, scheme } from '../theme'

/** A floating surface: Liquid Glass or, on older systems, a plain raised background. */
export function Glass({ style, children }: { style: ViewStyle; children: ReactNode }) {
  if (hasGlass) return <GlassView isInteractive colorScheme={scheme} style={style}>{children}</GlassView>
  return <View style={[styles.plain, style]}>{children}</View>
}

const styles = StyleSheet.create({
  plain: { boxShadow: shadow.subtle, backgroundColor: colors.raised },
})
