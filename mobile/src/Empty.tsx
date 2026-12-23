import { StyleSheet, View } from 'react-native'
import { Icon, type IconName } from './Icon'
import { Label } from './Label'
import { colors } from './theme'

/** Pusta lista: ikona i jedno zdanie. */
export function Empty({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.root}>
      <Icon name={icon} size={34} color={colors.muted} />
      <Label kind="title3" style={styles.text}>{text}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: 10, paddingHorizontal: 32, paddingTop: 48 },
  text: { textAlign: 'center' },
})
