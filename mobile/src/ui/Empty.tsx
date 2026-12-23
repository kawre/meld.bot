import { StyleSheet, View } from 'react-native'
import type { EmptyProps } from '../../../src/design/contract'
import { Icon, type IconName } from './Icon'
import { Label } from './Label'
import { colors } from '../theme'

/** An empty list: an icon and one sentence. */
export function Empty({ icon, text }: EmptyProps<IconName>) {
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
