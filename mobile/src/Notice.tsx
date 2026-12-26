import { StyleSheet, View, type ViewStyle } from 'react-native'
import { colors } from './theme'
import { Icon, type IconName } from './ui/Icon'
import { Label } from './ui/Label'

export function Notice({ icon, text, bad, style }: { icon: IconName; text: string; bad?: boolean; style?: ViewStyle }) {
  return (
    <View style={[styles.notice, style]}>
      <Icon name={icon} size={13} color={bad ? colors.error : colors.muted} />
      <Label kind="footnote" muted style={[styles.text, bad && styles.bad]} accessibilityRole={bad ? 'alert' : undefined}>{text}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: 14, paddingVertical: 2 },
  text: { flexShrink: 1 },
  bad: { color: colors.error },
})
