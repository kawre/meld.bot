import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { SheetProps } from '../../../src/design/contract'
import { Label } from './Label'

/** Treść arkusza od dołu. Ma wysokość tego, co w środku; dopiero długa lista się przewija. */
export function Sheet({ title, children }: SheetProps) {
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  return (
    <View style={{ paddingBottom: Math.max(bottom, 12) }}>
      <Label kind="headline" accessibilityRole="header" style={styles.title}>{title}</Label>
      <ScrollView style={{ maxHeight: height * 0.7 }} alwaysBounceVertical={false}>{children}</ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({ title: { paddingTop: 24, paddingBottom: 12, textAlign: 'center' } })
