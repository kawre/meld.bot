import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { SheetProps } from '../../../src/design/contract'
import { colors } from '../theme'
import { Label } from './Label'

/** The content of a bottom sheet. As tall as what is inside; only a long list scrolls. */
export function Sheet({ title, children }: SheetProps) {
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  return (
    <View style={{ paddingBottom: Math.max(bottom, 12) }}>
      <Label kind="title3" accessibilityRole="header" style={styles.title}>{title}</Label>
      <ScrollView contentContainerStyle={styles.list} style={{ maxHeight: height * 0.7 }} alwaysBounceVertical={false}>{children}</ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  title: { paddingTop: 28, paddingBottom: 16, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.edge },
  list: { paddingVertical: 8, gap: 4 },
})
