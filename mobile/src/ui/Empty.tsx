import { StyleSheet, View } from 'react-native'
import type { EmptyProps } from '../../../src/design/contract'
import { Icon, type IconName } from './Icon'
import { Label } from './Label'
import { colors } from '../theme'

/** An empty list: an icon and one sentence. */
export function Empty({ icon, text }: EmptyProps<IconName>) {
  return (
    <View style={styles.root}>
      <View style={styles.icon}><Icon name={icon} size={28} color={colors.muted} /></View>
      <Label kind="headline" accessibilityLiveRegion="polite" style={styles.text}>{text}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: 14, paddingHorizontal: 24, paddingVertical: 64 },
  icon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.active },
  text: { textAlign: 'center' },
})
