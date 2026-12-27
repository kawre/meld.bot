import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { Label } from './Label'

export function Heading({ title, children, fixed }: { title: string; children: ReactNode; fixed?: boolean }) {
  return (
    <View style={styles.heading}>
      <Label kind="largeTitle" accessibilityRole="header" style={styles.title} numberOfLines={fixed ? 1 : undefined} maxFontSizeMultiplier={fixed ? 1.05 : undefined}>{title}</Label>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  title: { flex: 1 },
})
