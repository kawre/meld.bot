import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { round } from '../../../src/design/tokens'
import { Label } from './Label'

type Props = { title?: string; /** Round buttons; without them an empty space remains, so the title is always centered. */ left?: ReactNode; right?: ReactNode }

/** The top row of a screen without the system bar: name in the middle and buttons at the sides. */
export function Bar({ title, left, right }: Props) {
  return (
    <View style={styles.root} pointerEvents="box-none">
      <View style={styles.end}>{left}</View>
      <Label kind="headline" accessibilityRole={title ? 'header' : undefined} numberOfLines={1} maxFontSizeMultiplier={1.3} pointerEvents="none" style={styles.title}>{title}</Label>
      <View style={styles.end}>{right}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: round.float.box },
  end: { width: round.float.box },
  title: { flex: 1, textAlign: 'center', letterSpacing: -0.3 },
})
