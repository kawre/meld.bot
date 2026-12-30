import type { ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import { colors } from './theme'
import { Icon, type IconName } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

export function Notice({ icon, lead, text, bad, style, onPress }: { icon: IconName; /** Drawn in place of the icon. */ lead?: ReactNode; text: string; bad?: boolean; style?: ViewStyle; onPress?(): void }) {
  const about = (
    <>
      {lead ?? <Icon name={icon} size={13} color={bad ? colors.error : colors.muted} />}
      <Label kind="footnote" muted style={[styles.text, bad && styles.bad]} accessibilityRole={bad ? 'alert' : undefined}>{text}</Label>
    </>
  )
  return onPress
    ? <Press label={text} hitSlop={10} style={[styles.notice, style]} onPress={onPress}>{about}</Press>
    : <View style={[styles.notice, style]}>{about}</View>
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: 14, paddingVertical: 2 },
  text: { flexShrink: 1 },
  bad: { color: colors.error },
})
